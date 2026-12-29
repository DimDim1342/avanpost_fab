import { Redis } from 'ioredis';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import * as webpush from 'web-push';

export interface PushCategoryPreferences {
  assigned: boolean;
  deadlineChanged: boolean;
  due24h: boolean;
  due2h: boolean;
  reviewUpdates: boolean;
  freeTasks: boolean;
  officialTemplates: boolean;
}

export interface PushSubscriptionRecord {
  subscriptionId: string;
  profileId: string;
  deviceLabel: string;
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  categories: PushCategoryPreferences;
  updatedAtMs: number;
}

export interface TrackedTaskForDeadline {
  id: string;
  title: string;
  status: string;
  assigneeProfileId?: string;
  dueTimestampMs?: number;
  hasExactTime?: boolean;
  deadlineVersion?: number;
}

interface PushStoreState {
  subscriptions: PushSubscriptionRecord[];
  sentKeys: Record<string, number>;
  trackedTasks: Record<string, TrackedTaskForDeadline>;
}

const DEFAULT_CATEGORIES: PushCategoryPreferences = {
  assigned: true,
  deadlineChanged: true,
  due24h: true,
  due2h: false,
  reviewUpdates: true,
  freeTasks: false,
  officialTemplates: false,
};

const ALLOWED_PUSH_HOST_SUFFIXES = [
  '.push.services.mozilla.com',
  'fcm.googleapis.com',
  'android.googleapis.com',
  '.push.apple.com',
  '.notify.windows.com',
  'updates.push.services.mozilla.com',
];

function isValidPushEndpoint(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' || parsed.port || parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host === '169.254.169.254'
    ) {
      return false;
    }
    return ALLOWED_PUSH_HOST_SUFFIXES.some((suffix) => suffix.startsWith('.') ? host.endsWith(suffix) : host === suffix);
  } catch {
    return false;
  }
}

function parseStore(raw: string | null): PushStoreState {
  if (raw === null) return { subscriptions: [], sentKeys: {}, trackedTasks: {} };
  const state = JSON.parse(raw);
  if (!Array.isArray(state.subscriptions) || !state.sentKeys || !state.trackedTasks) {
    throw Error('Некорректный формат хранилища уведомлений');
  }
  return state;
}

function createStore(dir: string) {
  const file = path.join(dir, 'push-store.json');
  const key = 'avanpost:push:v1';
  const client = process.env.PUSH_REDIS_URL ? new Redis(process.env.PUSH_REDIS_URL, {
    maxRetriesPerRequest: 1, connectTimeout: 5000, commandTimeout: 7000,
  }) : null;
  let connected = !client;
  client?.on('error', () => {
    connected = false;
    console.error('Нет связи с хранилищем уведомлений');
  });
  client?.on('close', () => { connected = false; });
  client?.on('ready', async () => {
    try {
      // Проверяем чтение и запись отдельным ключом, не затрагивая подписки.
      const probe = key + ':health:' + crypto.randomUUID();
      await client.set(probe, 'ok', 'EX', 30);
      connected = await client.get(probe) === 'ok';
    } catch {
      connected = false;
    }
  });

  async function read() {
    return parseStore(client ? await client.get(key) : fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null);
  }

  async function update<T>(change: (state: PushStoreState) => T): Promise<T> {
    if (!client) {
      const state = parseStore(fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null);
      const result = change(state);
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      fs.writeFileSync(file + '.tmp', JSON.stringify(state), { mode: 0o600 });
      fs.renameSync(file + '.tmp', file);
      return result;
    }
    // Записываем только если другой запрос не изменил состояние за время обработки.
    const save = "if (redis.call('GET', KEYS[1]) or '') ~= ARGV[1] then return 0 end " +
      "redis.call('SET', KEYS[1], ARGV[2]) return 1";
    for (let attempt = 0; attempt < 8; attempt++) {
      const before = await client.get(key);
      const state = parseStore(before);
      const result = change(state);
      if (await client.eval(save, 1, key, before ?? '', JSON.stringify(state))) return result;
    }
    throw Error('Хранилище занято');
  }

  return { read, update, ready: () => connected };
}

