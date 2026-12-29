import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  HelpCircle,
  KeyRound,
  Lock,
  QrCode,
  RefreshCw,
  Shield,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { AVATAR_EMOJIS, verifyAccessPhrase } from '../data/avanpostData';
import { fetchAllCloudData } from '../lib/cloudSync';
import { decryptPhoneFromCloud, hashPin } from '../lib/crypto';
import { loadRememberedProfileSnapshot } from '../lib/storage';
import { LastProfileHint, RosterMember, UserProfile } from '../types';
import { DecodedQrPayload, QrScannerModal } from './QrModal';

type AuthViewMode =
  | 'WELCOME'
  | 'FAMILIAR_PIN'
  | 'LOGIN_BY_NICK'
  | 'RECOVERY'
  | 'REGISTER'
  | 'TRANSFER_CONFIRM';

export function AuthGateScreen({
  profile,
  lastHint,
  roster,
  sessionExpired,
  onUnlock,
  onDismissHint,
}: {
  profile: UserProfile;
  lastHint: LastProfileHint | null;
  roster: RosterMember[];
  sessionExpired?: boolean;
  onUnlock: (updatedProfile: UserProfile) => void;
  onDismissHint?: () => void;
}) {
  const [viewMode, setViewMode] = useState<AuthViewMode>(() =>
    lastHint && (sessionExpired || lastHint.nickname) ? 'FAMILIAR_PIN' : 'WELCOME'
  );
  const [liveRoster, setLiveRoster] = useState<RosterMember[]>(roster);
  const [loadingRoster, setLoadingRoster] = useState(false);
  const [cloudError, setCloudError] = useState(false);

  // Familiar / Login by nick state (never persisted or logged)
  const [quickPin, setQuickPin] = useState('');
  const [loginQuery, setLoginQuery] = useState('');
  const [loginPin, setLoginPin] = useState('');
  const [pinAttempts, setPinAttempts] = useState(0);
  const [duplicateMatches, setDuplicateMatches] = useState<RosterMember[]>([]);

  // Registration state
  const [nickname, setNickname] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [pin, setPin] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [avatarEmoji, setAvatarEmoji] = useState(AVATAR_EMOJIS[0]);
  const [emojiHint, setEmojiHint] = useState('');

  // Recovery / QR transfer state
  const [manualCode, setManualCode] = useState('');
  const [showManualCode, setShowManualCode] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const [pendingInvite, setPendingInvite] = useState<Extract<
    DecodedQrPayload,
    { type: 'AVANPOST_INVITE_V1' }
  > | null>(null);
  const [pendingTransfer, setPendingTransfer] = useState<Extract<
    DecodedQrPayload,
    { type: 'AVANPOST_PROFILE_V1' }
  > | null>(null);
  const [transferPin, setTransferPin] = useState('');
  const [transferPinConfirm, setTransferPinConfirm] = useState('');

  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Reset sensitive PIN inputs whenever switching auth flows (Stage 02)
  const switchMode = (next: AuthViewMode) => {
    setQuickPin('');
    setLoginPin('');
    setPin('');
    setPinConfirm('');
    setTransferPin('');
    setTransferPinConfirm('');
    setManualCode('');
    setError('');
    setDuplicateMatches([]);
    setViewMode(next);
  };

  useEffect(() => {
    if (lastHint && sessionExpired && viewMode === 'WELCOME') {
      setViewMode('FAMILIAR_PIN');
    }
  }, [lastHint, sessionExpired, viewMode]);

  const refreshCloudRoster = async () => {
    setLoadingRoster(true);
    setCloudError(false);
    try {
      const res = await fetchAllCloudData(profile);
      if (res.users) {
        setLiveRoster(res.users);
      } else if (!res.ok) {
        setCloudError(true);
      }
    } catch {
      setCloudError(true);
    } finally {
      setLoadingRoster(false);
    }
  };

  useEffect(() => {
    refreshCloudRoster();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const takenNicknames = useMemo(() => {
    const map = new Map<string, RosterMember>();
    for (const m of liveRoster) {
      if (m.profileId === profile.profileId) continue;
      const key = m.nickname.trim().toLowerCase();
      if (key) map.set(key, m);
    }
    return map;
  }, [liveRoster, profile.profileId]);

  const nicknameOwner = useMemo(() => {
    const key = nickname.trim().toLowerCase();
    return key ? takenNicknames.get(key) || null : null;
  }, [nickname, takenNicknames]);

  const takenEmojis = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of liveRoster) {
      if (!m.avatarEmoji) continue;
      if (m.profileId === profile.profileId) continue;
      if (nickname.trim() && m.nickname.toLowerCase() === nickname.trim().toLowerCase()) continue;
      map.set(m.avatarEmoji, m.nickname);
    }
    return map;
  }, [liveRoster, nickname, profile.profileId]);

  useEffect(() => {
    if (!avatarEmoji || takenEmojis.has(avatarEmoji)) {
      const firstFree = AVATAR_EMOJIS.find((em) => !takenEmojis.has(em)) || AVATAR_EMOJIS[0];
      setAvatarEmoji(firstFree);
    }
  }, [avatarEmoji, takenEmojis]);

  const sanitizePinInput = (raw: string) => raw.replace(/\D/g, '').slice(0, 4);

  // Stage 02: Familiar device quick PIN unlock
  const handleFamiliarPinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (pinAttempts >= 5) {
      setError('Слишком много неверных попыток. Воспользуйтесь «Забыл PIN» для восстановления через QR.');
      return;
    }
    if (!/^\d{4}$/.test(quickPin)) {
      setError('Введи 4 цифры PIN-кода');
      return;
    }
    setBusy(true);
    try {
      const targetProfileId = lastHint?.profileId || profile.profileId;
      const snapshot = await loadRememberedProfileSnapshot(targetProfileId);
      const expectedHash = snapshot?.pinHash || profile.pinHash;

      if (!expectedHash) {
        setError('Локальный PIN не найден. Войди через восстановление у Штаба.');
        return;
      }
      const candidate = await hashPin(quickPin);
      if (candidate !== expectedHash) {
        setPinAttempts((c) => c + 1);
        setQuickPin('');
        setError('Проверь PIN-код и попробуй ещё раз');
        return;
      }
      const restored = snapshot || profile;
      onUnlock({
        ...restored,
        unlocked: true,
        updatedAt: Date.now(),
      });
    } finally {
      setBusy(false);
    }
  };

  // Stage 02: Login after site data clear (nickname/ID + PIN)
  const handleLoginByNickSubmit = async (e: React.FormEvent, chosenMember?: RosterMember) => {
    e.preventDefault();
    setError('');
    if (pinAttempts >= 5) {
      setError('Превышено число попыток. Запроси одноразовый QR у Штаба.');
      return;
    }
    const q = loginQuery.trim();
    if (!q && !chosenMember) {
      setError('Введи позывной или ID профиля');
      return;
    }
    if (!/^\d{4}$/.test(loginPin)) {
      setError('Введи 4 цифры PIN-кода');
      return;
    }

    setBusy(true);
    try {
      // Check local remembered snapshot first (works offline too)
      const qLower = q.toLowerCase();
      const localMatches: UserProfile[] = [];
      if (profile.nickname && (profile.nickname.toLowerCase() === qLower || profile.profileId === q)) {
        localMatches.push(profile);
      }
      if (lastHint && (lastHint.nickname.toLowerCase() === qLower || lastHint.profileId === q)) {
        const snap = await loadRememberedProfileSnapshot(lastHint.profileId);
        if (snap && !localMatches.some((m) => m.profileId === snap.profileId)) {
          localMatches.push(snap);
        }
      }

      const candidateHash = await hashPin(loginPin);
      for (const localProf of localMatches) {
        if (localProf.pinHash && localProf.pinHash === candidateHash) {
          onUnlock({
            ...localProf,
            unlocked: true,
            updatedAt: Date.now(),
          });
          return;
        }
      }

      // Check cloud roster for matches
      const matches = chosenMember
        ? [chosenMember]
        : liveRoster.filter(
            (m) => m.profileId === q || m.nickname.trim().toLowerCase() === qLower
          );

      if (matches.length > 1) {
        setDuplicateMatches(matches);
        setError('Найдено несколько профилей с таким позывным. Выбери свой по ID или эмодзи.');
        return;
      }

      if (matches.length === 1) {
        const member = matches[0];
        const snap = await loadRememberedProfileSnapshot(member.profileId);
        if (snap && snap.pinHash) {
          if (snap.pinHash === candidateHash) {
            onUnlock({ ...snap, unlocked: true, updatedAt: Date.now() });
            return;
          }
          setPinAttempts((c) => c + 1);
          setError('Проверь позывной и PIN');
          return;
        }
        setError('На этом устройстве профиль очищен. Нажми «Забыл PIN» и войди по одноразовому QR от Штаба.');
        return;
      }

      if (cloudError) {
        setError('Нет связи со Штабом. Проверь интернет и повтори.');
      } else {
        setPinAttempts((c) => c + 1);
        setError('Проверь позывной и PIN');
      }
    } finally {
      setBusy(false);
    }
  };

  // Stage 02: First profile registration
  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanNick = nickname.trim();
    if (cleanNick.length < 2) {
      setError('Укажи позывной (минимум 2 символа)');
      return;
    }
    if (nicknameOwner) {
      setError(`Позывной «${nicknameOwner.nickname}» уже занят. Выбери другой или войди по QR.`);
      return;
    }
    if (!/^\d{4}$/.test(pin)) {
      setError('PIN должен состоять из 4 цифр (можно с ведущим нулём)');
      return;
    }
    if (pin !== pinConfirm) {
      setError('Введённые PIN-коды не совпадают');
      return;
    }
    if (takenEmojis.has(avatarEmoji)) {
      setError(`Эмодзи ${avatarEmoji} уже занят (${takenEmojis.get(avatarEmoji)}). Выбери свободный.`);
      return;
    }

    let nextRole = profile.role;
    if (pendingInvite && !passphrase.trim()) {
      nextRole = pendingInvite.role === 'TRUSTED' ? 'TRUSTED' : 'MEMBER';
    } else {
      const verdict = verifyAccessPhrase(passphrase);
      if (verdict === 'INVALID' && !pendingInvite) {
        setError('Проверь кодовую фразу отряда или отсканируй приглашение QR');
        return;
      }
      if (verdict === 'UNLOCK_ADMIN') nextRole = 'ADMIN';
      else if (pendingInvite) nextRole = pendingInvite.role === 'TRUSTED' ? 'TRUSTED' : 'MEMBER';
      else nextRole = 'MEMBER';
    }

    setBusy(true);
    try {
      const pinHash = await hashPin(pin);
      onUnlock({
        ...profile,
        nickname: cleanNick,
        avatarEmoji,
        role: nextRole,
        repoSlug: pendingInvite?.repoSlug || profile.repoSlug,
        gasUrl: pendingInvite?.gasUrl || profile.gasUrl,
        pinHash,
        unlocked: true,
        updatedAt: Date.now(),
      });
    } finally {
      setBusy(false);
    }
  };

  const decodeCompactActivationCode = (rawInput: string): DecodedQrPayload | null => {
    const trimmed = rawInput.trim();
    if (!trimmed) return null;
    try {
      const maybeJson = trimmed.startsWith('AVP1:')
        ? decodeURIComponent(escape(atob(trimmed.slice(5))))
        : trimmed;
      const parsed = JSON.parse(maybeJson);
      if (
        parsed &&
        (parsed.type === 'AVANPOST_INVITE_V1' || parsed.type === 'AVANPOST_PROFILE_V1')
      ) {
        return parsed as DecodedQrPayload;
      }
    } catch {
      return null;
    }
    return null;
  };

  const handleManualCodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const decoded = decodeCompactActivationCode(manualCode);
    if (!decoded) {
      setError('Код не распознан. Запроси новый код или QR у Штаба.');
      return;
    }
    handleQrDecoded(decoded);
  };

  const handleQrDecoded = (payload: DecodedQrPayload) => {
    setShowScanner(false);
    setError('');
    if (payload.type === 'AVANPOST_INVITE_V1') {
      setPendingInvite(payload);
      setPassphrase('воин живет вечно');
      switchMode('REGISTER');
      return;
    }
    if (payload.type === 'AVANPOST_PROFILE_V1') {
      setPendingTransfer(payload);
      setTransferPin('');
      setTransferPinConfirm('');
      setViewMode('TRANSFER_CONFIRM');
    }
  };

  const confirmProfileTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingTransfer) return;
    setError('');
    if (!/^\d{4}$/.test(transferPin)) {
      setError('Введи 4 цифры PIN-кода');
      return;
    }

    const isAdminIssued = Boolean(pendingTransfer.adminIssued || !pendingTransfer.pinHash);
    if (isAdminIssued && transferPin !== transferPinConfirm) {
      setError('PIN-коды не совпадают');
      return;
    }

    const candidateHash = await hashPin(transferPin);
    if (!isAdminIssued && pendingTransfer.pinHash && candidateHash !== pendingTransfer.pinHash) {
      setError('Неверный PIN от переносимого профиля');
      return;
    }

    const mergedDevices = Array.from(new Set([...(profile.linkedDeviceIds || []), profile.deviceId]));
    onUnlock({
      ...profile,
      profileId: pendingTransfer.profileId,
      linkedDeviceIds: mergedDevices,
      nickname: pendingTransfer.nickname,
      role: pendingTransfer.role,
      avatarEmoji: pendingTransfer.avatarEmoji || '⚡',
      vkUrl: pendingTransfer.vkUrl || '',
      phone: pendingTransfer.phoneEncrypted
        ? decryptPhoneFromCloud(pendingTransfer.phoneEncrypted)
        : '',
      phoneEncrypted: pendingTransfer.phoneEncrypted || '',
      pinHash: isAdminIssued ? candidateHash : pendingTransfer.pinHash || candidateHash,
      gasUrl: pendingTransfer.gasUrl || profile.gasUrl,
      repoSlug: pendingTransfer.repoSlug || profile.repoSlug,
      unlocked: true,
      updatedAt: Date.now(),
    });
  };

  const renderPinCircles = (value: string) => (
    <div className="flex items-center justify-center gap-3 py-1" aria-hidden="true">
      {[0, 1, 2, 3].map((idx) => {
        const filled = idx < value.length;
        return (
          <span
            key={idx}
            className={`w-3.5 h-3.5 rounded-full border transition ${
              filled
                ? 'bg-[#0BFF11] border-[#0BFF11] scale-110'
                : 'bg-transparent border-[#232F36]'
            }`}
          />
        );
      })}
    </div>
  );

  return (
    <div className="min-h-dvh bg-[#070B0D] text-white flex flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-md space-y-5">
        <div className="flex flex-col items-center text-center space-y-2.5">
          <div className="w-16 h-16 rounded-2xl border border-[#232F36] bg-[#0E1417] p-2 flex items-center justify-center">
            <img
              src="/assets/img_avanpost_logo.png"
              alt="Аванпост"
              className="w-full h-full object-contain"
            />
          </div>
          <div>
            <h1 className="font-['Dela_Gothic_One'] text-2xl tracking-wide text-white">АВАНПОСТ</h1>
            <p className="text-xs font-medium text-[#A7B5BC]">
              Пресс-служба ССО «Авангард» · ПГУАС
            </p>
          </div>
        </div>

        {/* 1. ЗНАКОМОЕ УСТРОЙСТВО */}
        {viewMode === 'FAMILIAR_PIN' && lastHint && (
          <form
            onSubmit={handleFamiliarPinSubmit}
            className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 space-y-4"
          >
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl border border-[#232F36] bg-[#151D22] flex items-center justify-center text-2xl overflow-hidden shrink-0">
                {lastHint.avatarPhotoDataUrl ? (
                  <img
                    src={lastHint.avatarPhotoDataUrl}
                    alt={lastHint.nickname}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span>{lastHint.avatarEmoji || '⚡'}</span>
                )}
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-extrabold text-white truncate">
                  Снова привет, {lastHint.nickname}!
                </h2>
                <p className="text-xs text-[#A7B5BC]">
                  {sessionExpired
                    ? 'Сессия истекла — подтверди PIN профиля'
                    : 'Введи PIN профиля для входа'}
                </p>
              </div>
            </div>

            {renderPinCircles(quickPin)}

            <div>
              <label htmlFor="quick-pin-input" className="sr-only">
                PIN профиля, 4 цифры
              </label>
              <input
                id="quick-pin-input"
                type="password"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={4}
                value={quickPin}
                onChange={(e) => setQuickPin(sanitizePinInput(e.target.value))}
                placeholder="4 цифры PIN"
                className="w-full min-h-[48px] rounded-xl border border-[#232F36] bg-[#151D22] px-4 py-3 text-center font-mono text-lg tracking-[0.5em] text-white outline-none focus:border-[#0BFF11]"
                autoFocus
              />
            </div>

            {error && (
              <p className="text-xs font-semibold text-[#FF009D] flex items-start gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[48px] rounded-xl bg-[#0BFF11] py-3 text-sm font-extrabold text-[#070B0D] active:scale-[0.98] transition disabled:opacity-60"
            >
              {busy ? 'Проверяем...' : 'Войти'}
            </button>

            <div className="flex items-center justify-between pt-1 text-xs">
              <button
                type="button"
                onClick={() => switchMode('RECOVERY')}
                className="min-h-[44px] px-2 font-bold text-[#A7B5BC] hover:text-white"
              >
                Забыл PIN
              </button>
              <button
                type="button"
                onClick={() => {
                  onDismissHint?.();
                  switchMode('WELCOME');
                }}
                className="min-h-[44px] px-2 font-bold text-[#0BFF11] hover:underline"
              >
                Другой профиль
              </button>
            </div>
          </form>
        )}

        {/* 2. ПЕРВЫЙ ЗАПУСК */}
        {viewMode === 'WELCOME' && (
          <div className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 space-y-3">
            <h2 className="text-base font-extrabold text-white text-center">
              Вход в пресс-студию
            </h2>
            <p className="text-xs text-[#A7B5BC] text-center">
              Быстрый доступ к заданиям, коллажам и постам отряда
            </p>

            <button
              type="button"
              onClick={() => setShowScanner(true)}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#0BFF11] py-3 text-sm font-extrabold text-[#070B0D] active:scale-[0.98] transition"
            >
              <QrCode className="w-4 h-4" />
              <span>Сканировать QR-код</span>
            </button>

            <button
              type="button"
              onClick={() => switchMode('LOGIN_BY_NICK')}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-[#232F36] bg-[#151D22] py-2.5 text-sm font-bold text-white hover:border-[#01A824]"
            >
              <KeyRound className="w-4 h-4 text-[#0BFF11]" />
              <span>Войти по позывному</span>
            </button>

            <button
              type="button"
              onClick={() => switchMode('REGISTER')}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-[#232F36] bg-[#151D22] py-2.5 text-sm font-bold text-white hover:border-[#01A824]"
            >
              <UserPlus className="w-4 h-4 text-[#A7B5BC]" />
              <span>Я здесь впервые</span>
            </button>

            <button
              type="button"
              onClick={() => setShowHelp((v) => !v)}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 text-xs font-bold text-[#A7B5BC] hover:text-white"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>Помощь со входом</span>
            </button>

            {showHelp && (
              <div className="rounded-xl border border-[#232F36] bg-[#151D22] p-3 text-xs text-[#A7B5BC] space-y-1.5 leading-relaxed">
                <p>
                  <strong className="text-white">Уже был профиль?</strong> Отсканируй свой QR со
                  старого телефона или попроси одноразовый QR восстановления у администратора Штаба.
                </p>
                <p>
                  <strong className="text-white">Новый боец?</strong> Нажми «Я здесь впервые» и
                  введи кодовую фразу отряда или отсканируй QR-приглашение.
                </p>
              </div>
            )}
          </div>
        )}

        {/* 3. ВХОД ПОСЛЕ ОЧИСТКИ */}
        {viewMode === 'LOGIN_BY_NICK' && (
          <form
            onSubmit={(e) => handleLoginByNickSubmit(e)}
            className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 space-y-4"
          >
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => switchMode('WELCOME')}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#151D22] text-[#A7B5BC] hover:text-white"
                aria-label="Назад"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div>
                <h2 className="text-sm font-extrabold text-white">Вход по позывному</h2>
                <p className="text-xs text-[#A7B5BC]">Для профилей, уже привязанных к устройству</p>
              </div>
            </div>

            <div>
              <label htmlFor="login-nick" className="block text-xs font-bold text-[#A7B5BC] mb-1">
                Позывной или ID
              </label>
              <input
                id="login-nick"
                type="text"
                value={loginQuery}
                onChange={(e) => setLoginQuery(e.target.value)}
                placeholder="Например, Димас"
                className="w-full min-h-[44px] rounded-xl border border-[#232F36] bg-[#151D22] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#0BFF11]"
              />
            </div>

            <div>
              <label htmlFor="login-pin" className="block text-xs font-bold text-[#A7B5BC] mb-1">
                PIN профиля, 4 цифры
              </label>
              <input
                id="login-pin"
                type="password"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={4}
                value={loginPin}
                onChange={(e) => setLoginPin(sanitizePinInput(e.target.value))}
                placeholder="0000"
                className="w-full min-h-[44px] rounded-xl border border-[#232F36] bg-[#151D22] px-3.5 py-2.5 font-mono text-base tracking-[0.4em] text-white outline-none focus:border-[#0BFF11]"
              />
            </div>

            {duplicateMatches.length > 1 && (
              <div className="space-y-2 rounded-xl border border-[#232F36] bg-[#151D22] p-3">
                <p className="text-xs font-bold text-white">Выбери свой профиль:</p>
                {duplicateMatches.map((m) => (
                  <button
                    key={m.profileId}
                    type="button"
                    onClick={(e) => handleLoginByNickSubmit(e, m)}
                    className="w-full min-h-[44px] flex items-center justify-between rounded-lg border border-[#232F36] bg-[#0E1417] px-3 py-2 text-xs text-white hover:border-[#0BFF11]"
                  >
                    <span>
                      {m.avatarEmoji} {m.nickname}
                    </span>
                    <span className="font-mono text-[#A7B5BC]">{m.profileId.slice(-6)}</span>
                  </button>
                ))}
              </div>
            )}

            {error && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#FF009D]">{error}</p>
                {cloudError && (
                  <button
                    type="button"
                    onClick={refreshCloudRoster}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0BFF11]"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingRoster ? 'animate-spin' : ''}`} />
                    <span>Повторить связь со Штабом</span>
                  </button>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[48px] rounded-xl bg-[#0BFF11] py-3 text-sm font-extrabold text-[#070B0D] disabled:opacity-60"
            >
              {busy ? 'Входим...' : 'Войти'}
            </button>

            <div className="flex items-center justify-between text-xs pt-1">
              <button
                type="button"
                onClick={() => switchMode('RECOVERY')}
                className="min-h-[44px] px-2 font-bold text-[#A7B5BC] hover:text-white"
              >
                Забыл PIN
              </button>
              <button
                type="button"
                onClick={() => setShowScanner(true)}
                className="min-h-[44px] px-2 font-bold text-[#0BFF11]"
              >
                Войти по QR
              </button>
            </div>
          </form>
        )}

        {/* 4. ВОССТАНОВЛЕНИЕ */}
        {viewMode === 'RECOVERY' && (
          <div className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 space-y-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => switchMode(lastHint ? 'FAMILIAR_PIN' : 'WELCOME')}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#151D22] text-[#A7B5BC] hover:text-white"
                aria-label="Назад"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div>
                <h2 className="text-sm font-extrabold text-white">Восстановление доступа</h2>
                <p className="text-xs text-[#A7B5BC]">Без создания дубля в Штабе</p>
              </div>
            </div>

            <p className="text-xs text-[#A7B5BC] leading-relaxed">
              Запроси одноразовый QR-код активации у администратора или доверенного бойца Штаба.
              После сканирования задашь новый 4-значный PIN, а все задачи сохранятся за твоим ID.
            </p>

            <button
              type="button"
              onClick={() => setShowScanner(true)}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#0BFF11] py-3 text-sm font-extrabold text-[#070B0D]"
            >
              <QrCode className="w-4 h-4" />
              <span>Сканировать QR</span>
            </button>

            <button
              type="button"
              onClick={() => setShowManualCode((v) => !v)}
              className="w-full min-h-[44px] rounded-xl border border-[#232F36] bg-[#151D22] py-2.5 text-sm font-bold text-white"
            >
              {showManualCode ? 'Скрыть ручной ввод' : 'Ввести код вручную'}
            </button>

            {showManualCode && (
              <form onSubmit={handleManualCodeSubmit} className="space-y-3 pt-1">
                <label htmlFor="manual-act-code" className="block text-xs font-bold text-[#A7B5BC]">
                  Код активации от Штаба
                </label>
                <textarea
                  id="manual-act-code"
                  rows={3}
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value)}
                  placeholder="Вставь код AVP1:... или JSON из QR-сообщения..."
                  className="w-full rounded-xl border border-[#232F36] bg-[#151D22] p-3 font-mono text-xs text-white outline-none focus:border-[#0BFF11]"
                />
                {error && <p className="text-xs font-semibold text-[#FF009D]">{error}</p>}
                <button
                  type="submit"
                  className="w-full min-h-[44px] rounded-xl bg-[#01A824] py-2.5 text-sm font-extrabold text-white"
                >
                  Проверить код
                </button>
              </form>
            )}
          </div>
        )}

        {/* 5. ПЕРЕНОС / АКТИВАЦИЯ QR */}
        {viewMode === 'TRANSFER_CONFIRM' && pendingTransfer && (
          <form
            onSubmit={confirmProfileTransfer}
            className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 space-y-4"
          >
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-[#151D22] border border-[#232F36] flex items-center justify-center text-2xl">
                {pendingTransfer.avatarEmoji || '⚡'}
              </div>
              <div className="min-w-0">
                <p className="text-xs text-[#A7B5BC]">
                  {pendingTransfer.adminIssued || !pendingTransfer.pinHash
                    ? `Активация профиля${pendingTransfer.issuedBy ? ` от ${pendingTransfer.issuedBy}` : ''}`
                    : 'Перенос твоего профиля'}
                </p>
                <p className="text-base font-extrabold text-white truncate">
                  {pendingTransfer.nickname} ·{' '}
                  <span className="text-[#0BFF11]">
                    {pendingTransfer.role === 'ADMIN'
                      ? 'Админ'
                      : pendingTransfer.role === 'TRUSTED'
                      ? 'Доверенный'
                      : 'Боец'}
                  </span>
                </p>
              </div>
            </div>

            <div>
              <label htmlFor="transfer-pin-1" className="block text-xs font-bold text-[#A7B5BC] mb-1">
                {pendingTransfer.adminIssued || !pendingTransfer.pinHash
                  ? 'Придумай новый PIN (4 цифры)'
                  : 'Введи действующий PIN профиля'}
              </label>
              <input
                id="transfer-pin-1"
                type="password"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={4}
                value={transferPin}
                onChange={(e) => setTransferPin(sanitizePinInput(e.target.value))}
                placeholder="0000"
                className="w-full min-h-[44px] rounded-xl border border-[#232F36] bg-[#151D22] px-4 py-2.5 text-center font-mono text-lg tracking-[0.5em] text-white outline-none focus:border-[#0BFF11]"
              />
            </div>

            {(pendingTransfer.adminIssued || !pendingTransfer.pinHash) && (
              <div>
                <label htmlFor="transfer-pin-2" className="block text-xs font-bold text-[#A7B5BC] mb-1">
                  Повтори PIN ещё раз
                </label>
                <input
                  id="transfer-pin-2"
                  type="password"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={4}
                  value={transferPinConfirm}
                  onChange={(e) => setTransferPinConfirm(sanitizePinInput(e.target.value))}
                  placeholder="0000"
                  className="w-full min-h-[44px] rounded-xl border border-[#232F36] bg-[#151D22] px-4 py-2.5 text-center font-mono text-lg tracking-[0.5em] text-white outline-none focus:border-[#0BFF11]"
                />
              </div>
            )}

            {error && <p className="text-xs font-semibold text-[#FF009D]">{error}</p>}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setPendingTransfer(null);
                  switchMode(lastHint ? 'FAMILIAR_PIN' : 'WELCOME');
                }}
                className="flex-1 min-h-[44px] rounded-xl border border-[#232F36] bg-[#151D22] py-2.5 text-sm font-bold text-[#A7B5BC]"
              >
                Отмена
              </button>
              <button
                type="submit"
                className="flex-1 min-h-[48px] rounded-xl bg-[#0BFF11] py-2.5 text-sm font-extrabold text-[#070B0D]"
              >
                {pendingTransfer.adminIssued || !pendingTransfer.pinHash ? 'Активировать' : 'Войти'}
              </button>
            </div>
          </form>
        )}

        {/* 6. ПЕРВЫЙ ПРОФИЛЬ */}
        {viewMode === 'REGISTER' && (
          <form
            onSubmit={handleRegisterSubmit}
            className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => switchMode('WELCOME')}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#151D22] text-[#A7B5BC] hover:text-white"
                  aria-label="Назад"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <div className="flex items-center gap-1.5">
                  <Shield className="w-4 h-4 text-[#0BFF11]" />
                  <h2 className="text-sm font-extrabold text-white">Новый профиль</h2>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowScanner(true)}
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded-lg border border-[#232F36] bg-[#151D22] px-2.5 py-1.5 text-xs font-bold text-[#0BFF11] hover:border-[#01A824]"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>QR отряда</span>
              </button>
            </div>

            {pendingInvite && (
              <div className="rounded-xl border border-[#01A824] bg-[#151D22] px-3 py-2 text-xs text-[#0BFF11]">
                Приглашение от {pendingInvite.issuedBy || 'Штаба'} принято
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-[#A7B5BC]">
                  Свободный эмодзи ({AVATAR_EMOJIS.length - takenEmojis.size} своб.)
                </label>
                <button
                  type="button"
                  onClick={refreshCloudRoster}
                  disabled={loadingRoster}
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#0BFF11]"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingRoster ? 'animate-spin' : ''}`} />
                  <span>Обновить</span>
                </button>
              </div>

              <div className="grid grid-cols-8 gap-1.5 max-h-32 overflow-y-auto pr-0.5">
                {AVATAR_EMOJIS.map((em) => {
                  const owner = takenEmojis.get(em);
                  const isTaken = Boolean(owner);
                  const isSelected = avatarEmoji === em && !isTaken;
                  return (
                    <button
                      key={em}
                      type="button"
                      onClick={() => {
                        if (isTaken) {
                          setEmojiHint(`Эмодзи ${em} уже занят (${owner})`);
                          return;
                        }
                        setEmojiHint('');
                        setAvatarEmoji(em);
                      }}
                      title={isTaken ? `Занято: ${owner}` : 'Свободно'}
                      className={`relative h-10 rounded-xl border text-lg flex items-center justify-center transition ${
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
              {emojiHint && <p className="text-xs font-semibold text-[#FF009D]">{emojiHint}</p>}
            </div>

            <div>
              <label htmlFor="reg-nick" className="block text-xs font-bold text-[#A7B5BC] mb-1">
                Позывной или имя и фамилия *
              </label>
              <input
                id="reg-nick"
                type="text"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="Например, Димас"
                className={`w-full min-h-[44px] rounded-xl border bg-[#151D22] px-3.5 py-2.5 text-sm text-white outline-none ${
                  nicknameOwner ? 'border-[#FF009D]' : 'border-[#232F36] focus:border-[#0BFF11]'
                }`}
              />
              {nicknameOwner && (
                <p className="text-xs font-semibold text-[#FF009D] mt-1">
                  Позывной «{nicknameOwner.nickname}» уже занят ({nicknameOwner.avatarEmoji}).
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="reg-pin" className="block text-xs font-bold text-[#A7B5BC] mb-1">
                  Придумай PIN *
                </label>
                <input
                  id="reg-pin"
                  type="password"
                  inputMode="numeric"
                  autoComplete="new-password"
                  maxLength={4}
                  value={pin}
                  onChange={(e) => setPin(sanitizePinInput(e.target.value))}
                  placeholder="4 цифры"
                  className="w-full min-h-[44px] rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2.5 font-mono text-sm tracking-widest text-white outline-none focus:border-[#0BFF11]"
                />
              </div>
              <div>
                <label htmlFor="reg-pin2" className="block text-xs font-bold text-[#A7B5BC] mb-1">
                  Повтори PIN *
                </label>
                <input
                  id="reg-pin2"
                  type="password"
                  inputMode="numeric"
                  autoComplete="new-password"
                  maxLength={4}
                  value={pinConfirm}
                  onChange={(e) => setPinConfirm(sanitizePinInput(e.target.value))}
                  placeholder="4 цифры"
                  className="w-full min-h-[44px] rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2.5 font-mono text-sm tracking-widest text-white outline-none focus:border-[#0BFF11]"
                />
              </div>
            </div>

            {!pendingInvite && (
              <div>
                <label htmlFor="reg-phrase" className="block text-xs font-bold text-[#A7B5BC] mb-1">
                  Кодовая фраза отряда *
                </label>
                <input
                  id="reg-phrase"
                  type="text"
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  placeholder="Введи секретную фразу..."
                  className="w-full min-h-[44px] rounded-xl border border-[#232F36] bg-[#151D22] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#0BFF11]"
                />
              </div>
            )}

            {error && <p className="text-xs font-semibold text-[#FF009D]">{error}</p>}

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#0BFF11] py-3 text-sm font-extrabold text-[#070B0D] active:scale-[0.98] transition disabled:opacity-60"
            >
              <Sparkles className="w-4 h-4" />
              <span>{busy ? 'Входим...' : 'Войти'}</span>
            </button>
          </form>
        )}
      </div>

      {showScanner && (
        <QrScannerModal
          title="Сканировать QR Аванпоста"
          onDecoded={handleQrDecoded}
          onClose={() => setShowScanner(false)}
        />
      )}
    </div>
  );
}
