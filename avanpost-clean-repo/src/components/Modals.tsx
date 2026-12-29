import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellOff,
  Check,
  Cloud,
  Copy,
  ExternalLink,
  HelpCircle,
  ImagePlus,
  Lock,
  LogOut,
  Megaphone,
  QrCode,
  RefreshCw,
  Send,
  ShieldAlert,
  Sliders,
  UploadCloud,
  X,
} from 'lucide-react';
import {
  AVATAR_EMOJIS,
  GOOGLE_APPS_SCRIPT_FULL_TEMPLATE,
} from '../data/avanpostData';
import { compressAvatarFile, hashPin } from '../lib/crypto';
import {
  PWAInstallCard,
  PushClientState,
  getPushClientState,
  sendTestPushToDevice,
  subscribeDeviceToPush,
  unsubscribeDeviceFromPush,
  updatePushCategoriesOnServer,
} from '../hooks/usePWA';
import {
  AppSettings,
  PushCategoryPreferences,
  RosterMember,
  SquadAnnouncement,
  SyncQueueItem,
  UserProfile,
} from '../types';

const DEFAULT_PUSH_CATS: PushCategoryPreferences = {
  assigned: true,
  deadlineChanged: true,
  due24h: true,
  due2h: false,
  reviewUpdates: true,
  freeTasks: false,
  officialTemplates: false,
};

const PUSH_CATEGORY_ITEMS: Array<{
  key: keyof PushCategoryPreferences;
  label: string;
  hint: string;
}> = [
  { key: 'assigned', label: 'Назначена новая задача', hint: 'Когда штаб передал задачу лично вам' },
  { key: 'deadlineChanged', label: 'Изменился срок задачи', hint: 'Если обновили дедлайн по вашей задаче' },
  { key: 'due24h', label: 'Напоминание за 24 часа', hint: 'Для задач с точным временем (МСК)' },
  { key: 'due2h', label: 'Срочное напоминание за 2 часа', hint: 'Когда остаётся 2 часа до сдачи' },
  { key: 'reviewUpdates', label: 'Статус проверки работ', hint: 'Принята или возвращена на доработку' },
  { key: 'freeTasks', label: 'Появились свободные задачи', hint: 'Общие уведомления о новых задачах в ленте' },
  { key: 'officialTemplates', label: 'Новые официальные шаблоны', hint: 'Когда Штаб добавил новый шаблон' },
];

