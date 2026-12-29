import { createPushService } from './server/pushService.ts';
import { DEFAULT_ROSTER_URL } from './src/lib/rosterUrl.ts';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_MODELS = new Set(['gemini-4-hydrogen', 'gemini-3.5-flash-lite']);
type AiProviderId = 'auto' | 'gemini' | 'groq' | 'openrouter' | 'mistral';

interface ProviderError extends Error {
  status?: number;
  type?: string;
}

interface UserApiKeys {
  gemini?: string;
  groq?: string;
  openrouter?: string;
  mistral?: string;
}

function splitPostAndTracks(raw: string): { postText: string; tracksText: string } {
  const clean = (raw || '').trim();
  const markers = ['---ТРЕКИ---', '--- ТРЕКИ ---', '===ТРЕКИ===', '🎵 ТРЕКИ:', '🎵 Рекомендованные треки:'];
  for (const marker of markers) {
    const idx = clean.indexOf(marker);
    if (idx !== -1) {
      return {
        postText: clean.slice(0, idx).trim(),
        tracksText: clean.slice(idx + marker.length).trim(),
      };
    }
  }
  const numberedTracksMatch = clean.match(/\n\s*1\.\s+[^\n]+—[^\n]+/);
  if (numberedTracksMatch && numberedTracksMatch.index !== undefined) {
    return {
      postText: clean.slice(0, numberedTracksMatch.index).trim(),
      tracksText: clean.slice(numberedTracksMatch.index).trim(),
    };
  }
  return { postText: clean, tracksText: '' };
}

function getAvailableProviders(userKeys?: UserApiKeys) {
  return {
    gemini: Boolean(userKeys?.gemini?.trim() || process.env.GEMINI_API_KEY?.trim()),
    groq: Boolean(userKeys?.groq?.trim() || process.env.GROQ_API_KEY?.trim()),
    openrouter: Boolean(userKeys?.openrouter?.trim() || process.env.OPENROUTER_API_KEY?.trim()),
    mistral: Boolean(userKeys?.mistral?.trim() || process.env.MISTRAL_API_KEY?.trim()),
  };
}

function sanitizeErrorMessage(msg: string, userKeys?: UserApiKeys): string {
  let clean = msg
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[MASKED_KEY]')
    .replace(/gsk_[0-9A-Za-z\-_]{20,}/g, '[MASKED_KEY]')
    .replace(/sk-or-[0-9A-Za-z\-_]{20,}/g, '[MASKED_KEY]')
    .replace(/sk-[0-9A-Za-z\-_]{20,}/g, '[MASKED_KEY]')
    .replace(/Bearer\s+[0-9A-Za-z\-_.]{12,}/gi, 'Bearer [MASKED_KEY]');
  const secretsToHide = [
    process.env.GEMINI_API_KEY,
    process.env.GROQ_API_KEY,
    process.env.OPENROUTER_API_KEY,
    process.env.MISTRAL_API_KEY,
    userKeys?.gemini,
    userKeys?.groq,
    userKeys?.openrouter,
    userKeys?.mistral,
  ];
  for (const s of secretsToHide) {
    const trimmed = s?.trim();
    if (trimmed && trimmed.length >= 8) {
      clean = clean.split(trimmed).join('[MASKED_KEY]');
    }
  }
  return clean;
}

function getProviderApiKey(provider: 'gemini' | 'groq' | 'openrouter' | 'mistral', userKeys?: UserApiKeys): string {
  const userKey = userKeys?.[provider]?.trim();
  if (userKey) return userKey;
  const envMap: Record<string, string | undefined> = {
    gemini: process.env.GEMINI_API_KEY,
    groq: process.env.GROQ_API_KEY,
    openrouter: process.env.OPENROUTER_API_KEY,
    mistral: process.env.MISTRAL_API_KEY,
  };
  return envMap[provider]?.trim() || '';
}

