import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createPushService } from './server/pushService.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_MODELS = new Set(['gemini-4-hydrogen', 'gemini-3.5-flash-lite']);
type AiProviderId = 'auto' | 'gemini' | 'groq' | 'openrouter' | 'mistral';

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

function getAvailableProviders() {
  return {
    gemini: Boolean(process.env.GEMINI_API_KEY?.trim()),
    groq: Boolean(process.env.GROQ_API_KEY?.trim()),
    openrouter: Boolean(process.env.OPENROUTER_API_KEY?.trim()),
    mistral: Boolean(process.env.MISTRAL_API_KEY?.trim()),
  };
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
    error?: { message?: string } | string;
  };

  if (!resp.ok) {
    const errMsg =
      typeof json?.error === 'string'
        ? json.error
        : json?.error?.message || `HTTP ${resp.status}`;
    throw new Error(errMsg);
  }

  return (json.choices?.[0]?.message?.content ?? '').trim();
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  const pushService = createPushService(__dirname);
  const deadlineTimer = setInterval(() => {
    pushService.runDeadlineTick().catch((err) => {
      console.error('Deadline scheduler tick error:', err);
    });
  }, 5 * 60 * 1000);
  deadlineTimer.unref();

  app.get('/api/health', (_req, res) => {
    const providers = getAvailableProviders();
    res.json({
      ok: true,
      hasGeminiKey: providers.gemini,
      providers,
      pushReady: Boolean(pushService.publicKey),
    });
  });

  app.get('/api/push/vapid-public-key', (_req, res) => {
    res.json({ ok: true, publicKey: pushService.publicKey });
  });

  app.get('/api/push/status', (req, res) => {
    const profileId = String(req.query.profileId || '').trim();
    const endpoint = String(req.query.endpoint || '').trim();
    if (!profileId) {
      return res.status(400).json({ ok: false, error: 'Не указан profileId' });
    }
    return res.json({ ok: true, ...pushService.getStatus(profileId, endpoint || undefined) });
  });

  app.post('/api/push/subscribe', (req, res) => {
    const { profileId, deviceLabel, subscription, categories } = req.body ?? {};
    const result = pushService.upsertSubscription({
      profileId,
      deviceLabel,
      subscription,
      categories,
    });
    if (!result.ok) {
      return res.status(result.status).json({ ok: false, error: result.error });
    }
    return res.json(result);
  });

  app.post('/api/push/unsubscribe', (req, res) => {
    const { profileId, endpoint, subscriptionId } = req.body ?? {};
    const result = pushService.unsubscribeDevice({ profileId, endpoint, subscriptionId });
    if (!result.ok) {
      return res.status(400).json(result);
    }
    return res.json(result);
  });

  app.post('/api/push/test', async (req, res) => {
    const { profileId, endpoint } = req.body ?? {};
    if (!profileId) {
      return res.status(400).json({ ok: false, error: 'Не указан profileId' });
    }
    const result = await pushService.sendTestNotification(String(profileId), endpoint ? String(endpoint) : undefined);
    if (!result.ok) {
      return res.status(400).json(result);
    }
    return res.json({ ok: true, status: 'Отправлено в службу доставки' });
  });

  app.post('/api/push/sync-tasks', (req, res) => {
    const tasks = Array.isArray(req.body?.tasks) ? req.body.tasks : [];
    pushService.syncTrackedTasks(tasks);
    return res.json({ ok: true, tracked: tasks.length });
  });

  app.post('/api/push/events', async (req, res) => {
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
  });

  // Fetch public VK video metadata (title, description, timecode lines) without requiring VK API keys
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
        redirect: 'follow',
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

  // Load AI Studio preview/export routes only when present in workspace (stripped from clean ZIP/GitHub exports)
  const studioRoutesPath = path.join(__dirname, 'server', 'studioRoutes.ts');
  if (fs.existsSync(studioRoutesPath)) {
    try {
      const studioMod = await import('./server/studioRoutes.ts');
      if (typeof studioMod.registerStudioRoutes === 'function') {
        studioMod.registerStudioRoutes(app, __dirname);
      }
    } catch (err) {
      console.warn('Studio routes skipped:', err);
    }
  }

  app.post('/api/ai/generate', async (req, res) => {
    try {
      const providers = getAvailableProviders();
      const {
        prompt,
        history = [],
        systemInstruction = '',
        model = 'gemini-4-hydrogen',
        provider = 'auto',
        imageDataUrl = '',
      } = req.body ?? {};

      const userPrompt = String(prompt ?? '').trim();
      if (!userPrompt && !imageDataUrl) {
        return res.status(400).json({ error: 'Пустой запрос и нет изображения.' });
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
          auto: 'Ни один ИИ-ключ не добавлен на сервере',
          gemini: 'GEMINI_API_KEY не задан на сервере',
          groq: 'GROQ_API_KEY не задан на сервере',
          openrouter: 'OPENROUTER_API_KEY не задан на сервере',
          mistral: 'MISTRAL_API_KEY не задан на сервере',
        };
        return res.status(503).json({
          error: `${labelMap[requestedProvider]}. Добавьте ключ в Secrets / .env сервера или воспользуйтесь кнопкой «ChatGPT» без ключа.`,
        });
      }

      const hasImage = typeof imageDataUrl === 'string' && imageDataUrl.startsWith('data:image/');
      const errors: string[] = [];

      for (const activeProvider of order) {
        try {
          let rawText = '';
          let usedModel = '';

          if (activeProvider === 'gemini') {
            const apiKey = process.env.GEMINI_API_KEY!;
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

            const historyText =
              Array.isArray(history) && history.length > 0
                ? history
                    .slice(-6)
                    .map((m: { role?: string; text?: string }) =>
                      `${m.role === 'user' ? 'Пользователь' : 'Ассистент'}: ${String(m.text ?? '').slice(0, 1200)}`
                    )
                    .join('\n\n')
                : '';

            const fullPrompt = historyText
              ? `Контекст последних сообщений:\n${historyText}\n\nТекущий запрос:\n${userPrompt || 'Напиши пост по прикреплённой фотографии в стиле ССО «Авангард» и подбери 5 треков.'}`
              : userPrompt || 'Напиши пост по прикреплённой фотографии в стиле ССО «Авангард» и подбери 5 треков.';

            const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
            if (hasImage) {
              const commaIdx = imageDataUrl.indexOf(',');
              if (commaIdx > 0) {
                const meta = imageDataUrl.slice(5, commaIdx);
                const mimeType = meta.split(';')[0] || 'image/jpeg';
                const data = imageDataUrl.slice(commaIdx + 1);
                parts.push({ inlineData: { mimeType, data } });
              }
            }
            parts.push({ text: fullPrompt });

            const response = await ai.models.generateContent({
              model: selectedModel,
              contents: { parts },
              config: {
                systemInstruction: String(systemInstruction || ''),
              },
            });
            rawText = (response.text ?? '').trim();
          } else if (activeProvider === 'groq') {
            usedModel = hasImage
              ? 'meta-llama/llama-4-scout-17b-16e-instruct'
              : 'llama-3.3-70b-versatile';
            rawText = await callOpenAiCompatibleProvider({
              endpoint: 'https://api.groq.com/openai/v1/chat/completions',
              apiKey: process.env.GROQ_API_KEY!,
              model: usedModel,
              systemInstruction: String(systemInstruction || ''),
              history: Array.isArray(history) ? history : [],
              userPrompt,
              imageDataUrl: hasImage ? imageDataUrl : undefined,
            });
          } else if (activeProvider === 'openrouter') {
            usedModel = hasImage
              ? 'google/gemma-3-27b-it:free'
              : 'meta-llama/llama-3.3-70b-instruct:free';
            rawText = await callOpenAiCompatibleProvider({
              endpoint: 'https://openrouter.ai/api/v1/chat/completions',
              apiKey: process.env.OPENROUTER_API_KEY!,
              model: usedModel,
              systemInstruction: String(systemInstruction || ''),
              history: Array.isArray(history) ? history : [],
              userPrompt,
              imageDataUrl: hasImage ? imageDataUrl : undefined,
              extraHeaders: {
                'HTTP-Referer': process.env.APP_URL || 'https://avanpost.local',
                'X-Title': 'Avanpost Studio',
              },
            });
          } else if (activeProvider === 'mistral') {
            usedModel = hasImage ? 'pixtral-12b-2409' : 'mistral-small-latest';
            rawText = await callOpenAiCompatibleProvider({
              endpoint: 'https://api.mistral.ai/v1/chat/completions',
              apiKey: process.env.MISTRAL_API_KEY!,
              model: usedModel,
              systemInstruction: String(systemInstruction || ''),
              history: Array.isArray(history) ? history : [],
              userPrompt,
              imageDataUrl: hasImage ? imageDataUrl : undefined,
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
          const errMsg = providerErr instanceof Error ? providerErr.message : String(providerErr);
          errors.push(`${activeProvider}: ${errMsg}`);
          console.error(`AI provider ${activeProvider} failed:`, providerErr);
        }
      }

      return res.status(502).json({
        error: `Не удалось получить ответ от ИИ (${errors.join(' | ')}). Попробуйте другого провайдера в настройках или кнопку «ChatGPT».`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Ошибка обращения к серверу ИИ';
      console.error('AI error:', err);
      return res.status(500).json({ error: msg });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    // Serve a clean no-WebSocket @vite/client shim when HMR is disabled so Vite 8 never opens a failing WS in iframe preview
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
    app.use(express.static(distPath));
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