export function ProfileModal({
  profile,
  settings,
  roster,
  syncingCloud,
  onSaveProfile,
  onUpdateSettings,
  onOpenTransferQr,
  onOpenNotifications,
  onOpenHelpCenter,
  onOpenAccessModal,
  onResetSession,
  onSyncNow,
  onClose,
  onShowToast,
}: {
  profile: UserProfile;
  settings: AppSettings;
  roster: RosterMember[];
  syncingCloud: boolean;
  onSaveProfile: (next: UserProfile) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onOpenTransferQr: () => void;
  onOpenNotifications: () => void;
  onOpenHelpCenter: () => void;
  onOpenAccessModal: () => void;
  onResetSession: () => void;
  onSyncNow: () => void;
  onClose: () => void;
  onShowToast: (msg: string) => void;
}) {
  const [nickname, setNickname] = useState(profile.nickname);
  const [avatarEmoji, setAvatarEmoji] = useState(profile.avatarEmoji || '⚡');
  const [avatarPhoto, setAvatarPhoto] = useState(profile.avatarPhotoDataUrl || '');
  const [vkUrl, setVkUrl] = useState(profile.vkUrl || '');
  const [phone, setPhone] = useState(profile.phone || '');
  const [newPin, setNewPin] = useState('');
  const [confirmLogout, setConfirmLogout] = useState(false);
  const photoRef = useRef<HTMLInputElement | null>(null);

  const takenEmojiOwners = useMemo(() => {
    const map = new Map<string, string>();
    for (const member of roster) {
      if (member.profileId === profile.profileId) continue;
      if (
        !member.profileId &&
        profile.nickname &&
        member.nickname.toLowerCase() === profile.nickname.toLowerCase()
      ) {
        continue;
      }
      if (member.avatarEmoji) {
        map.set(member.avatarEmoji, member.nickname);
      }
    }
    return map;
  }, [roster, profile.profileId, profile.nickname]);

  const takenNicknameOwner = useMemo(() => {
    const clean = nickname.trim().toLowerCase();
    if (!clean) return null;
    return (
      roster.find(
        (m) =>
          m.profileId !== profile.profileId &&
          m.nickname.trim().toLowerCase() === clean
      ) || null
    );
  }, [roster, nickname, profile.profileId]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (nickname.trim().length < 2) {
      onShowToast('Позывной должен содержать минимум 2 символа');
      return;
    }
    if (takenNicknameOwner) {
      onShowToast(`Позывной «${takenNicknameOwner.nickname}» уже занят другим бойцом`);
      return;
    }
    const ownerOfChosen = takenEmojiOwners.get(avatarEmoji);
    if (ownerOfChosen) {
      onShowToast(`Эмодзи ${avatarEmoji} уже занят бойцом «${ownerOfChosen}»`);
      return;
    }
    let nextPinHash = profile.pinHash;
    if (newPin.trim()) {
      if (!/^\d{4}$/.test(newPin.trim())) {
        onShowToast('PIN-код должен состоять ровно из 4 цифр');
        return;
      }
      nextPinHash = await hashPin(newPin.trim());
    }
    onSaveProfile({
      ...profile,
      nickname: nickname.trim(),
      avatarEmoji,
      avatarPhotoDataUrl: avatarPhoto,
      vkUrl: vkUrl.trim(),
      phone: phone.trim(),
      pinHash: nextPinHash,
      updatedAt: Date.now(),
    });
    onShowToast('Профиль обновлён');
    onClose();
  };

  const isPrivileged = profile.role === 'ADMIN' || profile.role === 'TRUSTED';

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-end @md:items-center justify-center p-0 @md:p-4">
      <form
        onSubmit={handleSave}
        className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-t-3xl @md:rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-base font-extrabold text-white truncate">
              {profile.nickname || 'Боец'} · Мой профиль
            </h3>
            <p className="text-[11px] text-[#0BFF11] font-bold">
              {profile.role === 'ADMIN' ? 'Админ' : profile.role === 'TRUSTED' ? 'Доверенный' : 'Боец'}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onSyncNow}
              disabled={syncingCloud}
              className="inline-flex items-center gap-1 rounded-lg border border-[#232F36] bg-[#151D22] px-2.5 py-1.5 text-[11px] font-bold text-[#0BFF11] disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingCloud ? 'animate-spin' : ''}`} />
              <span>Обновить</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-[#151D22] text-[#A7B5BC]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Quick Actions inside Profile (Stage 10) */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenNotifications();
            }}
            className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-xs font-bold text-white hover:border-[#01A824]"
          >
            <Bell className="w-4 h-4 text-[#0BFF11]" />
            <span>Уведомления</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenHelpCenter();
            }}
            className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-xs font-bold text-white hover:border-[#01A824]"
          >
            <HelpCircle className="w-4 h-4 text-[#0BFF11]" />
            <span>Помощь и уроки</span>
          </button>
        </div>

        <PWAInstallCard onShowToast={onShowToast} />

        {/* Avatar & Emoji */}
        <div className="flex items-center gap-3">
          {avatarPhoto ? (
            <img
              src={avatarPhoto}
              alt="Аватар"
              className="w-14 h-14 rounded-2xl object-cover border border-[#0BFF11]"
            />
          ) : (
            <div className="w-14 h-14 rounded-2xl bg-[#151D22] border border-[#232F36] flex items-center justify-center text-2xl">
              {avatarEmoji}
            </div>
          )}
          <div className="space-y-1.5">
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => photoRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-lg bg-[#151D22] border border-[#232F36] px-2.5 py-1.5 text-xs font-bold text-[#0BFF11]"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                <span>Загрузить фото</span>
              </button>
              {avatarPhoto && (
                <button
                  type="button"
                  onClick={() => setAvatarPhoto('')}
                  className="rounded-lg bg-[#151D22] border border-[#232F36] px-2.5 py-1.5 text-xs font-bold text-[#FF009D]"
                >
                  Сбросить
                </button>
              )}
            </div>
            <p className="text-[11px] text-[#A7B5BC]">Фото сжимается для быстрого списка Штаба</p>
          </div>
          <input
            ref={photoRef}
            type="file"
            accept="image/*"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              try {
                const compressed = await compressAvatarFile(file);
                setAvatarPhoto(compressed);
              } catch {
                onShowToast('Не удалось обработать фото');
              }
              e.target.value = '';
            }}
            className="hidden"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#A7B5BC]">Уникальный эмодзи отряда</span>
            <span className="text-[11px] text-[#A7B5BC]">Занятые 🔒</span>
          </div>
          <div className="grid grid-cols-8 gap-1.5 max-h-32 overflow-y-auto p-1 rounded-xl border border-[#232F36] bg-[#070B0D]">
            {AVATAR_EMOJIS.map((em) => {
              const owner = takenEmojiOwners.get(em);
              const isSelected = avatarEmoji === em;
              return (
                <button
                  key={em}
                  type="button"
                  disabled={Boolean(owner)}
                  onClick={() => setAvatarEmoji(em)}
                  title={owner ? `Занят: ${owner}` : `Выбрать ${em}`}
                  className={`relative h-9 rounded-lg border text-base flex items-center justify-center transition ${
                    owner
                      ? 'border-[#232F36] bg-[#0E1417] opacity-35 cursor-not-allowed'
                      : isSelected
                      ? 'border-[#0BFF11] bg-[#151D22]'
                      : 'border-[#232F36] bg-[#0E1417] hover:border-[#A7B5BC]'
                  }`}
                >
                  <span>{em}</span>
                  {owner && <Lock className="w-2.5 h-2.5 text-[#FF009D] absolute bottom-0.5 right-0.5" />}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-[#A7B5BC] mb-1">Позывной / Имя *</label>
          <input
            type="text"
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            className={`w-full min-h-[42px] rounded-xl border bg-[#151D22] px-3 py-2 text-sm text-white outline-none ${
              takenNicknameOwner ? 'border-[#FF009D]' : 'border-[#232F36]'
            }`}
          />
          {takenNicknameOwner && (
            <p className="text-[11px] font-semibold text-[#FF009D] mt-1">
              Этот позывной уже занят бойцом ({takenNicknameOwner.avatarEmoji} {takenNicknameOwner.nickname}).
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 @md:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-[#A7B5BC] mb-1">Ссылка ВК</label>
            <input
              type="url"
              value={vkUrl}
              onChange={(e) => setVkUrl(e.target.value)}
              placeholder="https://vk.ru/..."
              className="w-full min-h-[42px] rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#A7B5BC] mb-1">Телефон</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+7 999 ..."
              className="w-full min-h-[42px] rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-sm text-white"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-[#A7B5BC] mb-1">
            Сменить 4-значный PIN (оставьте пустым, если не меняете)
          </label>
          <input
            type="password"
            inputMode="numeric"
            maxLength={4}
            value={newPin}
            onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
            placeholder="••••"
            className="w-full min-h-[42px] rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 font-mono text-sm text-white"
          />
        </div>

        {/* Tool Preferences (moved cleanly out of top bar — Stages 07 & 10) */}
        <div className="rounded-xl border border-[#232F36] bg-[#151D22] p-3 space-y-2.5">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-[#0BFF11]" />
            <span className="text-xs font-extrabold text-white">Настройки инструментов</span>
          </div>

          <label className="flex items-center justify-between gap-2 cursor-pointer">
            <div>
              <p className="text-xs font-bold text-white">Всегда показывать все инструменты</p>
              <p className="text-[11px] text-[#A7B5BC]">В редакторе сразу видны текст, инверсия и слои</p>
            </div>
            <input
              type="checkbox"
              checked={Boolean(settings.alwaysShowAllTools || !settings.isLiteMode)}
              onChange={(e) =>
                onUpdateSettings({
                  alwaysShowAllTools: e.target.checked,
                  isLiteMode: !e.target.checked,
                })
              }
              className="w-4 h-4 accent-[#0BFF11]"
            />
          </label>

          <label className="flex items-center justify-between gap-2 cursor-pointer">
            <div>
              <p className="text-xs font-bold text-white">Короткие советы дня</p>
              <p className="text-[11px] text-[#A7B5BC]">Показывать полезную подсказку на Главной</p>
            </div>
            <input
              type="checkbox"
              checked={settings.tipsEnabled !== false}
              onChange={(e) => onUpdateSettings({ tipsEnabled: e.target.checked })}
              className="w-4 h-4 accent-[#0BFF11]"
            />
          </label>

          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-xs font-bold text-[#A7B5BC]">Формат скачивания</span>
            <div className="flex gap-1.5">
              {[
                { id: 'JPEG_PHOTO' as const, label: 'JPG' },
                { id: 'PNG_FILE' as const, label: 'PNG' },
              ].map((fmt) => (
                <button
                  key={fmt.id}
                  type="button"
                  onClick={() => onUpdateSettings({ defaultExportFormat: fmt.id })}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold border ${
                    settings.defaultExportFormat === fmt.id
                      ? 'border-[#0BFF11] bg-[#0E1417] text-[#0BFF11]'
                      : 'border-[#232F36] bg-[#070B0D] text-[#A7B5BC]'
                  }`}
                >
                  {fmt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Cloud / Transfer / Staff Management */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenTransferQr();
            }}
            className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#232F36] bg-[#151D22] py-2.5 px-3 text-xs font-bold text-[#0BFF11]"
          >
            <QrCode className="w-4 h-4" />
            <span>Перенести по QR</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenAccessModal();
            }}
            className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#232F36] bg-[#151D22] py-2.5 px-3 text-xs font-bold text-white"
          >
            <Cloud className="w-4 h-4 text-[#0BFF11]" />
            <span>{isPrivileged ? 'Управление Штабом' : 'Сервер и доступ'}</span>
          </button>
        </div>

        <button
          type="submit"
          className="w-full min-h-[46px] rounded-xl bg-[#0BFF11] py-3 text-sm font-extrabold text-[#070B0D]"
        >
          Сохранить профиль
        </button>

        {/* Sign out on this device */}
        <div className="pt-2 border-t border-[#232F36]">
          {!confirmLogout ? (
            <button
              type="button"
              onClick={() => setConfirmLogout(true)}
              className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#FF009D]/50 bg-[#151D22] py-2 text-xs font-bold text-[#FF009D]"
            >
              <LogOut className="w-4 h-4" />
              <span>Выйти на этом устройстве</span>
            </button>
          ) : (
            <div className="rounded-xl border border-[#FF009D] bg-[#151D22] p-3 space-y-2">
              <p className="text-xs text-[#A7B5BC]">
                Сбросить привязку аккаунта? Локальные проекты останутся на телефоне, но потребуется повторный вход.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmLogout(false)}
                  className="flex-1 rounded-lg border border-[#232F36] bg-[#0E1417] py-2 text-xs font-bold text-white"
                >
                  Отмена
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onResetSession();
                  }}
                  className="flex-1 rounded-lg bg-[#FF009D] py-2 text-xs font-extrabold text-white"
                >
                  Выйти
                </button>
              </div>
            </div>
          )}
        </div>
      </form>
    </div>
  );
}

export function NotificationsModal({
  profile,
  settings,
  announcements,
  syncQueue,
  syncingCloud,
  onRefreshCloud,
  onPublishAnnouncement,
  onMarkAllRead,
  onUpdateSettings,
  onOpenTask,
  onOpenRecoverPushLesson,
  onRetrySyncQueue,
  onClearSyncQueue,
  onClose,
  onShowToast,
}: {
  profile: UserProfile;
  settings: AppSettings;
  announcements: SquadAnnouncement[];
  syncQueue: SyncQueueItem[];
  syncingCloud: boolean;
  onRefreshCloud: () => void;
  onPublishAnnouncement: (title: string, body: string, actionUrl?: string) => void;
  onMarkAllRead: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onOpenTask?: (taskId: string) => void;
  onOpenRecoverPushLesson?: () => void;
  onRetrySyncQueue: () => void;
  onClearSyncQueue: () => void;
  onClose: () => void;
  onShowToast: (msg: string) => void;
}) {
  const [pushState, setPushState] = useState<PushClientState>({
    status: 'default',
    serverConnected: false,
    devicesCount: 0,
  });
  const [pushBusy, setPushBusy] = useState(false);
  const [showComposer, setShowComposer] = useState(false);
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annUrl, setAnnUrl] = useState('');

  const categories = settings.pushCategories || DEFAULT_PUSH_CATS;

  useEffect(() => {
    getPushClientState(profile.profileId).then(setPushState);
  }, [profile.profileId]);

  const handleEnablePush = async () => {
    setPushBusy(true);
    try {
      const res = await subscribeDeviceToPush({
        profileId: profile.profileId,
        deviceLabel: `${profile.nickname || 'Телефон'}`,
        categories,
      });
      if (!res.ok) {
        onShowToast(res.error || 'Не удалось включить уведомления');
      } else {
        onUpdateSettings({ notificationsEnabled: true });
        onShowToast('Уведомления на этом устройстве включены');
      }
      setPushState(await getPushClientState(profile.profileId));
    } finally {
      setPushBusy(false);
    }
  };

  const handleDisablePush = async () => {
    setPushBusy(true);
    try {
      await unsubscribeDeviceFromPush(profile.profileId);
      setPushState(await getPushClientState(profile.profileId));
      onShowToast('Уведомления на этом устройстве отключены');
    } finally {
      setPushBusy(false);
    }
  };

  const handleTestPush = async () => {
    setPushBusy(true);
    try {
      const res = await sendTestPushToDevice(profile.profileId);
      if (res.ok) {
        onShowToast('Тестовое уведомление отправлено');
      } else {
        onShowToast(res.error || 'Не удалось отправить тестовое уведомление');
      }
    } finally {
      setPushBusy(false);
    }
  };

  const toggleCategory = async (key: keyof PushCategoryPreferences) => {
    const nextCats = { ...categories, [key]: !categories[key] };
    onUpdateSettings({ pushCategories: nextCats });
    await updatePushCategoriesOnServer({
      profileId: profile.profileId,
      deviceLabel: profile.nickname || 'Телефон',
      categories: nextCats,
    });
  };

  const handleBroadcast = (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annBody.trim()) return;
    onPublishAnnouncement(annTitle.trim(), annBody.trim(), annUrl.trim() || undefined);
    setAnnTitle('');
    setAnnBody('');
    setAnnUrl('');
    setShowComposer(false);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-end @md:items-center justify-center p-0 @md:p-4">
      <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-t-3xl @md:rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#0BFF11]" />
            <h3 className="text-base font-extrabold text-white">Уведомления и события</h3>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onRefreshCloud}
              disabled={syncingCloud}
              className="inline-flex items-center gap-1 rounded-lg border border-[#232F36] bg-[#151D22] px-2.5 py-1.5 text-[11px] font-bold text-[#0BFF11] disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingCloud ? 'animate-spin' : ''}`} />
              <span>Обновить</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-[#151D22] text-[#A7B5BC]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Stages 13B, 14, 15: Web Push Control Block */}
        <div className="rounded-xl border border-[#232F36] bg-[#151D22] p-3.5 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-extrabold text-white">Push-уведомления на телефоне</p>
              <p className="text-[11px] text-[#A7B5BC] mt-0.5">
                {pushState.status === 'subscribed'
                  ? `Подключено · устройств: ${Math.max(1, pushState.devicesCount)}`
                  : pushState.status === 'ios_install_required'
                  ? 'На iPhone сначала добавьте АВАНПОСТ на экран «Домой»'
                  : pushState.status === 'denied'
                  ? 'Доступ запрещён в настройках браузера'
                  : pushState.status === 'unsupported'
                  ? 'Не поддерживается в этом браузере'
                  : 'Отключены — включите, чтобы не пропустить задачи и дедлайны'}
              </p>
            </div>
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 mt-1 ${
                pushState.status === 'subscribed'
                  ? 'bg-[#0BFF11]'
                  : pushState.status === 'denied'
                  ? 'bg-[#FF009D]'
                  : 'bg-[#A7B5BC]'
              }`}
            />
          </div>

          {pushState.status === 'denied' && (
            <div className="rounded-lg border border-[#FF009D]/60 bg-[#0E1417] p-2.5 space-y-2">
              <div className="flex items-start gap-2 text-xs text-[#A7B5BC]">
                <BellOff className="w-4 h-4 text-[#FF009D] shrink-0 mt-0.5" />
                <span>Нажмите значок замка/настроек рядом с адресом сайта → Уведомления → Разрешить.</span>
              </div>
              {onOpenRecoverPushLesson && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenRecoverPushLesson();
                  }}
                  className="text-[11px] font-bold text-[#0BFF11]"
                >
                  Показать инструкцию восстановления →
                </button>
              )}
            </div>
          )}

          {pushState.status !== 'unsupported' &&
            pushState.status !== 'ios_install_required' &&
            pushState.status !== 'denied' && (
              <div className="flex flex-wrap gap-2">
                {pushState.status !== 'subscribed' ? (
                  <button
                    type="button"
                    disabled={pushBusy}
                    onClick={handleEnablePush}
                    className="flex-1 min-h-[42px] rounded-xl bg-[#0BFF11] px-3 py-2 text-xs font-extrabold text-[#070B0D] disabled:opacity-50"
                  >
                    {pushBusy ? 'Подключение...' : 'Включить уведомления'}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={pushBusy}
                      onClick={handleTestPush}
                      className="flex-1 min-h-[40px] rounded-xl bg-[#0BFF11] px-3 py-2 text-xs font-extrabold text-[#070B0D] disabled:opacity-50"
                    >
                      Проверить доставку
                    </button>
                    <button
                      type="button"
                      disabled={pushBusy}
                      onClick={handleDisablePush}
                      className="min-h-[40px] rounded-xl border border-[#232F36] bg-[#0E1417] px-3 py-2 text-xs font-bold text-[#A7B5BC]"
                    >
                      Отключить
                    </button>
                  </>
                )}
              </div>
            )}

          {/* 7 Categories (Stage 15) */}
          <div className="border-t border-[#232F36] pt-2.5 space-y-2">
            <p className="text-[11px] font-bold text-[#A7B5BC]">О чём присылать уведомления:</p>
            <div className="space-y-1.5">
              {PUSH_CATEGORY_ITEMS.map((item) => (
                <label
                  key={item.key}
                  className="flex items-center justify-between gap-2 rounded-lg bg-[#0E1417] px-2.5 py-2 cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white truncate">{item.label}</p>
                    <p className="text-[11px] text-[#A7B5BC] truncate">{item.hint}</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(categories[item.key])}
                    onChange={() => toggleCategory(item.key)}
                    className="w-4 h-4 accent-[#0BFF11] shrink-0"
                  />
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* Admin-only Announcement Broadcaster */}
        {profile.role === 'ADMIN' && (
          <div className="rounded-xl border border-[#01A824]/60 bg-[#151D22] p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Megaphone className="w-4 h-4 text-[#0BFF11]" />
                <span className="text-xs font-extrabold text-white">Рассылка от Админа</span>
              </div>
              <button
                type="button"
                onClick={() => setShowComposer((v) => !v)}
                className="text-[11px] font-bold text-[#0BFF11]"
              >
                {showComposer ? 'Свернуть' : '+ Объявление всем'}
              </button>
            </div>

            {showComposer && (
              <form onSubmit={handleBroadcast} className="space-y-2 pt-1">
                <input
                  type="text"
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.target.value)}
                  placeholder="Заголовок объявления *"
                  className="w-full rounded-lg border border-[#232F36] bg-[#0E1417] px-2.5 py-2 text-xs text-white outline-none focus:border-[#0BFF11]"
                />
                <textarea
                  rows={2}
                  value={annBody}
                  onChange={(e) => setAnnBody(e.target.value)}
                  placeholder="Текст уведомления для всего отряда..."
                  className="w-full rounded-lg border border-[#232F36] bg-[#0E1417] p-2.5 text-xs text-white outline-none focus:border-[#0BFF11]"
                />
                <input
                  type="url"
                  value={annUrl}
                  onChange={(e) => setAnnUrl(e.target.value)}
                  placeholder="Ссылка на файл/пост (необязательно)"
                  className="w-full rounded-lg border border-[#232F36] bg-[#0E1417] px-2.5 py-2 text-xs text-white outline-none"
                />
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0BFF11] py-2 text-xs font-extrabold text-[#070B0D]"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Разослать всем бойцам</span>
                </button>
              </form>
            )}
          </div>
        )}

        {syncQueue.length > 0 && (
          <div className="rounded-xl border border-[#232F36] bg-[#151D22] p-3 space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-white">Очередь отправки ({syncQueue.length})</p>
              <div className="flex gap-2">
                <button type="button" onClick={onRetrySyncQueue} className="text-[11px] font-bold text-[#0BFF11]">
                  Отправить сейчас
                </button>
                <button type="button" onClick={onClearSyncQueue} className="text-[11px] font-bold text-[#FF009D]">
                  Очистить
                </button>
              </div>
            </div>
            {syncQueue.map((item) => (
              <div key={item.id} className="text-[11px] text-[#A7B5BC] flex justify-between">
                <span className="truncate">{item.label}</span>
                <span className="text-[#0BFF11] shrink-0">{item.status}</span>
              </div>
            ))}
          </div>
        )}

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#A7B5BC]">События ({announcements.length})</span>
            {announcements.some((a) => !a.readByMe) && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#0BFF11]"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Прочитать все</span>
              </button>
            )}
          </div>

          {announcements.length === 0 ? (
            <p className="text-xs text-[#A7B5BC] text-center py-4">Новых оповещений пока нет.</p>
          ) : (
            announcements.map((a) => (
              <div
                key={a.id}
                className={`rounded-xl border p-3 space-y-1 ${
                  a.readByMe ? 'border-[#232F36] bg-[#151D22]/60' : 'border-[#01A824] bg-[#151D22]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase text-[#0BFF11]">
                    {a.kind === 'DEADLINE' ? 'Дедлайн' : a.kind === 'PRESS' ? 'Пресс-центр' : 'Система'}
                  </span>
                  <span className="text-[11px] text-[#A7B5BC]">
                    {new Date(a.createdAtMs).toLocaleDateString('ru-RU')}
                  </span>
                </div>
                <p className="text-xs font-extrabold text-white">{a.title}</p>
                <p className="text-xs text-[#A7B5BC] leading-relaxed">{a.body}</p>
                <div className="flex flex-wrap gap-3 pt-1">
                  {a.taskId && onOpenTask && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenTask(a.taskId!);
                      }}
                      className="text-[11px] font-bold text-[#0BFF11]"
                    >
                      Открыть задачу →
                    </button>
                  )}
                  {a.actionUrl && (
                    <a
                      href={a.actionUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0BFF11]"
                    >
                      <span>Открыть ссылку</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export function AccessAndBridgeModal({
  profile,
  settings,
  syncingCloud,
  onRefreshCloud,
  onPushAllToCloud,
  onActivateAdminRole,
  onSaveProfile,
  onUpdateSettings,
  onResetSession,
  onClose,
  onShowToast,
}: {
  profile: UserProfile;
  settings: AppSettings;
  syncingCloud: boolean;
  onRefreshCloud: () => void;
  onPushAllToCloud: () => void;
  onActivateAdminRole: (passphrase: string) => Promise<boolean>;
  onSaveProfile: (next: UserProfile) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onResetSession: () => void;
  onClose: () => void;
  onShowToast: (msg: string) => void;
}) {
  const isPrivileged = profile.role === 'ADMIN' || profile.role === 'TRUSTED';
  const [gasUrl, setGasUrl] = useState(profile.gasUrl);
  const [repoSlug, setRepoSlug] = useState(profile.repoSlug);
  const [showScript, setShowScript] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [adminPhrase, setAdminPhrase] = useState('');
  const [adminError, setAdminError] = useState('');
  const [activatingAdmin, setActivatingAdmin] = useState(false);

  const handleActivateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminError('');
    if (!adminPhrase.trim()) {
      setAdminError('Введите мастер-пароль');
      return;
    }
    setActivatingAdmin(true);
    try {
      const ok = await onActivateAdminRole(adminPhrase);
      if (ok) {
        setAdminPhrase('');
      } else {
        setAdminError('Неверный мастер-пароль Админа');
      }
    } finally {
      setActivatingAdmin(false);
    }
  };

  const handleSaveCloudConfig = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveProfile({
      ...profile,
      gasUrl: gasUrl.trim(),
      repoSlug: repoSlug.trim() || profile.repoSlug,
      updatedAt: Date.now(),
    });
    onShowToast('Настройки облака сохранены');
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-end @md:items-center justify-center p-0 @md:p-4">
      <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-t-3xl @md:rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-extrabold text-white">Доступ и связь</h3>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onRefreshCloud}
              disabled={syncingCloud}
              className="inline-flex items-center gap-1 rounded-lg border border-[#232F36] bg-[#151D22] px-2.5 py-1.5 text-[11px] font-bold text-[#0BFF11] disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingCloud ? 'animate-spin' : ''}`} />
              <span>Обновить</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-[#151D22] text-[#A7B5BC]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <PWAInstallCard onShowToast={onShowToast} />

        {/* Cloud Connection */}
        <form
          onSubmit={handleSaveCloudConfig}
          className="rounded-xl border border-[#232F36] bg-[#151D22] p-3.5 space-y-2.5"
        >
          <div className="flex items-center gap-2">
            <Cloud className="w-4 h-4 text-[#0BFF11]" />
            <h4 className="text-xs font-extrabold text-white">Синхронизация Штаба и отложка ВК</h4>
          </div>

          {isPrivileged ? (
            <>
              <div>
                <label className="block text-[11px] font-bold text-[#A7B5BC] mb-1">
                  URL Google Apps Script
                </label>
                <input
                  type="url"
                  value={gasUrl}
                  onChange={(e) => setGasUrl(e.target.value)}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  className="w-full rounded-lg border border-[#232F36] bg-[#0E1417] px-2.5 py-2 text-xs text-white outline-none focus:border-[#0BFF11]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#A7B5BC] mb-1">
                  Репозиторий данных (GitHub)
                </label>
                <input
                  type="text"
                  value={repoSlug}
                  onChange={(e) => setRepoSlug(e.target.value)}
                  className="w-full rounded-lg border border-[#232F36] bg-[#0E1417] px-2.5 py-2 text-xs text-white outline-none"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="flex-1 rounded-lg bg-[#0BFF11] py-2 text-xs font-extrabold text-[#070B0D]"
                >
                  Сохранить URL
                </button>
                <button
                  type="button"
                  onClick={() => setShowScript((v) => !v)}
                  className="rounded-lg border border-[#232F36] bg-[#0E1417] px-3 py-2 text-xs font-bold text-white"
                >
                  {showScript ? 'Скрыть код' : 'Код GAS'}
                </button>
              </div>
              {profile.role === 'ADMIN' && profile.gasUrl && (
                <button
                  type="button"
                  onClick={onPushAllToCloud}
                  disabled={syncingCloud}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#01A824] bg-[#0E1417] py-2 text-xs font-bold text-[#0BFF11] disabled:opacity-50"
                >
                  <UploadCloud className="w-3.5 h-3.5" />
                  <span>Выгрузить состав, песни и гайды в облако</span>
                </button>
              )}
              {showScript && (
                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(GOOGLE_APPS_SCRIPT_FULL_TEMPLATE);
                      onShowToast('Скрипт GAS (с атомарным взятием и проверкой задач) скопирован');
                    }}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0E1417] border border-[#232F36] py-2 text-xs font-bold text-[#0BFF11]"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Скопировать весь Google Apps Script</span>
                  </button>
                  <p className="text-[11px] text-[#A7B5BC] leading-snug">
                    После вставки кода в script.google.com нажмите «Развернуть» → «Управление развертываниями» → «Новая версия».
                  </p>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-2">
              <p className="text-xs text-[#A7B5BC]">
                {profile.gasUrl
                  ? 'Подключено к серверу пресс-центра автоматически.'
                  : 'Подключение подтянется автоматически после настройки Админом или по QR.'}
              </p>
              <button
                type="button"
                onClick={onRefreshCloud}
                disabled={syncingCloud}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#232F36] bg-[#0E1417] py-2 text-xs font-bold text-[#0BFF11]"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingCloud ? 'animate-spin' : ''}`} />
                <span>Загрузить актуальные данные с сервера</span>
              </button>
            </div>
          )}
        </form>

        {/* Admin Elevation */}
        {profile.role !== 'ADMIN' && (
          <form
            onSubmit={handleActivateAdmin}
            className="rounded-xl border border-[#01A824]/60 bg-[#151D22] p-3.5 space-y-2.5"
          >
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#0BFF11]" />
              <h4 className="text-xs font-extrabold text-white">Активировать права Админа</h4>
            </div>
            <div className="flex gap-2">
              <input
                type="password"
                value={adminPhrase}
                onChange={(e) => {
                  setAdminPhrase(e.target.value);
                  if (adminError) setAdminError('');
                }}
                placeholder="Мастер-пароль..."
                className="flex-1 rounded-lg border border-[#232F36] bg-[#0E1417] px-2.5 py-2 text-xs text-white outline-none focus:border-[#0BFF11]"
              />
              <button
                type="submit"
                disabled={activatingAdmin}
                className="rounded-lg bg-[#0BFF11] px-3 py-2 text-xs font-extrabold text-[#070B0D] disabled:opacity-50"
              >
                {activatingAdmin ? '...' : 'Открыть'}
              </button>
            </div>
            {adminError && <p className="text-[11px] font-semibold text-[#FF009D]">{adminError}</p>}
          </form>
        )}

        {/* Version info + Build bump */}
        <div className="rounded-xl border border-[#232F36] bg-[#151D22] p-3 flex items-center justify-between">
          <div>
            <p className="text-xs font-bold text-white">Версия приложения</p>
            <p className="text-[11px] font-mono text-[#A7B5BC]">
              v{settings.appVersionName} · build {settings.appBuildCode}
            </p>
          </div>
          {profile.role === 'ADMIN' && (
            <button
              type="button"
              onClick={() => {
                onUpdateSettings({ appBuildCode: settings.appBuildCode + 1 });
                onShowToast(`Сборка обновлена: build ${settings.appBuildCode + 1}`);
              }}
              className="rounded-lg border border-[#232F36] bg-[#0E1417] px-2.5 py-1.5 text-[11px] font-bold text-[#0BFF11]"
            >
              +1 Build
            </button>
          )}
        </div>

        {/* Danger Zone */}
        <div className="rounded-xl border border-[#FF009D]/60 bg-[#151D22] p-3.5 space-y-2.5">
          <div className="flex items-center gap-2 text-[#FF009D]">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <h4 className="text-xs font-extrabold uppercase tracking-wider">Опасная зона</h4>
          </div>

          {!confirmLogout ? (
            <button
              type="button"
              onClick={() => setConfirmLogout(true)}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[#FF009D]/60 bg-[#0E1417] py-2.5 text-xs font-bold text-[#FF009D]"
            >
              <LogOut className="w-4 h-4" />
              <span>Выйти из профиля на этом устройстве</span>
            </button>
          ) : (
            <div className="space-y-2">
              <p className="text-xs text-[#A7B5BC]">
                Сбросить привязку аккаунта на этом устройстве?
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmLogout(false)}
                  className="flex-1 rounded-lg border border-[#232F36] bg-[#0E1417] py-2 text-xs font-bold text-white"
                >
                  Отмена
                </button>
                <button
                  type="button"
                  onClick={onResetSession}
                  className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-[#FF009D] py-2 text-xs font-extrabold text-white"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>Сбросить</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
