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
    if (parsed.protocol !== 'https:') return false;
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
    return ALLOWED_PUSH_HOST_SUFFIXES.some((suffix) => host === suffix || host.endsWith(suffix));
  } catch {
    return false;
  }
}

export interface PushStoreAdapter {
  read(): PushStoreState;
  write(next: PushStoreState): void;
}

class JsonFilePushStore implements PushStoreAdapter {
  private filePath: string;

  constructor(dataDir: string) {
    this.filePath = path.join(dataDir, 'push-store.json');
  }

  read(): PushStoreState {
    try {
      if (!fs.existsSync(this.filePath)) {
        return { subscriptions: [], sentKeys: {}, trackedTasks: {} };
      }
      const raw = fs.readFileSync(this.filePath, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<PushStoreState>;
      return {
        subscriptions: Array.isArray(parsed.subscriptions) ? parsed.subscriptions : [],
        sentKeys: parsed.sentKeys && typeof parsed.sentKeys === 'object' ? parsed.sentKeys : {},
        trackedTasks: parsed.trackedTasks && typeof parsed.trackedTasks === 'object' ? parsed.trackedTasks : {},
      };
    } catch {
      return { subscriptions: [], sentKeys: {}, trackedTasks: {} };
    }
  }

  write(next: PushStoreState): void {
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(this.filePath, JSON.stringify(next, null, 2), 'utf-8');
    } catch {
      // Ignore read-only filesystem edge cases gracefully
    }
  }
}

export function createPushService(rootDir: string) {
  const dataDir = process.env.PUSH_DATA_DIR || path.join(rootDir, 'data');
  const adapter: PushStoreAdapter = new JsonFilePushStore(dataDir);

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

  function upsertSubscription(params: {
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

    const store = adapter.read();
    const subId = `sub_${hashId(endpoint)}`;
    const existing = store.subscriptions.find((s) => s.subscriptionId === subId);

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
    adapter.write({ ...store, subscriptions: filtered });

    return {
      ok: true as const,
      subscriptionId: subId,
      categories: nextRecord.categories,
      updatedAtMs: nextRecord.updatedAtMs,
    };
  }

  function unsubscribeDevice(params: { profileId: string; endpoint?: string; subscriptionId?: string }) {
    const profileId = String(params.profileId || '').trim();
    const endpoint = String(params.endpoint || '').trim();
    const subscriptionId = String(params.subscriptionId || '').trim();
    if (!profileId) return { ok: false as const, error: 'Профиль не указан.' };

    const store = adapter.read();
    const next = store.subscriptions.filter((s) => {
      if (s.profileId !== profileId) return true;
      if (endpoint && s.endpoint === endpoint) return false;
      if (subscriptionId && s.subscriptionId === subscriptionId) return false;
      if (!endpoint && !subscriptionId) return false;
      return true;
    });
    adapter.write({ ...store, subscriptions: next });
    return { ok: true as const };
  }

  function getStatus(profileId: string, endpoint?: string) {
    const cleanProfile = String(profileId || '').trim();
    if (!cleanProfile) {
      return { connected: false, devicesCount: 0, categories: DEFAULT_CATEGORIES };
    }
    const store = adapter.read();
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
    const store = adapter.read();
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
      adapter.write({
        ...store,
        subscriptions: store.subscriptions.filter((s) => s.subscriptionId !== target.subscriptionId),
      });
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
    const store = adapter.read();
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

    const expiredIds = new Set<string>();
    const sentKeys = { ...store.sentKeys };
    let sentCount = 0;

    for (const sub of matchingSubs) {
      const dedupeKey = `${event.taskId}:${event.eventType}:${event.version}:${sub.profileId}:${sub.subscriptionId}`;
      if (sentKeys[dedupeKey]) continue;
      const res = await sendToSubscription(sub, {
        title: event.title,
        body: event.body,
        taskId: event.taskId,
        eventType: event.eventType,
        tag: `${event.taskId}:${event.eventType}`,
      });
      if (res.ok) {
        sentKeys[dedupeKey] = Date.now();
        sentCount++;
      } else if (res.expired) {
        expiredIds.add(sub.subscriptionId);
      }
    }

    const nextSubs = expiredIds.size
      ? store.subscriptions.filter((s) => !expiredIds.has(s.subscriptionId))
      : store.subscriptions;

    // Prune old dedupe keys > 14 days
    const cutoff = Date.now() - 14 * 24 * 60 * 60 * 1000;
    for (const [k, ts] of Object.entries(sentKeys)) {
      if (ts < cutoff) delete sentKeys[k];
    }

    adapter.write({ ...store, subscriptions: nextSubs, sentKeys });
    return { ok: true, sentCount, expiredRemoved: expiredIds.size };
  }

  function syncTrackedTasks(tasks: TrackedTaskForDeadline[]) {
    const store = adapter.read();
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
    adapter.write({ ...store, trackedTasks: nextTracked });
  }

  async function runDeadlineTick() {
    const store = adapter.read();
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
    upsertSubscription,
    unsubscribeDevice,
    getStatus,
    sendTestNotification,
    dispatchTaskEvent,
    syncTrackedTasks,
    runDeadlineTick,
  };
}
