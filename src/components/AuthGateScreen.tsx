import React, { useEffect, useMemo, useState } from 'react';
import { Lock, QrCode, RefreshCw, Shield, Sparkles } from 'lucide-react';
import { AVATAR_EMOJIS, verifyAccessPhrase } from '../data/avanpostData';
import { fetchAllCloudData } from '../lib/cloudSync';
import { decryptPhoneFromCloud, hashPin } from '../lib/crypto';
import { RosterMember, UserProfile } from '../types';
import { DecodedQrPayload, QrScannerModal } from './QrModal';

export function AuthGateScreen({
  profile,
  roster,
  onUnlock,
}: {
  profile: UserProfile;
  roster: RosterMember[];
  onUnlock: (updatedProfile: UserProfile) => void;
}) {
  const [liveRoster, setLiveRoster] = useState<RosterMember[]>(roster);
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
      const res = await fetchAllCloudData(profile);
      if (res.users) {
        setLiveRoster(res.users);
      }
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

  const handlePassphraseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanNick = nickname.trim();
    if (cleanNick.length < 2) {
      setError('Укажите ваш позывной или имя и фамилию');
      return;
    }
    if (nicknameOwner) {
      setError(`Позывной «${nicknameOwner.nickname}» уже закреплён за другим бойцом. Выберите другой или попросите QR-код аккаунта у Админа.`);
      return;
    }
    const cleanPin = pin.trim();
    if (!/^\d{4}$/.test(cleanPin)) {
      setError('Придумайте 4-значный PIN-код для переноса профиля по QR');
      return;
    }
    if (takenEmojis.has(avatarEmoji)) {
      setError(`Эмодзи ${avatarEmoji} уже занят (${takenEmojis.get(avatarEmoji)}). Выберите свободный.`);
      return;
    }

    let nextRole = profile.role;
    if (pendingInvite && !passphrase.trim()) {
      nextRole = pendingInvite.role === 'TRUSTED' ? 'TRUSTED' : 'MEMBER';
    } else {
      const verdict = verifyAccessPhrase(passphrase);
      if (verdict === 'INVALID' && !pendingInvite) {
        setError('Неверная кодовая фраза отряда');
        return;
      }
      if (verdict === 'UNLOCK_ADMIN') nextRole = 'ADMIN';
      else if (pendingInvite) nextRole = pendingInvite.role === 'TRUSTED' ? 'TRUSTED' : 'MEMBER';
      else if (profile.role !== 'ADMIN') nextRole = 'MEMBER';
    }

    setBusy(true);
    try {
      const pinHash = await hashPin(cleanPin);
      onUnlock({
        ...profile,
        nickname: cleanNick,
        vkUrl: vkUrl.trim(),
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

  const handleQrDecoded = (payload: DecodedQrPayload) => {
    setShowScanner(false);
    setError('');
    if (payload.type === 'AVANPOST_INVITE_V1') {
      const cleanNick = nickname.trim();
      const cleanPin = pin.trim();
      if (cleanNick.length < 2 || nicknameOwner || !/^\d{4}$/.test(cleanPin) || takenEmojis.has(avatarEmoji)) {
        setPendingInvite(payload);
        setPassphrase('воин живет вечно');
        setError(
          nicknameOwner
            ? `Позывной «${nicknameOwner.nickname}» уже занят. Выберите другой позывной и нажмите «Войти».`
            : 'QR-приглашение принято! Выберите свободный эмодзи, введите позывной и 4-значный PIN, затем нажмите «Войти».'
        );
        return;
      }
      setBusy(true);
      hashPin(cleanPin).then((pinHash) => {
        onUnlock({
          ...profile,
          nickname: cleanNick,
          vkUrl: vkUrl.trim(),
          avatarEmoji,
          role: payload.role === 'TRUSTED' ? 'TRUSTED' : 'MEMBER',
          repoSlug: payload.repoSlug || profile.repoSlug,
          gasUrl: payload.gasUrl || profile.gasUrl,
          pinHash,
          unlocked: true,
          updatedAt: Date.now(),
        });
        setBusy(false);
      });
      return;
    }

    if (payload.type === 'AVANPOST_PROFILE_V1') {
      setPendingTransfer(payload);
      setTransferPin('');
    }
  };

  const confirmProfileTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingTransfer) return;
    setError('');
    const cleanTransferPin = transferPin.trim();
    if (!/^\d{4}$/.test(cleanTransferPin)) {
      setError('Введите 4 цифры PIN-кода');
      return;
    }

    const isAdminIssued = Boolean(pendingTransfer.adminIssued || !pendingTransfer.pinHash);
    const candidateHash = await hashPin(cleanTransferPin);
    if (!isAdminIssued && pendingTransfer.pinHash && candidateHash !== pendingTransfer.pinHash) {
      setError('Неверный 4-значный PIN от переносимого профиля');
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
      phone: pendingTransfer.phoneEncrypted ? decryptPhoneFromCloud(pendingTransfer.phoneEncrypted) : '',
      phoneEncrypted: pendingTransfer.phoneEncrypted || '',
      pinHash: isAdminIssued ? candidateHash : (pendingTransfer.pinHash || candidateHash),
      gasUrl: pendingTransfer.gasUrl || profile.gasUrl,
      repoSlug: pendingTransfer.repoSlug || profile.repoSlug,
      unlocked: true,
      updatedAt: Date.now(),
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

        {pendingTransfer ? (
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
                {pendingTransfer.adminIssued || !pendingTransfer.pinHash
                  ? 'Придумайте 4-значный PIN-код для этого устройства'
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
                {pendingTransfer.adminIssued || !pendingTransfer.pinHash ? 'Активировать' : 'Перенести'}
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
                  nicknameOwner ? 'border-[#FF009D]' : 'border-[#232F36] focus:border-[#0BFF11]'
                }`}
              />
              {nicknameOwner && (
                <p className="text-[11px] font-semibold text-[#FF009D] leading-snug">
                  Позывной «{nicknameOwner.nickname}» уже закреплён за другим бойцом ({nicknameOwner.avatarEmoji}). Выберите свободный позывной или войдите по QR-коду от Админа.
                </p>
              )}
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
              PIN-код задаётся один раз и не запрашивается при обычном входе — он нужен только для переноса вашего аккаунта на другое устройство по QR.
            </p>

            <div>
              <label className="block text-xs font-bold text-[#A7B5BC] mb-1">Кодовая фраза отряда *</label>
              <input
                type="text"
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
