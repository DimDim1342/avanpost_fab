import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import { Camera, Download, ImagePlus, QrCode, ShieldCheck, X } from 'lucide-react';

export interface QrInvitePayload {
  type: 'AVANPOST_INVITE_V1';
  repoSlug: string;
  gasUrl: string;
  role: 'MEMBER' | 'TRUSTED';
  activation?: string;
  issuedBy: string;
}

export interface QrProfileTransferPayload {
  type: 'AVANPOST_PROFILE_V1';
  profileId: string;
  nickname: string;
  role: 'MEMBER' | 'TRUSTED' | 'ADMIN';
  avatarEmoji: string;
  vkUrl?: string;
  phoneEncrypted?: string;
  pinHash?: string;
  adminIssued?: boolean;
  activation?: string;
  issuedBy?: string;
  gasUrl: string;
  repoSlug: string;
}

export type DecodedQrPayload = QrInvitePayload | QrProfileTransferPayload;

export function QrCodeDisplayModal({
  title,
  subtitle,
  payload,
  onClose,
}: {
  title: string;
  subtitle: string;
  payload: DecodedQrPayload;
  onClose: () => void;
}) {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [error, setError] = useState<string>('');

  useEffect(() => {
    let active = true;
    setDataUrl('');
    setError('');
    const jsonStr = JSON.stringify(payload);
    QRCode.toDataURL(jsonStr, {
      width: 520,
      margin: 3,
      color: {
        dark: '#070B0D',
        light: '#FFFFFF',
      },
      errorCorrectionLevel: 'M',
    })
        .then(async (url) => {
          if (!active) return;
          const image = new Image();
          image.src = url;
          try {
            await image.decode();
            if (!active) return;

            const canvas = document.createElement('canvas');
            canvas.width = 560;
            canvas.height = 660;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              setDataUrl(url);
              return;
            }
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(image, 20, 20, 520, 520);

            let heading: string;
            let caption: string;
            if (payload.type === 'AVANPOST_PROFILE_V1') {
              heading = `${payload.avatarEmoji ? payload.avatarEmoji + ' ' : ''}${payload.nickname}`;
              caption = payload.adminIssued
                ? 'АВАНПОСТ • Передача профиля (15 мин)'
                : 'АВАНПОСТ • Вход в профиль';
            } else {
              heading = 'Приглашение в Штаб';
              caption = 'АВАНПОСТ • Выдал: ' + payload.issuedBy;
            }

            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = '#070B0D';
            const maxWidth = canvas.width - 40;
            let size = 30;
            ctx.font = 'bold 30px sans-serif';
            while (size > 18 && ctx.measureText(heading).width > maxWidth) {
              size--;
              ctx.font = `bold ${size}px sans-serif`;
            }
            ctx.fillText(heading, 280, 577, maxWidth);
            ctx.font = '16px sans-serif';
            ctx.fillStyle = '#4B5563';
            ctx.fillText(caption, 280, 619, maxWidth);
            setDataUrl(canvas.toDataURL('image/png'));
          } catch {
            if (active) setDataUrl(url);
          }
      })
      .catch(() => {
        if (active) setError('Не удалось сформировать QR-код');
      });
    return () => {
      active = false;
    };
  }, [payload]);

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 space-y-4 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#151D22] border border-[#232F36] flex items-center justify-center">
              <QrCode className="w-5 h-5 text-[#0BFF11]" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-white">{title}</h3>
              <p className="text-xs text-[#A7B5BC]">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-[#151D22] text-[#A7B5BC] hover:text-white"
            aria-label="Закрыть"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="rounded-xl bg-white p-4 flex items-center justify-center">
          {dataUrl ? (
              <img src={dataUrl} alt="QR-код Аванпоста" className="w-64 h-auto object-contain" />
          ) : error ? (
            <p className="text-xs text-red-600 py-16">{error}</p>
          ) : (
            <div className="w-60 h-60 flex items-center justify-center text-xs text-[#070B0D]">
              Генерация QR...
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[#232F36] bg-[#151D22] p-3 text-xs text-[#A7B5BC] flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 text-[#0BFF11] shrink-0 mt-0.5" />
          <span>
            {payload.type === 'AVANPOST_PROFILE_V1'
              ? payload.adminIssued
                ? 'Передайте QR лично бойцу. Он действует 15 минут. При входе по QR он задаст новый PIN и бесшовно получит свой аккаунт и роль.'
                : 'Отсканируйте этот код на новом устройстве. Для активации потребуется ваш 4-значный PIN — дубль бойца в Штабе не создастся.'
              : 'Боец наводит камеру в экране входа или выбирает скриншот — ключ отряда и подключение подтянутся автоматически.'}
          </span>
        </div>

        <div className="flex gap-2">
          {dataUrl && (
            <a
              href={dataUrl}
              download={`avanpost-qr-${payload.type === 'AVANPOST_PROFILE_V1' ? payload.nickname : 'invite'}.png`}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0BFF11] py-2.5 text-sm font-extrabold text-[#070B0D]"
            >
              <Download className="w-4 h-4" />
              <span>Скачать PNG</span>
            </a>
          )}
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-xl bg-[#151D22] border border-[#232F36] py-2.5 text-sm font-bold text-white"
          >
            Готово
          </button>
        </div>
      </div>
    </div>
  );
}

export function QrScannerModal({
  title = 'Сканировать QR-код',
  onDecoded,
  onClose,
}: {
  title?: string;
  onDecoded: (payload: DecodedQrPayload) => void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [cameraError, setCameraError] = useState<string>('');
  const [scanError, setScanError] = useState<string>('');
  const [cameraActive, setCameraActive] = useState<boolean>(true);

  const tryParseQrText = (raw: string): DecodedQrPayload | null => {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && (parsed.type === 'AVANPOST_INVITE_V1' || parsed.type === 'AVANPOST_PROFILE_V1')) {
        return parsed as DecodedQrPayload;
      }
      return null;
    } catch {
      return null;
    }
  };

  useEffect(() => {
    let stream: MediaStream | null = null;
    let rafId = 0;
    let cancelled = false;

    const startCamera = async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraActive(false);
        setCameraError('Камера недоступна в этом браузере. Загрузите фото или скриншот QR.');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();

        const tick = () => {
          if (cancelled) return;
          const v = videoRef.current;
          const c = canvasRef.current;
          if (v && c && v.readyState === v.HAVE_ENOUGH_DATA && v.videoWidth > 0) {
            c.width = v.videoWidth;
            c.height = v.videoHeight;
            const ctx = c.getContext('2d');
            if (ctx) {
              ctx.drawImage(v, 0, 0, c.width, c.height);
              const imgData = ctx.getImageData(0, 0, c.width, c.height);
              const code = jsQR(imgData.data, imgData.width, imgData.height);
              if (code && code.data) {
                const payload = tryParseQrText(code.data);
                if (payload) {
                  onDecoded(payload);
                  return;
                } else {
                  setScanError('Это не QR-код Аванпоста');
                }
              }
            }
          }
          rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
      } catch {
        if (!cancelled) {
          setCameraActive(false);
          setCameraError('Нет доступа к камере. Выберите фото QR-кода из галереи ниже.');
        }
      }
    };

    startCamera();
    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [onDecoded]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanError('');
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth || img.width;
        c.height = img.naturalHeight || img.height;
        const ctx = c.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        const data = ctx.getImageData(0, 0, c.width, c.height);
        const code = jsQR(data.data, data.width, data.height);
        if (!code || !code.data) {
          setScanError('На изображении не найден QR-код');
          return;
        }
        const payload = tryParseQrText(code.data);
        if (!payload) {
          setScanError('Распознан чужой QR-код (не Аванпост)');
          return;
        }
        onDecoded(payload);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl border border-[#232F36] bg-[#0E1417] p-4 space-y-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Camera className="w-4 h-4 text-[#0BFF11]" />
            <h3 className="text-sm font-extrabold text-white">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-[#151D22] text-[#A7B5BC] hover:text-white"
            aria-label="Закрыть сканер"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="relative aspect-square w-full overflow-hidden rounded-xl border border-[#232F36] bg-[#070B0D] flex items-center justify-center">
          {cameraActive && !cameraError ? (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                className="w-full h-full object-cover"
              />
              <div className="pointer-events-none absolute inset-10 rounded-2xl border-2 border-[#0BFF11]/80" />
            </>
          ) : (
            <div className="p-5 text-center space-y-2">
              <Camera className="w-8 h-8 text-[#A7B5BC] mx-auto" />
              <p className="text-xs text-[#A7B5BC]">{cameraError || 'Ожидание камеры...'}</p>
            </div>
          )}
          <canvas ref={canvasRef} className="hidden" />
        </div>

        {scanError && (
          <p className="text-xs font-semibold text-[#FF009D] text-center">{scanError}</p>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleImageUpload}
          className="hidden"
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[#232F36] bg-[#151D22] py-2.5 text-sm font-bold text-white hover:border-[#01A824]"
        >
          <ImagePlus className="w-4 h-4 text-[#0BFF11]" />
          <span>Загрузить фото / скриншот QR</span>
        </button>
      </div>
    </div>
  );
}
