import { useCallback, useEffect, useState } from 'react';
import { Copy, Download, ExternalLink, RefreshCw, Smartphone, WifiOff } from 'lucide-react';
import { PushCategoryPreferences } from '../types';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function isVkInAppBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /VKClient|VKApp|vk\.com/i.test(navigator.userAgent || '');
}

export function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) &&
    !(window as unknown as { MSStream?: unknown }).MSStream
  );
}

export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return isOnline;
}

export function usePWAInstall() {
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(isStandalonePwa);
  const isIos = isIosDevice();

  useEffect(() => {
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
    };
    const handleAppInstalled = () => {
      setIsInstalled(true);
      setInstallEvent(null);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const promptInstall = async (): Promise<'installed' | 'ios_hint' | 'unavailable'> => {
    if (installEvent) {
      await installEvent.prompt();
      const res = await installEvent.userChoice;
      if (res.outcome === 'accepted') {
        setIsInstalled(true);
        setInstallEvent(null);
        return 'installed';
      }
      return 'unavailable';
    }
    if (isIos && !isInstalled) {
      return 'ios_hint';
    }
    return 'unavailable';
  };

  return {
    canPromptInstall: Boolean(installEvent),
    isIos,
    isInstalled,
    promptInstall,
  };
}

// Stage 12: Non-destructive Service Worker update prompt with single controllerchange reload
export function useSWUpdate(onBeforeApplyUpdate?: () => Promise<void> | void) {
  const [updateReady, setUpdateReady] = useState(false);
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;

    let refreshing = false;
    const onControllerChange = () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

    let registrationRef: ServiceWorkerRegistration | null = null;
    navigator.serviceWorker
      .getRegistration()
      .then((reg) => {
        if (!reg) return;
        registrationRef = reg;
        if (reg.waiting) {
          setWaitingWorker(reg.waiting);
          setUpdateReady(true);
        }
        reg.addEventListener('updatefound', () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              setWaitingWorker(installing);
              setUpdateReady(true);
            }
          });
        });
      })
      .catch(() => {
        // Ignore registration check errors
      });

    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      void registrationRef;
    };
  }, []);

  const applyUpdate = useCallback(async () => {
    if (onBeforeApplyUpdate) {
      await onBeforeApplyUpdate();
    }
    if (waitingWorker) {
      waitingWorker.postMessage({ type: 'SKIP_WAITING' });
    } else {
      window.location.reload();
    }
  }, [onBeforeApplyUpdate, waitingWorker]);

  return { updateReady, applyUpdate, dismissUpdate: () => setUpdateReady(false) };
}

export function VkBrowserBanner({ onShowToast }: { onShowToast: (msg: string) => void }) {
  if (!isVkInAppBrowser()) return null;

  return (
    <div className="mx-3 mt-2 rounded-xl border border-[#FF009D]/70 bg-[#151D22] p-3 flex items-center justify-between gap-2">
      <div className="min-w-0">
        <p className="text-xs font-extrabold text-white">Открыто внутри ВК</p>
        <p className="text-[11px] text-[#A7B5BC] leading-snug">
          Чтобы установить АВАНПОСТ и включить push-уведомления, откройте ссылку в Chrome или Safari.
        </p>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(window.location.href);
              onShowToast('Ссылка скопирована — вставьте в браузер');
            } catch {
              onShowToast('Скопируйте ссылку из меню ⋮ сверху');
            }
          }}
          className="inline-flex items-center gap-1 rounded-lg bg-[#0BFF11] px-2.5 py-1.5 text-[11px] font-extrabold text-[#070B0D]"
        >
          <Copy className="w-3 h-3" />
          <span>Ссылка</span>
        </button>
        <a
          href={window.location.href}
          target="_blank"
          rel="noopener noreferrer"
          className="p-1.5 rounded-lg border border-[#232F36] bg-[#0E1417] text-[#0BFF11]"
          title="Открыть в браузере"
        >
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>
    </div>
  );
}

export function OfflineBanner({
  queueCount,
  simulatedOffline = false,
}: {
  queueCount: number;
  simulatedOffline?: boolean;
}) {
  const realOnline = useOnlineStatus();
  const isOnline = realOnline && !simulatedOffline;
  if (isOnline && queueCount === 0) return null;

  return (
    <div className="mx-3 mt-2 rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-xs flex items-center justify-between gap-2">
      <div className="flex items-center gap-2 text-[#A7B5BC]">
        <WifiOff className="w-3.5 h-3.5 text-[#FF009D] shrink-0" />
        <span>
          {!isOnline
            ? 'Нет сети — работаем офлайн, черновики сохраняются на телефоне'
            : `В очереди отправки: ${queueCount}`}
        </span>
      </div>
      {queueCount > 0 && (
        <span className="font-mono text-[11px] font-bold text-[#0BFF11] shrink-0">
          {queueCount} в очереди
        </span>
      )}
    </div>
  );
}

