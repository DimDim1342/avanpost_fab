import React, { useEffect, useState } from 'react';
import { Lock, QrCode, RefreshCw, Shield, Sparkles } from 'lucide-react';
import { AVATAR_EMOJIS } from '../data/avanpostData';
import { ROSTER_URL, normalizeUsersList, postGasAction } from '../lib/cloudSync';
import { decryptPhoneFromCloud, hashPin } from '../lib/crypto';
import { UserProfile } from '../types';
import { DecodedQrPayload, QrScannerModal } from './QrModal';

export function AuthGateScreen({
  profile,
  onUnlock,
}: {
  profile: UserProfile;
  onUnlock: (updatedProfile: UserProfile) => void;
}) {
  const [login, setLogin] = useState(true);
  const [activation, setActivation] = useState('');
  const [takenEmojis, setTakenEmojis] = useState(new Set<string>());
  const [loadingRoster, setLoadingRoster] = useState(false);

  const [nickname, setNickname] = useState(profile.nickname || '');
  const [passphrase, setPassphrase] = useState('');
  const [pin, setPin] = useState('');
  const [vkUrl, setVkUrl] = useState(profile.vkUrl || '');
  const [avatarEmoji, setAvatarEmoji] = useState(profile.avatarEmoji || '');
  const [emojiHint, setEmojiHint] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [showScanner, setShowScanner] = useState(false);
  const [pendingInvite, setPendingInvite] = useState<Extract<DecodedQrPayload, { type: 'AVANPOST_INVITE_V1' }> | null>(null);
  const [pendingTransfer, setPendingTransfer] = useState<Extract<DecodedQrPayload, { type: 'AVANPOST_PROFILE_V1' }> | null>(null);
  const [transferPin, setTransferPin] = useState('');

  const refreshCloudRoster = async () => {
    setLoadingRoster(true);
    try {
      const result = await postGasAction(profile, { action: 'avatars' });
      if (Array.isArray(result.avatars)) setTakenEmojis(new Set(result.avatars));
    } finally {
      setLoadingRoster(false);
    }
  };

  useEffect(() => {
    if (!login) void refreshCloudRoster();
  }, [login]);

  useEffect(() => {
    if (takenEmojis.has(avatarEmoji)) {
      setAvatarEmoji(AVATAR_EMOJIS.find(em => !takenEmojis.has(em)) || '');
    }
  }, [avatarEmoji, takenEmojis]);

  const authenticate = async (digits: string, request: Record<string, unknown>) => {
    if (busy) return;
    if (!/^[0-9]{4}$/.test(digits)) {
      setError('Введите четыре цифры PIN');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const pinHash = await hashPin(digits);
      const response = await postGasAction(profile, { ...request, pinHash });
      const member = normalizeUsersList([response.user])?.[0];
      if (!response.ok || !response.session || !member || member.isBlocked) {
        throw Error(response.error || 'Сервер не подтвердил вход. Проверьте версию скрипта Штаба.');
      }
      const deviceId = profile.deviceId;
      await onUnlock({
        ...profile, ...member, deviceId, pinHash: '', session: response.session,
        linkedDeviceIds: Array.from(new Set([...member.linkedDeviceIds, deviceId])),
        gasUrl: ROSTER_URL, unlocked: true, updatedAt: Date.now(),
        phone: member.phoneEncrypted ? decryptPhoneFromCloud(member.phoneEncrypted) : '',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось войти');
    } finally {
      setBusy(false);
    }
  };

  const loginByPin = (e: React.FormEvent) => {
    e.preventDefault();
    return authenticate(pin, { action: 'pin_login', login: nickname.trim(), activation: activation.trim() });
  };

  const handlePassphraseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (nickname.trim().length < 2 || !avatarEmoji || takenEmojis.has(avatarEmoji)) {
      setError('Укажите позывной и свободный эмодзи');
      return;
    }
    return authenticate(pin, {
      action: 'register', phrase: passphrase.trim(), invite: pendingInvite?.activation,
      user: {
        profileId: profile.profileId, deviceId: profile.deviceId,
        nickname: nickname.trim(), avatarEmoji, vkUrl: vkUrl.trim(),
      },
    });
  };

  const handleQrDecoded = (payload: DecodedQrPayload) => {
    setShowScanner(false);
    setError('');
    if (payload.type === 'AVANPOST_INVITE_V1') {
      setLogin(false);
      setPendingInvite(payload);
      return;
    }
    if (!payload.profileId || typeof payload.profileId !== 'string' || typeof payload.nickname !== 'string') {
      setError('QR-код профиля повреждён');
      return;
    }
    setPendingTransfer(payload);
    setTransferPin('');
  };

  const confirmProfileTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingTransfer) return;
    return authenticate(transferPin, {
      action: 'pin_login', profileId: pendingTransfer.profileId, activation: pendingTransfer.activation,
    });
  };

  return (
    <div className="min-h-dvh bg-[#070B0D] text-white flex flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-md space-y-5">
        <div className="flex flex-col items-center text-center space-y-2.5">
          <div className="w-16 h-16 rounded-2xl border border-[#232F36] bg-[#0E1417] p-2 flex items-center justify-center">
            <img src="/assets/img_avanpost_logo.png" alt="Аванпост" className="w-full h-full object-contain" />
          </div>
          <div>
            <h1 className="font-['Dela_Gothic_One'] text-2xl tracking-wide text-white">АВАНПОСТ</h1>
            <p className="text-xs font-semibold text-[#0BFF11] tracking-wider uppercase">
              Пресс-центр ССО «Авангард» ПГУАС
            </p>
          </div>
        </div>

        {!pendingTransfer && (
          <button type="button" className="w-full text-sm text-[#0BFF11]" disabled={busy}
            onClick={() => { setLogin(!login); setNickname(''); setPendingInvite(null); setError(''); setPin(''); setActivation(''); }}>
            {login ? 'Создать новый профиль' : 'Уже есть профиль? Войти по PIN'}
          </button>
        )}
        {login && !pendingTransfer ? (
          <form onSubmit={loginByPin} className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 space-y-4">
            <h2 className="font-bold">Вход по PIN профиля</h2>
            <input required autoComplete="username" value={nickname} onChange={e => setNickname(e.target.value)}
              placeholder="Позывной или ID профиля" className="w-full rounded-xl bg-[#151D22] p-3" />
            <input required type="password" autoComplete="current-password" inputMode="numeric" maxLength={4}
              value={pin} onChange={e => setPin(e.target.value.replace(/[^0-9]/g, ''))}
              placeholder="PIN от QR-кода" className="w-full rounded-xl bg-[#151D22] p-3" />
            {login && (
              <details>
                <summary>Первая привязка PIN или сброс</summary>
                <input type="password" value={activation} onChange={e => setActivation(e.target.value)}
                  placeholder="Одноразовый код от Штаба" className="w-full rounded-xl bg-[#151D22] p-3" />
              </details>
            )}
            {error && <p role="alert" className="text-sm text-[#FF009D]">{error}</p>}
            <button disabled={busy || loadingRoster} className="w-full rounded-xl bg-[#0BFF11] p-3 font-bold text-black">Войти</button>
            <button type="button" disabled={busy} className="w-full text-[#0BFF11]" onClick={() => setShowScanner(true)}>Войти по QR-коду</button>
          </form>
        ) : pendingTransfer ? (
          <form
            onSubmit={confirmProfileTransfer}
            className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 space-y-4"
          >
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-[#151D22] border border-[#232F36] flex items-center justify-center text-2xl">
                {pendingTransfer.avatarEmoji || '⚡'}
              </div>
              <div>
                <p className="text-xs text-[#A7B5BC]">
                  {pendingTransfer.adminIssued
                    ? `Передача аккаунта от Админа${pendingTransfer.issuedBy ? ` (${pendingTransfer.issuedBy})` : ''}`
                    : 'Перенос профиля с другого устройства'}
                </p>
                <p className="text-base font-extrabold text-white">
                  {pendingTransfer.nickname}{' '}
                  <span className="text-xs font-bold text-[#0BFF11]">
                    ({pendingTransfer.role === 'ADMIN' ? 'Админ' : pendingTransfer.role === 'TRUSTED' ? 'Доверенный' : 'Боец'})
                  </span>
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#A7B5BC] mb-1.5">
                {pendingTransfer.activation
                  ? 'Задайте PIN профиля. Он будет действовать на всех устройствах.'
                  : 'Введите ваш 4-значный PIN-код для подтверждения'}
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={transferPin}
                onChange={(e) => setTransferPin(e.target.value.replace(/\D/g, ''))}
                placeholder="••••"
                className="w-full rounded-xl border border-[#232F36] bg-[#151D22] px-4 py-3 text-center font-mono text-xl tracking-[0.6em] text-white outline-none focus:border-[#0BFF11]"
              />
            </div>

            {error && <p className="text-xs font-semibold text-[#FF009D]">{error}</p>}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setPendingTransfer(null);
                  setError('');
                }}
                className="flex-1 rounded-xl border border-[#232F36] bg-[#151D22] py-3 text-sm font-bold text-[#A7B5BC]"
              >
                Отмена
              </button>
              <button
                type="submit"
                className="flex-1 rounded-xl bg-[#0BFF11] py-3 text-sm font-extrabold text-[#070B0D]"
              >
                {pendingTransfer.activation ? 'Активировать' : 'Перенести'}
              </button>
            </div>
          </form>
        ) : (
          <form
            onSubmit={handlePassphraseSubmit}
            className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#0BFF11]" />
                <h2 className="text-sm font-extrabold text-white">Регистрация бойца</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowScanner(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#232F36] bg-[#151D22] px-2.5 py-1.5 text-xs font-bold text-[#0BFF11] hover:border-[#01A824]"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>По QR-коду</span>
              </button>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-[#A7B5BC]">
                  Свободный эмодзи-аватар ({AVATAR_EMOJIS.length - takenEmojis.size} своб.) *
                </label>
                <button
                  type="button"
                  onClick={refreshCloudRoster}
                  disabled={loadingRoster}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0BFF11]"
                >
                  <RefreshCw className={`w-3 h-3 ${loadingRoster ? 'animate-spin' : ''}`} />
                  <span>Обновить</span>
                </button>
              </div>

              <div className="grid grid-cols-8 gap-1.5 max-h-36 overflow-y-auto pr-0.5">
                {AVATAR_EMOJIS.map((em) => {
                  const owner = takenEmojis.has(em);
                  const isTaken = Boolean(owner);
                  const isSelected = avatarEmoji === em && !isTaken;
                  return (
                    <button
                      key={em}
                      type="button"
                      onClick={() => {
                        if (isTaken) {
                          setEmojiHint(`Эмодзи ${em} уже занят`);
                          return;
                        }
                        setEmojiHint('');
                        setAvatarEmoji(em);
                      }}
                      title={isTaken ? `Занято` : 'Свободно'}
                      className={`relative h-9 rounded-xl border text-lg flex items-center justify-center transition ${
                        isTaken
                          ? 'border-[#232F36] bg-[#070B0D] opacity-35 cursor-not-allowed'
                          : isSelected
                          ? 'border-[#0BFF11] bg-[#151D22]'
                          : 'border-[#232F36] bg-[#070B0D] hover:border-[#01A824]'
                      }`}
                    >
                      <span>{em}</span>
                      {isTaken && (
                        <Lock className="w-2.5 h-2.5 text-[#FF009D] absolute bottom-0.5 right-0.5" />
                      )}
                    </button>
                  );
                })}
              </div>
              {emojiHint && <p className="text-[11px] font-semibold text-[#FF009D]">{emojiHint}</p>}

              <input
                type="text"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="Позывной или имя и фамилия *"
                className={`w-full rounded-xl border bg-[#151D22] px-3.5 py-2.5 text-sm text-white outline-none ${
                  'border-[#232F36] focus:border-[#0BFF11]'
                }`}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#A7B5BC] mb-1">Ссылка ВК (необяз.)</label>
                <input
                  type="url"
                  value={vkUrl}
                  onChange={(e) => setVkUrl(e.target.value)}
                  placeholder="https://vk.ru/..."
                  className="w-full rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2.5 text-sm text-white outline-none focus:border-[#0BFF11]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#A7B5BC] mb-1">PIN-код (4 цифры) *</label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                  placeholder="0000"
                  className="w-full rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2.5 font-mono text-sm tracking-widest text-white outline-none focus:border-[#0BFF11]"
                />
              </div>
            </div>

            <p className="text-[11px] text-[#A7B5BC] leading-relaxed">
              Сохраните PIN для повторного входа и переноса по QR.
            </p>

            <div>
              <label className="block text-xs font-bold text-[#A7B5BC] mb-1">{pendingInvite?.activation ? 'Приглашение принято' : 'Кодовая фраза отряда *'}</label>
              <input
                type="password"
                hidden={!!pendingInvite?.activation}
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder="Введите секретную фразу..."
                className="w-full rounded-xl border border-[#232F36] bg-[#151D22] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#0BFF11]"
              />
            </div>

            {error && <p className="text-xs font-semibold text-[#FF009D]">{error}</p>}

            <button
              type="submit"
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#0BFF11] py-3 text-sm font-extrabold text-[#070B0D] active:scale-[0.98] transition disabled:opacity-60"
            >
              <Sparkles className="w-4 h-4" />
              <span>{busy ? 'Входим...' : 'Войти в пресс-центр'}</span>
            </button>
          </form>
        )}
      </div>

      {showScanner && (
        <QrScannerModal
          title="Сканировать QR отряда или профиля"
          onDecoded={handleQrDecoded}
          onClose={() => setShowScanner(false)}
        />
      )}
    </div>
  );
}