async function callOpenAiCompatibleProvider(params: {
  endpoint: string;
  apiKey: string;
  model: string;
  systemInstruction: string;
  history: Array<{ role?: string; text?: string }>;
  userPrompt: string;
  imageDataUrl?: string;
  extraHeaders?: Record<string, string>;
}): Promise<string> {
  const messages: Array<{
    role: 'system' | 'user' | 'assistant';
    content: string | Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }>;
  }> = [];

  if (params.systemInstruction) {
    messages.push({ role: 'system', content: params.systemInstruction });
  }

  for (const m of params.history.slice(-6)) {
    const text = String(m.text ?? '').trim();
    if (!text) continue;
    messages.push({
      role: m.role === 'user' ? 'user' : 'assistant',
      content: text.slice(0, 1400),
    });
  }

  const promptText =
    params.userPrompt || 'Напиши пост по прикреплённой фотографии в стиле ССО «Авангард» и подбери 5 треков.';

  if (params.imageDataUrl && params.imageDataUrl.startsWith('data:image/')) {
    messages.push({
      role: 'user',
      content: [
        { type: 'text', text: promptText },
        { type: 'image_url', image_url: { url: params.imageDataUrl } },
      ],
    });
  } else {
    messages.push({ role: 'user', content: promptText });
  }

  const resp = await fetch(params.endpoint, {
    method: 'POST',
    signal: AbortSignal.timeout(60000),
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.apiKey}`,
      ...(params.extraHeaders || {}),
    },
    body: JSON.stringify({
      model: params.model,
      messages,
      temperature: 0.7,
    }),
  });

  const json = (await resp.json().catch(() => ({}))) as {
    choices?: Array<{ message?: { content?: string } }>;
    error?: { message?: string; type?: string; code?: string | number } | string;
  };

  if (!resp.ok) {
    const rawErrMsg =
      typeof json?.error === 'string'
        ? json.error
        : json?.error?.message || `HTTP ${resp.status}`;
    const err: ProviderError = new Error(rawErrMsg);
    err.status = resp.status;
    err.type =
      (typeof json?.error === 'object' && json.error !== null
        ? (json.error.type ?? String(json.error.code))
        : undefined) ??
      String(resp.status);
    throw err;
  }

  return (json.choices?.[0]?.message?.content ?? '').trim();
}

// In-memory rate limiting state for POST /api/ai/generate
interface RateLimitRecord {
  lastReqMs: number;
  timestamps: number[];
}
const rateLimitMap = new Map<string, RateLimitRecord>();

function checkRateLimit(key: string): { allowed: boolean; reason?: string } {
  const now = Date.now();
  const record = rateLimitMap.get(key) || { lastReqMs: 0, timestamps: [] };

  // 1 request per 3 seconds check
  if (now - record.lastReqMs < 3000) {
    return {
      allowed: false,
      reason: 'Слишком частые запросы. Попробуйте через 3 секунды.',
    };
  }

  // Filter timestamps within last 10 minutes (600,000 ms)
  const tenMinsAgo = now - 600000;
  record.timestamps = record.timestamps.filter((ts) => ts > tenMinsAgo);

  if (record.timestamps.length >= 15) {
    return {
      allowed: false,
      reason: 'Превышен лимит генераций (не более 15 запросов за 10 минут). Попробуйте позже.',
    };
  }

  record.lastReqMs = now;
  record.timestamps.push(now);
  rateLimitMap.set(key, record);

  // Periodically clean stale records
  if (rateLimitMap.size > 2000) {
    for (const [k, v] of rateLimitMap.entries()) {
      if (now - v.lastReqMs > 600000) rateLimitMap.delete(k);
    }
  }

  return { allowed: true };
}

async function startServer() {
  const app = express();

  // Trust Render's reverse proxy so req.ip reflects the client IP for rate limiting
  app.set('trust proxy', 1);

  // Security headers
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(self), camera=(self)');

    const production = process.env.NODE_ENV === 'production';
    if (production) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }

    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; " +
        // Vite injects an inline React Refresh preamble in development.
        `script-src 'self' https://vk.ru https://vk.com${production ? '' : " 'unsafe-inline'"}; ` +
        "frame-src 'self' https://vk.ru https://vk.com https://vkvideo.ru; " +
        "style-src 'self' 'unsafe-inline'; " +
        "font-src 'self' data:; " +
        "img-src 'self' data: blob: https://*.googleusercontent.com; " +
        "connect-src 'self' https://script.google.com https://script.googleusercontent.com; " +
        "worker-src 'self' blob:; " +
        "child-src 'self' blob:;"
    );

    next();
  });

  // Origin checking middleware for API routes
  app.use('/api', (req, res, next) => {
    const origin = req.get('Origin');
    if (origin) {
      try {
        const parsedOrigin = new URL(origin);
        const host = req.get('host');
        const allowedHosts = new Set<string>();

        if (host) allowedHosts.add(host);
        if (process.env.APP_URL) {
          try {
            allowedHosts.add(new URL(process.env.APP_URL).host);
          } catch {
            allowedHosts.add(process.env.APP_URL);
          }
        }
        allowedHosts.add('avanpost-fab.onrender.com');

        if (!allowedHosts.has(parsedOrigin.host)) {
          return res.status(403).json({ error: 'Запрещённый источник запроса (Origin)' });
        }
      } catch {
        return res.status(403).json({ error: 'Некорректный заголовок Origin' });
      }
    }
    next();
  });

  app.use(express.json({ limit: '15mb' }));

  const pushService = createPushService(__dirname);
  const deadlineTimer = setInterval(() => {
    pushService.runDeadlineTick().catch((err) => {
      console.error('Deadline scheduler tick error:', err);
    });
  }, 5 * 60 * 1000);
  deadlineTimer.unref();


  app.use('/api/push', async (req, res, next) => {
    if (req.path === '/vapid-public-key') return next();
    const actorId = req.get('X-Profile-Id');
    const session = req.get('X-Session');
    const target = req.body?.profileId || req.query.profileId;
    if (!actorId || !session || (target && target !== actorId)) {
      return res.status(401).json({ ok: false, error: 'Войдите в профиль' });
    }
    try {
      const check = await fetch(process.env.VITE_ROSTER_URL || DEFAULT_ROSTER_URL, {
        method: 'POST', signal: AbortSignal.timeout(20000),
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'verify_session', actorId, session }),
      });
      const result = await check.json();
      if (!check.ok || !result.ok || !result.verified) return res.sendStatus(401);
      const staff = ['ADMIN', 'MASTER', 'TRUSTED'].includes(result.role);
      if (req.path === '/sync-tasks' && !staff) return res.sendStatus(403);
      if (req.path === '/events' && !staff && req.body?.eventType !== 'SUBMITTED_FOR_REVIEW') return res.sendStatus(403);
      next();
    } catch {
      return res.sendStatus(503);
    }
  });

  app.get('/api/push/vapid-public-key', (_req, res) => {
    res.json({ ok: true, publicKey: pushService.publicKey });
  });

  app.get('/api/push/status', async (req, res, next) => {
    try {
      const profileId = String(req.query.profileId || '').trim();
      const endpoint = String(req.query.endpoint || '').trim();
      if (!profileId) {
        return res.status(400).json({ ok: false, error: 'Не указан profileId' });
      }
      return res.json({ ok: true, ...await pushService.getStatus(profileId, endpoint || undefined) });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/push/subscribe', async (req, res, next) => {
    try {
      const { profileId, deviceLabel, subscription, categories } = req.body ?? {};
      const result = await pushService.upsertSubscription({
        profileId,
        deviceLabel,
        subscription,
        categories,
      });
      if (!result.ok) {
        return res.status(result.status).json({ ok: false, error: result.error });
      }
      return res.json(result);
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/push/unsubscribe', async (req, res, next) => {
    try {
      const { profileId, endpoint, subscriptionId } = req.body ?? {};
      const result = await pushService.unsubscribeDevice({ profileId, endpoint, subscriptionId });
      if (!result.ok) {
        return res.status(400).json(result);
      }
      return res.json(result);
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/push/test', async (req, res, next) => {
    try {
      const { profileId, endpoint } = req.body ?? {};
      if (!profileId) {
        return res.status(400).json({ ok: false, error: 'Не указан profileId' });
      }
      const result = await pushService.sendTestNotification(String(profileId), endpoint ? String(endpoint) : undefined);
      if (!result.ok) {
        return res.status(400).json(result);
      }
      return res.json({ ok: true, status: 'Отправлено в службу доставки' });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/push/sync-tasks', async (req, res, next) => {
    try {
      const tasks = Array.isArray(req.body?.tasks) ? req.body.tasks : [];
      await pushService.syncTrackedTasks(tasks);
      return res.json({ ok: true, tracked: tasks.length });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/push/events', async (req, res, next) => {
    try {
      const { taskId, eventType, recipientProfileIds, title, body, version } = req.body ?? {};
      if (!taskId || !eventType || !Array.isArray(recipientProfileIds)) {
        return res.status(400).json({ ok: false, error: 'Некорректное событие уведомления' });
      }
      const result = await pushService.dispatchTaskEvent({
        taskId: String(taskId),
        eventType,
        recipientProfileIds: recipientProfileIds.map(String),
        title: String(title || 'АВАНПОСТ'),
        body: String(body || ''),
        version: version ?? 1,
      });
      return res.json(result);
    } catch (error) {
      next(error);
    }
  });
  app.use('/api/push', ((_error, _req, res, _next) => {
    res.status(503).json({ ok: false, error: 'Не удалось сохранить уведомления. Повторите позже.' });
  }) as express.ErrorRequestHandler);
  const VK_ALLOWED_HOSTS = new Set([
    'vk.com',
    'www.vk.com',
    'm.vk.com',
    'vk.ru',
    'www.vk.ru',
    'm.vk.ru',
    'vkvideo.ru',
    'www.vkvideo.ru',
    'm.vkvideo.ru',
  ]);

  const decodeHtmlEntities = (raw: string): string => {
    return String(raw || '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/&quot;/g, '"')
      .replace(/&#0?39;|&apos;/g, "'")
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&nbsp;/g, ' ')
      .replace(/&#(\d+);/g, (_m, dec) => {
        const code = Number(dec);
        return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
      })
      .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
        const code = parseInt(hex, 16);
        return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
      });
  };

  const extractMetaTag = (html: string, attrName: string, attrValue: string): string => {
    const escaped = attrValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re1 = new RegExp(`<meta[^>]*${attrName}=["']${escaped}["'][^>]*content=["']([^"']*)["'][^>]*>`, 'i');
    const m1 = html.match(re1);
    if (m1?.[1]) return decodeHtmlEntities(m1[1]).trim();
    const re2 = new RegExp(`<meta[^>]*content=["']([^"']*)["'][^>]*${attrName}=["']${escaped}["'][^>]*>`, 'i');
    const m2 = html.match(re2);
    if (m2?.[1]) return decodeHtmlEntities(m2[1]).trim();
    return '';
  };

  app.get('/api/vk/video-meta', async (req, res) => {
    try {
      const rawUrl = String(req.query.url || '').trim();
      if (!rawUrl) {
        return res.status(400).json({ ok: false, error: 'Укажите ссылку на видео ВКонтакте.' });
      }
      let parsed: URL;
      try {
        parsed = new URL(rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`);
      } catch {
        return res.status(400).json({ ok: false, error: 'Некорректный формат ссылки.' });
      }
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return res.status(400).json({ ok: false, error: 'Поддерживаются только HTTPS-ссылки ВК.' });
      }
      if (parsed.username || parsed.password || parsed.port) {
        return res.status(400).json({ ok: false, error: 'Недопустимые параметры URL.' });
      }
      const host = parsed.hostname.toLowerCase();
      if (!VK_ALLOWED_HOSTS.has(host)) {
        return res.status(400).json({
          ok: false,
          error: 'Разрешены только ссылки с доменов vk.com, vk.ru и vkvideo.ru.',
        });
      }
      parsed.protocol = 'https:';

      const resp = await fetch(parsed.toString(), {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; AvanpostBot/1.0)',
          'Accept-Language': 'ru-RU,ru;q=0.9,en;q=0.5',
        },
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });

      const finalHost = new URL(resp.url || parsed.toString()).hostname.toLowerCase();
      if (!VK_ALLOWED_HOSTS.has(finalHost)) {
        return res.status(400).json({ ok: false, error: 'Перенаправление вело за пределы доменов ВК.' });
      }
      if (!resp.ok) {
        return res.status(502).json({
          ok: false,
          error: `ВКонтакте ограничил автоматическое чтение (HTTP ${resp.status}). Вставьте название и таймкоды вручную ниже.`,
        });
      }

      const rawHtml = await resp.text();
      const html = rawHtml.slice(0, 260_000);

      const ogTitle = extractMetaTag(html, 'property', 'og:title');
      const pageTitleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const title = (ogTitle || (pageTitleMatch ? decodeHtmlEntities(pageTitleMatch[1]).trim() : '')).replace(
        /\s*\|\s*(ВКонтакте|VK Видео|VK Video).*$/i,
        ''
      );

      const description =
        extractMetaTag(html, 'property', 'og:description') ||
        extractMetaTag(html, 'name', 'description') ||
        '';

      const durationRaw =
        extractMetaTag(html, 'property', 'video:duration') ||
        extractMetaTag(html, 'property', 'og:video:duration');
      const durationSec = Number.isFinite(Number(durationRaw)) && Number(durationRaw) > 0 ? Number(durationRaw) : null;

      const timecodeLines = description
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => /(?:^|\s)\d{1,2}:\d{2}(?::\d{2})?(?:\s|[-–—]|$)/.test(l));

      if (!title && !description) {
        return res.status(502).json({
          ok: false,
          error: 'ВК не вернул открытое описание для этой ссылки (возможно, видео в закрытой группе). Вставь таймкоды вручную.',
        });
      }

      return res.json({
        ok: true,
        title,
        description,
        timecodeLines,
        durationSec,
      });
    } catch (err) {
      return res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Не удалось загрузить метаданные видео ВК',
      });
    }
  });
  app.get('/api/health', (_req, res) => {
    const providers = getAvailableProviders();
    res.json({
      ok: true,
      hasGeminiKey: providers.gemini,
      revision: process.env.RENDER_GIT_COMMIT?.slice(0, 7),
      pushReady: pushService.ready(),
      pushStore: process.env.PUSH_REDIS_URL ? 'redis' : 'local',
      providers,
    });
  });

  app.post('/api/ai/generate', async (req, res) => {
    const { actorId, session, userApiKeys } = req.body ?? {};
    if (!actorId || !session) return res.status(401).json({ error: 'Войдите в профиль' });

    // Rate limiting check per actorId and per IP
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const actorLimit = checkRateLimit(`actor:${String(actorId)}`);
    if (!actorLimit.allowed) {
      return res.status(429).json({ error: actorLimit.reason });
    }
    const ipLimit = checkRateLimit(`ip:${clientIp}`);
    if (!ipLimit.allowed) {
      return res.status(429).json({ error: ipLimit.reason });
    }

    // Verify session with GAS server
    try {
      const verification = await fetch(process.env.VITE_ROSTER_URL || DEFAULT_ROSTER_URL, {
        method: 'POST',
        signal: AbortSignal.timeout(20000),
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'verify_session', actorId, session }),
      });
      const result = await verification.json();
      if (!verification.ok || !result.ok || result.verified !== true) {
        return res.status(401).json({ error: 'Штаб не подтвердил вход' });
      }
    } catch {
      return res.status(503).json({ error: 'Сервер Штаба временно недоступен' });
    }

    try {
      const cleanUserKeys: UserApiKeys = {
        gemini: typeof userApiKeys?.gemini === 'string' ? userApiKeys.gemini.trim() : undefined,
        groq: typeof userApiKeys?.groq === 'string' ? userApiKeys.groq.trim() : undefined,
        openrouter: typeof userApiKeys?.openrouter === 'string' ? userApiKeys.openrouter.trim() : undefined,
        mistral: typeof userApiKeys?.mistral === 'string' ? userApiKeys.mistral.trim() : undefined,
      };

      const providers = getAvailableProviders(cleanUserKeys);
      const {
        prompt,
        history = [],
        systemInstruction = '',
        model = 'gemini-4-hydrogen',
        provider = 'auto',
        imageDataUrl = '',
      } = req.body ?? {};

      // Body validations
      const userPrompt = String(prompt ?? '').slice(0, 5000).trim();
      const cleanSystemInstruction = String(systemInstruction ?? '').slice(0, 24000);
      const cleanHistory = Array.isArray(history)
        ? history.slice(-15).map((m: { role?: string; text?: string }) => ({
            role: m?.role === 'user' ? 'user' : 'assistant',
            text: String(m?.text ?? '').slice(0, 1500),
          }))
        : [];

      if (!userPrompt && !imageDataUrl) {
        return res.status(400).json({ error: 'Пустой запрос и нет изображения.' });
      }

      let validImageDataUrl = '';
      if (typeof imageDataUrl === 'string' && imageDataUrl.startsWith('data:image/')) {
        if (!/^data:image\/(jpeg|jpg|png|webp);base64,/.test(imageDataUrl)) {
          return res.status(400).json({ error: 'Неподдерживаемый формат изображения. Используйте JPEG, PNG или WebP.' });
        }
        if (imageDataUrl.length > 12 * 1024 * 1024) {
          return res.status(400).json({ error: 'Изображение слишком большое (максимум 8 МБ).' });
        }
        validImageDataUrl = imageDataUrl;
      }

      if (userPrompt.length > 5000 || cleanSystemInstruction.length > 4000) {
        return res.status(400).json({ error: 'Слишком длинный запрос.' });
      }
      if (cleanHistory.length > 30) {
        return res.status(400).json({ error: 'История сообщений слишком длинная.' });
      }

      const requestedProvider = (['auto', 'gemini', 'groq', 'openrouter', 'mistral'].includes(String(provider))
        ? String(provider)
        : 'auto') as AiProviderId;

      const order: Array<'gemini' | 'groq' | 'openrouter' | 'mistral'> =
        requestedProvider === 'auto'
          ? (['gemini', 'groq', 'openrouter', 'mistral'] as const).filter((p) => providers[p])
          : providers[requestedProvider]
          ? [requestedProvider]
          : [];

      if (order.length === 0) {
        const labelMap: Record<AiProviderId, string> = {
          auto: 'Ни один ИИ-ключ не задан (ни на сервере, ни локально)',
          gemini: 'Ключ Gemini не задан (ни локально, ни на сервере)',
          groq: 'Ключ Groq не задан (ни локально, ни на сервере)',
          openrouter: 'Ключ OpenRouter не задан (ни локально, ни на сервере)',
          mistral: 'Ключ Mistral не задан (ни локально, ни на сервере)',
        };
        return res.status(503).json({
          error: `${labelMap[requestedProvider]}. Укажите ключ в настройках чата ⚙ или воспользуйтесь кнопкой «ChatGPT».`,
        });
      }

      const hasImage = Boolean(validImageDataUrl);
      const errors: string[] = [];

      for (const activeProvider of order) {
        try {
          let rawText = '';
          let usedModel = '';
          const apiKey = getProviderApiKey(activeProvider, cleanUserKeys);

          if (!apiKey) {
            errors.push(`${activeProvider}: Ключ отсутствует`);
            continue;
          }

          if (activeProvider === 'gemini') {
            const selectedModel = ALLOWED_MODELS.has(String(model))
              ? String(model)
              : 'gemini-4-hydrogen';
            usedModel = selectedModel;

            const ai = new GoogleGenAI({
              apiKey,
              httpOptions: {
                headers: {
                  'User-Agent': 'aistudio-build',
                },
              },
            });

            const historyText = cleanHistory
              .map((m) => `${m.role === 'user' ? 'Пользователь' : 'Ассистент'}: ${m.text}`)
              .join('\n\n');

            const fullPrompt = historyText
              ? `Контекст последних сообщений:\n${historyText}\n\nТекущий запрос:\n${userPrompt || 'Напиши пост по прикреплённой фотографии в стиле ССО «Авангард» и подбери 5 треков.'}`
              : userPrompt || 'Напиши пост по прикреплённой фотографии в стиле ССО «Авангард» и подбери 5 треков.';

            const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
            if (hasImage) {
              const commaIdx = validImageDataUrl.indexOf(',');
              if (commaIdx > 0) {
                const meta = validImageDataUrl.slice(5, commaIdx);
                const mimeType = meta.split(';')[0] || 'image/jpeg';
                const data = validImageDataUrl.slice(commaIdx + 1);
                parts.push({ inlineData: { mimeType, data } });
              }
            }
            parts.push({ text: fullPrompt });

            const response = await ai.models.generateContent({
              model: selectedModel,
              contents: { parts },
              config: {
                systemInstruction: cleanSystemInstruction,
                abortSignal: AbortSignal.timeout(90000),
              },
            });
            rawText = (response.text ?? '').trim();
          } else if (activeProvider === 'groq') {
            usedModel = hasImage
              ? 'qwen/qwen3.8-27b'
              : 'openai/gpt-oss-120b';
            rawText = await callOpenAiCompatibleProvider({
              endpoint: 'https://api.groq.com/openai/v1/chat/completions',
              apiKey,
              model: usedModel,
              systemInstruction: cleanSystemInstruction,
              history: cleanHistory,
              userPrompt,
              imageDataUrl: hasImage ? validImageDataUrl : undefined,
            });
          } else if (activeProvider === 'openrouter') {
            usedModel = hasImage
              ? 'google/gemma-4-31b-it:free'
              : 'openrouter/free';
            rawText = await callOpenAiCompatibleProvider({
              endpoint: 'https://openrouter.ai/api/v1/chat/completions',
              apiKey,
              model: usedModel,
              systemInstruction: cleanSystemInstruction,
              history: cleanHistory,
              userPrompt,
              imageDataUrl: hasImage ? validImageDataUrl : undefined,
              extraHeaders: {
                'HTTP-Referer': process.env.APP_URL || 'https://avanpost.local',
                'X-Title': 'Avanpost Studio',
              },
            });
          } else if (activeProvider === 'mistral') {
            usedModel = 'mistral-small-latest';
            rawText = await callOpenAiCompatibleProvider({
              endpoint: 'https://api.mistral.ai/v1/chat/completions',
              apiKey,
              model: usedModel,
              systemInstruction: cleanSystemInstruction,
              history: cleanHistory,
              userPrompt,
              imageDataUrl: hasImage ? validImageDataUrl : undefined,
            });
          }

          const { postText, tracksText } = splitPostAndTracks(rawText);
          return res.json({
            text: rawText,
            postText,
            tracksText,
            model: usedModel,
            provider: activeProvider,
          });
        } catch (providerErr: unknown) {
          const pe = providerErr as ProviderError;
          const status = pe?.status;
          let type: string | undefined = pe?.type;

          // Gemini SDK throws ApiError whose message is the raw JSON error body
          if (activeProvider === 'gemini' && !type) {
            try {
              const parsed = JSON.parse(pe?.message ?? '{}') as {
                error?: { status?: string };
              };
              if (parsed?.error?.status) type = parsed.error.status;
            } catch {
              /* not JSON */
            }
          }

          if (!type) {
            const rawMessage = providerErr instanceof Error ? providerErr.message : String(providerErr);
            if (
              (providerErr instanceof Error && (providerErr.name === 'AbortError' || providerErr.name === 'TimeoutError')) ||
              /aborted|timed out/i.test(rawMessage)
            ) {
              type = 'TIMEOUT';
            }
          }

          const statusMap: Record<number, string> = {
            400: 'BAD_REQUEST',
            401: 'API_KEY_INVALID',
            402: 'PAYMENT_REQUIRED',
            403: 'PERMISSION_DENIED',
            404: 'NOT_FOUND',
            408: 'TIMEOUT',
            413: 'TOO_LARGE',
            429: 'RESOURCE_EXHAUSTED',
            500: 'INTERNAL',
            502: 'BAD_GATEWAY',
            503: 'UNAVAILABLE',
          };
          const label =
            type && statusMap[status ?? 0] === type
              ? type
              : statusMap[status ?? 0] ??
                type ??
                'UNKNOWN';

          const errMsg = providerErr instanceof Error ? providerErr.message : String(providerErr);
          const sanitizedErr = sanitizeErrorMessage(errMsg, cleanUserKeys);
          errors.push(`${activeProvider}: ${label}${status ? ` (${status})` : ''} — ${sanitizedErr}`);
          console.error(`AI provider ${activeProvider} error: ${label} (${status})`);
        }
      }

      return res.status(502).json({
        error: `Не удалось получить ответ от ИИ (${errors.join(' | ')}). Проверьте ключ в настройках или воспользуйтесь кнопкой «ChatGPT».`,
      });
    } catch (err: unknown) {
      console.error('AI error occurred');
      return res.status(500).json({ error: 'Ошибка обращения к серверу ИИ' });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== '.' && url[0] !== '/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const u = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (u.search ? '&' + u.search.slice(1) : '') + (u.hash || '');
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distPath, {
        setHeaders(res, file) {
          if (['sw.js', 'index.html', 'registerSW.js', 'manifest.webmanifest'].includes(path.basename(file))) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distPath, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Avanpost PWA server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
