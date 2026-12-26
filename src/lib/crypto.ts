// Client-side cryptography utilities:
// 1. SHA-256 PIN hashing (with pure-JS fallback for HTTP dev/file contexts)
// 2. Phone number encryption before storing on public GitHub users.json

// ВАЖНО (БЕЗОПАСНОСТЬ): PHONE_SECRET_SEED на клиенте является маскировкой (obfuscation),
// а не криптостойким шифрованием — любой пользователь с доступом к бандлу сайта может
// извлечь сид и расшифровать номера. Поэтому репозиторий базы данных DimDim1342/avanpost-hub
// ОБЯЗАН быть Private!
const PHONE_SECRET_SEED = 'Avanpost-SSO-Avangard-PGUAS-2025-PhoneKey';

function sha256Fallback(ascii: string): string {
  function rightRotate(value: number, amount: number) {
    return (value >>> amount) | (value << (32 - amount));
  }
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let i: number;
  let j: number;
  let result = '';
  const words: number[] = [];
  const asciiBitLength = ascii.length * 8;
  const hash: number[] = [];
  const k: number[] = [];
  let primeCounter = 0;
  const isComposite: Record<number, number> = {};

  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (i = 0; i < 313; i += candidate) isComposite[i] = candidate;
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  ascii += '\x80';
  while ((ascii.length % 64) - 56) ascii += '\x00';
  for (i = 0; i < ascii.length; i++) {
    j = ascii.charCodeAt(i);
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;

  for (j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0);
    for (i = 0; i < 64; i++) {
      const w15 = w[i - 15] || 0;
      const w2 = w[i - 2] || 0;
      const a = hash[0];
      const e = hash[4];
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i] || 0
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
      hash[7] = hash[6];
      hash[6] = hash[5];
      hash[5] = hash[4];
      hash[4] = (hash[3] + temp1) | 0;
      hash[3] = hash[2];
      hash[2] = hash[1];
      hash[1] = hash[0];
      hash[0] = (temp1 + temp2) | 0;
    }
    for (i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
  }

  for (i = 0; i < 8; i++) {
    for (j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

export async function hashPin(pin: string): Promise<string> {
  const clean = String(pin || '').trim();
  if (!clean) return '';
  const salted = `avp-pin::${clean}::avanpost`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const buf = new TextEncoder().encode(salted);
      const digest = await crypto.subtle.digest('SHA-256', buf);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      // Fallback below
    }
  }
  return sha256Fallback(salted);
}

// Synchronous stream-cipher + Base64 envelope with per-record salt so GitHub never stores plain-text phone numbers
export function encryptPhoneForCloud(phone: string): string {
  const clean = String(phone || '').trim();
  if (!clean) return '';
  if (clean.startsWith('avp1:')) return clean;

  const salt = Math.random().toString(36).slice(2, 8);
  const keyStr = sha256Fallback(`${PHONE_SECRET_SEED}::${salt}`);
  const bytes = new TextEncoder().encode(clean);
  const out = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    const kByte = parseInt(keyStr.slice((i * 2) % 62, ((i * 2) % 62) + 2), 16) || 0x5a;
    out[i] = bytes[i] ^ kByte;
  }
  let bin = '';
  for (let i = 0; i < out.length; i++) {
    bin += String.fromCharCode(out[i]);
  }
  return `avp1:${salt}:${btoa(bin)}`;
}

export function decryptPhoneFromCloud(encrypted?: string): string {
  const raw = String(encrypted || '').trim();
  if (!raw) return '';
  if (!raw.startsWith('avp1:')) {
    // Legacy plain phone fallback
    return raw;
  }
  try {
    const parts = raw.split(':');
    if (parts.length !== 3) return '';
    const salt = parts[1];
    const b64 = parts[2];
    const keyStr = sha256Fallback(`${PHONE_SECRET_SEED}::${salt}`);
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      const kByte = parseInt(keyStr.slice((i * 2) % 62, ((i * 2) % 62) + 2), 16) || 0x5a;
      out[i] = bin.charCodeAt(i) ^ kByte;
    }
    return new TextDecoder().decode(out);
  } catch {
    return '';
  }
}

export async function compressAvatarFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Не удалось прочитать файл'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Повреждённое изображение'));
      img.onload = () => {
        const size = 96;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas error'));

        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

        const webp = canvas.toDataURL('image/webp', 0.72);
        if (webp.startsWith('data:image/webp') && webp.length < 14000) {
          resolve(webp);
        } else {
          resolve(canvas.toDataURL('image/jpeg', 0.72));
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