export function createPushService(rootDir: string) {
  const dataDir = process.env.PUSH_DATA_DIR || path.join(rootDir, 'data');
  const adapter = createStore(dataDir);

  let publicKey = (process.env.VAPID_PUBLIC_KEY || '').trim();
  let privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = (process.env.VAPID_SUBJECT || 'mailto:press@avanpost.local').trim();

  if (!publicKey || !privateKey) {
    const generated = webpush.generateVAPIDKeys();
    publicKey = generated.publicKey;
    privateKey = generated.privateKey;
  }

  try {
    webpush.setVapidDetails(subject, publicKey, privateKey);
  } catch {
    const fallback = webpush.generateVAPIDKeys();
    publicKey = fallback.publicKey;
    privateKey = fallback.privateKey;
    webpush.setVapidDetails(subject, publicKey, privateKey);
  }

  const pending = new Set<string>();
  const hashId = (input: string) =>
    crypto.createHash('sha256').update(input).digest('hex').slice(0, 16);

  async function sendToSubscription(
    sub: PushSubscriptionRecord,
    payload: {
      title: string;
      body: string;
      taskId?: string;
      eventType: string;
      tag?: string;
    }
  ): Promise<{ ok: boolean; expired?: boolean; error?: string }> {
    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: sub.keys,
        },
        JSON.stringify({
          title: payload.title,
          body: payload.body,
          taskId: payload.taskId || null,
          eventType: payload.eventType,
          tag: payload.tag || payload.eventType,
          url: payload.taskId ? `/?taskId=${encodeURIComponent(payload.taskId)}` : '/',
        }),
        { TTL: 3600 }
      );
      return { ok: true };
    } catch (err: unknown) {
      const statusCode =
        err && typeof err === 'object' && 'statusCode' in err
          ? Number((err as { statusCode?: number }).statusCode)
          : 0;
      if (statusCode === 404 || statusCode === 410) {
        return { ok: false, expired: true, error: `HTTP ${statusCode}` };
      }
      return { ok: false, error: err instanceof Error ? err.message : 'Push delivery error' };
    }
  }

  async function upsertSubscription(params: {
    profileId: string;
    deviceLabel?: string;
    subscription: { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
    categories?: Partial<PushCategoryPreferences>;
  }) {
    const profileId = String(params.profileId || '').trim();
    const endpoint = String(params.subscription?.endpoint || '').trim();
    const p256dh = String(params.subscription?.keys?.p256dh || '').trim();
    const auth = String(params.subscription?.keys?.auth || '').trim();

    if (!profileId || !endpoint || !p256dh || !auth) {
      return { ok: false as const, status: 400, error: 'Некорректные данные подписки устройства.' };
    }
    if (!isValidPushEndpoint(endpoint)) {
      return { ok: false as const, status: 400, error: 'Недопустимый адрес push-службы.' };
    }

    return adapter.update(store => {
      const subId = `sub_${hashId(endpoint)}`;
      const existing = store.subscriptions.find((s) => s.subscriptionId === subId && s.profileId === profileId);

      const nextRecord: PushSubscriptionRecord = {
        subscriptionId: subId,
        profileId,
        deviceLabel: String(params.deviceLabel || existing?.deviceLabel || 'Телефон').slice(0, 64),
        endpoint,
        keys: { p256dh, auth },
        categories: {
          ...DEFAULT_CATEGORIES,
          ...(existing?.categories || {}),
          ...(params.categories || {}),
        },
        updatedAtMs: Date.now(),
      };

      // One active binding per endpoint -> rebinds cleanly if another profile signed in
      const filtered = store.subscriptions.filter((s) => s.endpoint !== endpoint);
      filtered.unshift(nextRecord);
      store.subscriptions = filtered;

      return {
        ok: true as const,
        subscriptionId: subId,
        categories: nextRecord.categories,
        updatedAtMs: nextRecord.updatedAtMs,
      };
    });
  }

  async function unsubscribeDevice(params: { profileId: string; endpoint?: string; subscriptionId?: string }) {
    const profileId = String(params.profileId || '').trim();
    const endpoint = String(params.endpoint || '').trim();
    const subscriptionId = String(params.subscriptionId || '').trim();
    if (!endpoint && !subscriptionId) return { ok: false as const, error: 'Устройство не указано.' };
    if (!profileId) return { ok: false as const, error: 'Профиль не указан.' };

    await adapter.update(store => {
      store.subscriptions = store.subscriptions.filter(s =>
        s.profileId !== profileId || (endpoint ? s.endpoint !== endpoint : s.subscriptionId !== subscriptionId)
      );
    });
    return { ok: true as const };
  }

  async function getStatus(profileId: string, endpoint?: string) {
    const cleanProfile = String(profileId || '').trim();
    if (!cleanProfile) {
      return { connected: false, devicesCount: 0, categories: DEFAULT_CATEGORIES };
    }
    const store = await adapter.read();
    const mine = store.subscriptions.filter((s) => s.profileId === cleanProfile);
    const currentDevice = endpoint ? mine.find((s) => s.endpoint === endpoint) : mine[0];
    return {
      connected: Boolean(currentDevice),
      subscriptionId: currentDevice?.subscriptionId || null,
      devicesCount: mine.length,
      categories: currentDevice?.categories || DEFAULT_CATEGORIES,
    };
  }

  async function sendTestNotification(profileId: string, endpoint?: string) {
    const store = await adapter.read();
    if (!endpoint) return { ok: false, error: 'Выберите устройство для проверки' };
    const target = store.subscriptions.find(
      (s) => s.profileId === profileId && (!endpoint || s.endpoint === endpoint)
    );
    if (!target) {
      return { ok: false, error: 'Устройство ещё не подписано на уведомления.' };
    }
    const res = await sendToSubscription(target, {
      title: 'АВАНПОСТ · Проверка связи',
      body: 'Уведомления на этом телефоне работают.',
      eventType: 'TEST',
    });
    if (res.expired) {
      await unsubscribeDevice({ profileId, endpoint });
    }
    return res;
  }

  async function dispatchTaskEvent(event: {
    taskId: string;
    eventType:
      | 'ASSIGNED'
      | 'DEADLINE_CHANGED'
      | 'DUE_24H'
      | 'DUE_2H'
      | 'SUBMITTED_FOR_REVIEW'
      | 'CHANGES_REQUESTED'
      | 'APPROVED'
      | 'FREE_TASK'
      | 'OFFICIAL_TEMPLATE';
    recipientProfileIds: string[];
    title: string;
    body: string;
    version: string | number;
  }) {
    const store = await adapter.read();
    const categoryKey: keyof PushCategoryPreferences =
      event.eventType === 'ASSIGNED'
        ? 'assigned'
        : event.eventType === 'DEADLINE_CHANGED'
        ? 'deadlineChanged'
        : event.eventType === 'DUE_24H'
        ? 'due24h'
        : event.eventType === 'DUE_2H'
        ? 'due2h'
        : event.eventType === 'FREE_TASK'
        ? 'freeTasks'
        : event.eventType === 'OFFICIAL_TEMPLATE'
        ? 'officialTemplates'
        : 'reviewUpdates';

    const recipients = new Set(event.recipientProfileIds.filter(Boolean));
    const matchingSubs = store.subscriptions.filter(
      (s) => recipients.has(s.profileId) && s.categories[categoryKey]
    );

    let sentCount = 0;
    let expiredRemoved = 0;
    for (const sub of matchingSubs) {
      const key = [event.taskId, event.eventType, event.version, sub.profileId, sub.subscriptionId].join(':');
      const current = await adapter.read();
      if (current.sentKeys[key] || pending.has(key)) continue;
      if (!current.subscriptions.some(s => s.endpoint === sub.endpoint && s.profileId === sub.profileId && s.categories[categoryKey])) continue;
      pending.add(key);
      try {
        const result = await sendToSubscription(sub, {
          title: event.title,
          body: event.body,
          taskId: event.taskId,
          eventType: event.eventType,
          tag: event.taskId + ':' + event.eventType,
        });
        if (result.expired) {
          await unsubscribeDevice({ profileId: sub.profileId, endpoint: sub.endpoint });
          expiredRemoved++;
        } else if (result.ok) {
          // Пока шла доставка, другой запрос мог изменить подписки и сроки.
          await adapter.update(latest => {
            const cutoff = Date.now() - 14 * 86400000;
            for (const [id, ts] of Object.entries(latest.sentKeys)) {
              if (ts < cutoff) delete latest.sentKeys[id];
            }
            latest.sentKeys[key] = Date.now();
          });
          sentCount++;
        }
      } finally {
        pending.delete(key);
      }
    }
    return { ok: true, sentCount, expiredRemoved };
  }

  async function syncTrackedTasks(tasks: TrackedTaskForDeadline[]) {
    const nextTracked: Record<string, TrackedTaskForDeadline> = {};
    for (const t of tasks) {
      if (t.id && t.status !== 'Готово' && t.dueTimestampMs && t.hasExactTime) {
        nextTracked[t.id] = {
          id: t.id,
          title: t.title,
          status: t.status,
          assigneeProfileId: t.assigneeProfileId,
          dueTimestampMs: t.dueTimestampMs,
          hasExactTime: t.hasExactTime,
          deadlineVersion: t.deadlineVersion || 1,
        };
      }
    }
    await adapter.update(store => { store.trackedTasks = nextTracked; });
  }

  async function runDeadlineTick() {
    const store = await adapter.read();
    const now = Date.now();
    for (const task of Object.values(store.trackedTasks)) {
      if (!task.dueTimestampMs || !task.hasExactTime || !task.assigneeProfileId) continue;
      if (task.status === 'Готово') continue;
      const diffMs = task.dueTimestampMs - now;
      // Ignore expired tasks after wake-up
      if (diffMs <= 0) continue;

      const timeStr = new Intl.DateTimeFormat('ru-RU', {
        timeZone: 'Europe/Moscow',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(task.dueTimestampMs));

      if (diffMs <= 2 * 60 * 60 * 1000) {
        await dispatchTaskEvent({
          taskId: task.id,
          eventType: 'DUE_2H',
          recipientProfileIds: [task.assigneeProfileId],
          title: 'До сдачи 2 часа',
          body: `${task.title} · до ${timeStr} МСК`,
          version: task.deadlineVersion || 1,
        });
      } else if (diffMs <= 24 * 60 * 60 * 1000) {
        await dispatchTaskEvent({
          taskId: task.id,
          eventType: 'DUE_24H',
          recipientProfileIds: [task.assigneeProfileId],
          title: 'Напоминание о задаче',
          body: `${task.title} · сдать до ${timeStr} МСК`,
          version: task.deadlineVersion || 1,
        });
      }
    }
  }

  return {
    publicKey,
    ready: adapter.ready,
    upsertSubscription,
    unsubscribeDevice,
    getStatus,
    sendTestNotification,
    dispatchTaskEvent,
    syncTrackedTasks,
    runDeadlineTick,
  };
}