export function UpdateReadyBanner({
  visible,
  onApply,
  onDismiss,
}: {
  visible: boolean;
  onApply: () => void;
  onDismiss: () => void;
}) {
  if (!visible) return null;
  return (
    <div className="mx-3 mt-2 rounded-xl border border-[#01A824] bg-[#151D22] px-3 py-2.5 flex items-center justify-between gap-2">
      <div className="min-w-0">
        <p className="text-xs font-extrabold text-white">Вышло обновление АВАНПОСТ</p>
        <p className="text-[11px] text-[#A7B5BC]">Черновик сохранится. Перезагрузите, когда удобно.</p>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onApply}
          className="inline-flex items-center gap-1 rounded-lg bg-[#0BFF11] px-2.5 py-1.5 text-[11px] font-extrabold text-[#070B0D]"
        >
          <RefreshCw className="w-3 h-3" />
          <span>Обновить</span>
        </button>
        <button
          type="button"
          onClick={onDismiss}
          className="rounded-lg border border-[#232F36] bg-[#0E1417] px-2 py-1.5 text-[11px] font-bold text-[#A7B5BC]"
        >
          Позже
        </button>
      </div>
    </div>
  );
}

export function PWAInstallCard({ onShowToast }: { onShowToast: (msg: string) => void }) {
  const { canPromptInstall, isIos, isInstalled, promptInstall } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return (
      <div className="rounded-xl border border-[#232F36] bg-[#151D22] p-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <Smartphone className="w-4 h-4 text-[#0BFF11]" />
          <div>
            <p className="text-xs font-bold text-white">Приложение установлено на экран</p>
            <p className="text-[11px] text-[#A7B5BC]">Работает без адресной строки и хранит шаблоны офлайн</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-[#232F36] bg-[#151D22] p-3 space-y-2">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold text-white">Установить на телефон</p>
          <p className="text-[11px] text-[#A7B5BC]">
            {isIos
              ? 'iPhone Safari: Поделиться → На экран «Домой»'
              : 'Быстрый запуск без строки браузера и push-уведомления'}
          </p>
        </div>
        <button
          type="button"
          onClick={async () => {
            if (canPromptInstall || isIos) {
              const res = await promptInstall();
              if (res === 'ios_hint') {
                setShowGuide((v) => !v);
              } else if (res === 'unavailable') {
                setShowGuide((v) => !v);
                onShowToast('Откройте меню браузера ⋮ и выберите «Установить приложение»');
              }
            } else {
              setShowGuide((v) => !v);
            }
          }}
          className="shrink-0 inline-flex items-center gap-1.5 rounded-lg bg-[#0BFF11] px-3 py-1.5 text-xs font-extrabold text-[#070B0D] active:scale-95 transition"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Установить</span>
        </button>
      </div>
      {showGuide && (
        <div className="rounded-lg border border-[#232F36] bg-[#0E1417] p-2.5 text-[11px] text-[#A7B5BC] leading-relaxed">
          {isIos ? (
            <>
              В Safari нажмите <strong className="text-white">«Поделиться»</strong> (квадрат со стрелкой вверх), затем выберите <strong className="text-[#0BFF11]">«На экран Домой»</strong> и нажмите «Добавить».
            </>
          ) : (
            <>
              Откройте меню браузера <strong className="text-white">⋮</strong> в Chrome и выберите <strong className="text-[#0BFF11]">«Установить приложение»</strong> (или «Добавить на главный экран»).
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ---------- Stage 13B / 14 / 15: Web Push Client Helpers ----------

export type PushClientStatus =
  | 'unsupported'
  | 'ios_install_required'
  | 'denied'
  | 'default'
  | 'subscribed'
  | 'unsubscribed';

export interface PushClientState {
  status: PushClientStatus;
  endpoint?: string;
  serverConnected: boolean;
  devicesCount: number;
  categories?: PushCategoryPreferences;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

let pushAuth: Record<string, string> = {};
export function setPushSession(profileId: string, session?: string) {
  pushAuth = session ? { 'X-Profile-Id': profileId, 'X-Session': session } : {};
}

export async function getPushClientState(profileId: string): Promise<PushClientState> {
  if (
    typeof window === 'undefined' ||
    typeof Notification === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window)
  ) {
    return { status: 'unsupported', serverConnected: false, devicesCount: 0 };
  }

  if (isIosDevice() && !isStandalonePwa()) {
    return { status: 'ios_install_required', serverConnected: false, devicesCount: 0 };
  }

  const perm = Notification.permission;
  if (perm === 'denied') {
    return { status: 'denied', serverConnected: false, devicesCount: 0 };
  }

  let endpoint = '';
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    endpoint = sub?.endpoint || '';
  } catch {
    endpoint = '';
  }

  let serverConnected = false;
  let devicesCount = 0;
  let categories: PushCategoryPreferences | undefined;

  if (profileId) {
    try {
      const qs = new URLSearchParams({ profileId, ...(endpoint ? { endpoint } : {}) });
      const resp = await fetch(`/api/push/status?${qs.toString()}`, { headers: pushAuth, cache: 'no-store' });
      if (resp.ok) {
        const data = await resp.json();
        serverConnected = Boolean(data.connected);
        devicesCount = Number(data.devicesCount || 0);
        categories = data.categories;
      }
    } catch {
      // Offline
    }
  }

  if (endpoint && serverConnected) {
    return { status: 'subscribed', endpoint, serverConnected, devicesCount, categories };
  }
  if (perm === 'granted') {
    return { status: 'unsubscribed', endpoint, serverConnected, devicesCount, categories };
  }
  return { status: 'default', endpoint, serverConnected, devicesCount, categories };
}

export async function subscribeDeviceToPush(params: {
  profileId: string;
  deviceLabel: string;
  categories?: Partial<PushCategoryPreferences>;
}): Promise<{ ok: boolean; error?: string; endpoint?: string }> {
  if (typeof Notification === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    return { ok: false, error: 'Push-уведомления не поддерживаются этим браузером.' };
  }
  if (isIosDevice() && !isStandalonePwa()) {
    return { ok: false, error: 'На iPhone сначала добавьте АВАНПОСТ на экран «Домой».' };
  }

  const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (perm !== 'granted') {
    return { ok: false, error: 'Разрешение на уведомления не выдано.' };
  }

  const keyResp = await fetch('/api/push/vapid-public-key', { cache: 'no-store' });
  const keyJson = await keyResp.json().catch(() => ({}));
  if (!keyResp.ok || !keyJson.publicKey) {
    return { ok: false, error: 'Сервер push-уведомлений ещё не настроен.' };
  }

  const reg = (await navigator.serviceWorker.getRegistration()) || (await navigator.serviceWorker.ready);
  if (!reg) {
    return { ok: false, error: 'Service Worker ещё не активен (в dev-режиме включится после сборки).' };
  }

  let sub = await reg.pushManager.getSubscription();
  const appServerKey = urlBase64ToUint8Array(String(keyJson.publicKey));
  const previous = sub?.options.applicationServerKey;
  if (sub && previous && (previous.byteLength !== appServerKey.length ||
      new Uint8Array(previous).some((byte, i) => byte !== appServerKey[i]))) {
    if (!await sub.unsubscribe()) return { ok: false, error: 'Не удалось обновить подписку' };
    sub = null;
  }
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: appServerKey.buffer as ArrayBuffer,
    });
  }

  const rawSub = sub.toJSON();
  const resp = await fetch('/api/push/subscribe', {
    method: 'POST',
    headers: { ...pushAuth, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      profileId: params.profileId,
      deviceLabel: params.deviceLabel,
      subscription: rawSub,
      categories: params.categories,
    }),
  });
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok || !json.ok) {
    return { ok: false, error: json.error || 'Не удалось сохранить подписку на сервере.' };
  }
  localStorage.setItem('avanpost_push_owner', params.profileId);
  return { ok: true, endpoint: sub.endpoint };
}

export async function updatePushCategoriesOnServer(params: {
  profileId: string;
  deviceLabel: string;
  categories: PushCategoryPreferences;
}): Promise<boolean> {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (!sub) return false;
    const resp = await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: { ...pushAuth, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        profileId: params.profileId,
        deviceLabel: params.deviceLabel,
        subscription: sub.toJSON(),
        categories: params.categories,
      }),
    });
    return resp.ok;
  } catch {
    return false;
  }
}

