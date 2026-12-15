import { useEffect, useState } from 'react';
import { Download, Smartphone, WifiOff } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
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
  const [isInstalled, setIsInstalled] = useState(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true
    );
  });

  const isIos =
    typeof navigator !== 'undefined' &&
    /iPad|iPhone|iPod/.test(navigator.userAgent) &&
    !(window as unknown as { MSStream?: unknown }).MSStream;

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

export function OfflineBanner({ queueCount }: { queueCount: number }) {
  const isOnline = useOnlineStatus();
  if (isOnline && queueCount === 0) return null;

  return (
    <div className="mx-3 mt-2 rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-xs flex items-center justify-between gap-2">
      <div className="flex items-center gap-2 text-[#A7B5BC]">
        <WifiOff className="w-3.5 h-3.5 text-[#FF009D] shrink-0" />
        <span>
          {!isOnline
            ? 'Нет сети — работаем офлайн, изменения сохраняются локально'
            : `В очереди синхронизации: ${queueCount}`}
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

export function PWAInstallCard({ onShowToast }: { onShowToast: (msg: string) => void }) {
  const { canPromptInstall, isIos, isInstalled, promptInstall } = usePWAInstall();
  const [showIosGuide, setShowIosGuide] = useState(false);

  if (isInstalled) {
    return (
      <div className="rounded-xl border border-[#232F36] bg-[#151D22] p-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <Smartphone className="w-4 h-4 text-[#0BFF11]" />
          <div>
            <p className="text-xs font-bold text-white">Приложение установлено на экран</p>
            <p className="text-[11px] text-[#A7B5BC]">Офлайн-кэш шаблонов и черновиков активен</p>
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
              : 'Быстрый запуск без браузерной строки и работа без интернета'}
          </p>
        </div>
        {(canPromptInstall || isIos) && (
          <button
            type="button"
            onClick={async () => {
              const res = await promptInstall();
              if (res === 'ios_hint') {
                setShowIosGuide((v) => !v);
              } else if (res === 'unavailable') {
                onShowToast('Откройте меню браузера и выберите «Установить приложение»');
              }
            }}
            className="shrink-0 inline-flex items-center gap-1.5 rounded-lg bg-[#0BFF11] px-3 py-1.5 text-xs font-extrabold text-[#070B0D] active:scale-95 transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Установить</span>
          </button>
        )}
      </div>
      {showIosGuide && (
        <div className="rounded-lg border border-[#232F36] bg-[#0E1417] p-2.5 text-[11px] text-[#A7B5BC] leading-relaxed">
          Нажмите кнопку <strong className="text-white">«Поделиться»</strong> (квадрат со стрелкой вверх) внизу Safari, затем выберите <strong className="text-[#0BFF11]">«На экран Домой»</strong> и нажмите «Добавить».
        </div>
      )}
    </div>
  );
}
