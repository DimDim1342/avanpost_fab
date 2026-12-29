import { VideoChapterItem } from '../types';

export interface ParsedVkVideoUrl {
  ok: boolean;
  ownerId: string;
  videoId: string;
  hash?: string;
  watchUrl: string;
  embedUrl: string;
}

export function formatSecondsToTimeLabel(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function parseTimeLabelToSeconds(label: string): number | null {
  const parts = String(label || '')
    .trim()
    .split(':')
    .map((n) => Number(n));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  return null;
}

export function parseVkVideoUrl(rawInput: string): ParsedVkVideoUrl | null {
  const raw = String(rawInput || '').trim();
  if (!raw) return null;

  try {
    // Support video_ext.php?oid=-198305188&id=456239021&hash=...
    if (raw.includes('video_ext.php')) {
      const u = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
      const oid = u.searchParams.get('oid') || '';
      const id = u.searchParams.get('id') || '';
      const hash = u.searchParams.get('hash') || undefined;
      if (/^-?\d+$/.test(oid) && /^\d+$/.test(id)) {
        const hashPart = hash ? `&hash=${encodeURIComponent(hash)}` : '';
        return {
          ok: true,
          ownerId: oid,
          videoId: id,
          hash,
          watchUrl: `https://vkvideo.ru/video${oid}_${id}`,
          embedUrl: `https://vk.ru/video_ext.php?oid=${oid}&id=${id}${hashPart}&hd=3&js_api=1`,
        };
      }
    }
  } catch {
    // fall through to regex matching
  }

  // Match vk.com/video-198305188_456239021, vk.ru/video..., vkvideo.ru/video..., or z=video-123_456
  const match = raw.match(/video(-?\d+)_(\d+)/i);
  if (!match) return null;
  const ownerId = match[1];
  const videoId = match[2];

  let hash: string | undefined;
  const hashMatch = raw.match(/[?&]hash=([a-zA-Z0-9_-]+)/);
  if (hashMatch) hash = hashMatch[1];

  const hashPart = hash ? `&hash=${encodeURIComponent(hash)}` : '';
  return {
    ok: true,
    ownerId,
    videoId,
    hash,
    watchUrl: `https://vkvideo.ru/video${ownerId}_${videoId}`,
    embedUrl: `https://vk.ru/video_ext.php?oid=${ownerId}&id=${videoId}${hashPart}&hd=3&js_api=1`,
  };
}

/**
 * Parses VK-style video descriptions containing timecodes, e.g.:
 * 00:00 Вступление и обзор
 * 00:18 - Первый вход: PIN и QR-код
 * [02:36] ИИ-редактор и свой API-ключ (! старый экран)
 * 01:02:15 Финал
 */
export function parseVkTimecodesFromText(
  rawText: string,
  defaultGroup: VideoChapterItem['group'] = 'content'
): VideoChapterItem[] {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const parsed: VideoChapterItem[] = [];
  const lineRegex =
    /^(?:\[|\()?((?:\d{1,2}:)?\d{1,2}:\d{2})(?:\]|\))?\s*[-—–•|:]?\s*(.+)$/;

  for (const line of lines) {
    const m = line.match(lineRegex);
    if (!m) continue;
    const rawTime = m[1];
    const sec = parseTimeLabelToSeconds(rawTime);
    if (sec === null) continue;

    let title = m[2].trim();
    let legacyUiWarning = false;
    if (/\[(устарело|старый экран)\]|!\s*устарел/i.test(title)) {
      legacyUiWarning = true;
      title = title.replace(/\[(устарело|старый экран)\]|!\s*устарел[а-я]*/gi, '').trim();
    }

    const idx = parsed.length + 1;
    parsed.push({
      id: `ch_${sec}_${idx}`,
      number: String(idx).padStart(2, '0'),
      timeSec: sec,
      timeLabel: formatSecondsToTimeLabel(sec),
      title: title || `Глава ${idx}`,
      group: defaultGroup,
      summary: '',
      points: [],
      legacyUiWarning,
    });
  }

  return parsed
    .sort((a, b) => a.timeSec - b.timeSec)
    .map((ch, i) => ({
      ...ch,
      number: String(i + 1).padStart(2, '0'),
    }));
}