export async function unsubscribeDeviceFromPush(profileId: string): Promise<{ ok: boolean }> {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (!sub) return { ok: false };
    const response = await fetch('/api/push/unsubscribe', {
      method: 'POST',
      headers: { ...pushAuth, 'Content-Type': 'application/json' },
      body: JSON.stringify({ profileId, endpoint: sub.endpoint }),
    });
    if (!response.ok) return { ok: false };
    localStorage.removeItem('avanpost_push_owner');
    await sub.unsubscribe();
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

export async function sendTestPushToDevice(profileId: string): Promise<{ ok: boolean; error?: string }> {
  let endpoint = '';
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    endpoint = sub?.endpoint || '';
  } catch {
    endpoint = '';
  }
  if (!endpoint) return { ok: false, error: 'Сначала подключите это устройство' };
  const resp = await fetch('/api/push/test', {
    method: 'POST',
    headers: { ...pushAuth, 'Content-Type': 'application/json' },
    body: JSON.stringify({ profileId, endpoint }),
  });
  const json = await resp.json().catch(() => ({}));
  return { ok: Boolean(resp.ok && json.ok), error: json.error };
}

export async function dispatchPushTaskEvent(payload: {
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
}): Promise<void> {
  try {
    await fetch('/api/push/events', {
      method: 'POST',
      headers: { ...pushAuth, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    // Non-blocking
  }
}

export async function syncTrackedTasksForPush(
  tasks: Array<{
    id: string;
    title: string;
    status: string;
    assigneeProfileId?: string;
    dueTimestampMs?: number;
    hasExactTime?: boolean;
    deadlineVersion?: number;
  }>
): Promise<void> {
  try {
    await fetch('/api/push/sync-tasks', {
      method: 'POST',
      headers: { ...pushAuth, 'Content-Type': 'application/json' },
      body: JSON.stringify({ tasks }),
    });
  } catch {
    // Non-blocking
  }
}
