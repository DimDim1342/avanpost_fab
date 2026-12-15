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

  app.get('/api/health', (_req, res) => {
    const providers = getAvailableProviders();
    res.json({
      ok: true,
      hasGeminiKey: providers.gemini,
      providers,
    });
  });

  app.post('/api/ai/generate', async (req, res) => {
    const { actorId, session } = req.body ?? {};
    if (!actorId || !session) return res.status(401).json({ error: 'Войдите в профиль' });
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
    app.use(express.static(distPath, {
      setHeaders(res, file) {
        if (['sw.js', 'index.html', 'registerSW.js', 'manifest.webmanifest'].includes(path.basename(file))) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    }));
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
