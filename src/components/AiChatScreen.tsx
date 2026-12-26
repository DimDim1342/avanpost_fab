import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  HelpCircle,
  ImagePlus,
  KeyRound,
  Music,
  Plus,
  RefreshCw,
  Send,
  Settings,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  AVANPOST_PROMPTS,
  DEFAULT_TRAINING_CONTEXT,
  buildCombinedPromptRequest,
} from '../data/avanpostData';
import { fileToDataUrl } from '../lib/canvasEditor';
import { safeExternalUrl } from '../lib/safeUrl';
import { AiChatMessage, AiProviderId, AppSettings, SquadSong, UserProfile } from '../types';

const POST_TYPES = [
  'Мероприятие / выезд',
  'День рождения бойца',
  'Целина / стройка',
  'Спорт / конкурс / победа',
  'Пост-объявление / набор',
  'Спевка / гитара / традиция',
];

const CUSTOM_API_KEYS_STORAGE_KEY = 'avanpost_custom_api_keys_v1';

type CustomApiKeyProvider = Exclude<AiProviderId, 'auto'>;
type CustomApiKeysMap = Partial<Record<CustomApiKeyProvider, string>>;

function loadCustomApiKeys(): CustomApiKeysMap {
  try {
    const raw = localStorage.getItem(CUSTOM_API_KEYS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const out: CustomApiKeysMap = {};
    for (const p of ['gemini', 'groq', 'openrouter', 'mistral'] as const) {
      if (typeof parsed[p] === 'string' && parsed[p].trim()) {
        out[p] = parsed[p].trim();
      }
    }
    return out;
  } catch {
    return {};
  }
}

function persistCustomApiKeys(keys: CustomApiKeysMap): void {
  try {
    const clean: CustomApiKeysMap = {};
    for (const p of ['gemini', 'groq', 'openrouter', 'mistral'] as const) {
      const val = keys[p]?.trim();
      if (val) clean[p] = val;
    }
    if (Object.keys(clean).length === 0) {
      localStorage.removeItem(CUSTOM_API_KEYS_STORAGE_KEY);
    } else {
      localStorage.setItem(CUSTOM_API_KEYS_STORAGE_KEY, JSON.stringify(clean));
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

interface ProviderStatusMap {
  gemini: boolean;
  groq: boolean;
  openrouter: boolean;
  mistral: boolean;
}

const AI_PROVIDER_GUIDE: Array<{
  id: Exclude<AiProviderId, 'auto'>;
  name: string;
  badge: string;
  envName: string;
  url: string;
  pros: string;
  cons: string;
  steps: string[];
}> = [
  {
    id: 'gemini',
    name: 'Google Gemini (AI Studio)',
    badge: 'Лучший для фото',
    envName: 'GEMINI_API_KEY',
    url: 'https://aistudio.google.com/apikey',
    pros: 'Отлично понимает русский язык, живой стиль отряда и точно разбирает детали на прикреплённых фото.',
    cons: 'В РФ чаще всего требует VPN при создании ключа и на личном устройстве; на бесплатном тарифе есть лимит запросов в минуту.',
    steps: [
      'Откройте Google AI Studio (aistudio.google.com/apikey) под Google-аккаунтом.',
      'Нажмите «Create API key» → выберите любой проект → скопируйте ключ.',
      'Админ добавляет этот ключ на сервер в Settings → Secrets (или .env) как GEMINI_API_KEY.',
    ],
  },
  {
    id: 'groq',
    name: 'Groq (Llama 3.3 / Llama 4)',
    badge: 'Самый быстрый',
    envName: 'GROQ_API_KEY',
    url: 'https://console.groq.com/keys',
    pros: 'Отвечает за 0.5–1 секунду, щедрый бесплатный лимит (сотни/тысячи запросов в день без привязки карты).',
    cons: 'Англоцентричные модели — текст чуть суше, чем у Gemini; для входа в консоль часто нужен VPN.',
    steps: [
      'Зарегистрируйтесь на console.groq.com (через Google или GitHub).',
      'Перейдите в «API Keys» → «Create API Key».',
      'Админ добавляет ключ на сервер как GROQ_API_KEY.',
    ],
  },
  {
    id: 'openrouter',
    name: 'OpenRouter (:free модели)',
    badge: 'Много бесплатных моделей',
    envName: 'OPENROUTER_API_KEY',
    url: 'https://openrouter.ai/keys',
    pros: 'Один ключ даёт доступ сразу к Gemma 3, Llama 3.3 и Qwen с пометкой :free — не нужна банковская карта.',
    cons: 'Бесплатный лимит (~50–200 запросов/день), вечером бесплатные модели иногда отвечают медленнее из-за очереди.',
    steps: [
      'Зайдите на openrouter.ai и войдите через Google/GitHub.',
      'В разделе «Keys» создайте новый ключ (без пополнения баланса).',
      'Админ добавляет ключ на сервер как OPENROUTER_API_KEY.',
    ],
  },
  {
    id: 'mistral',
    name: 'Mistral AI (La Plateforme)',
    badge: 'Часто без VPN',
    envName: 'MISTRAL_API_KEY',
    url: 'https://console.mistral.ai/api-keys',
    pros: 'Хороший грамотный русский язык, поддерживает фото (Pixtral) и часто работает напрямую без VPN.',
    cons: 'Бесплатный тариф «Experiment» просит подтверждение номера телефона и имеет более строгий лимит запросов в секунду.',
    steps: [
      'Создайте аккаунт на console.mistral.ai и выберите бесплатный план «Experiment».',
      'В разделе «API keys» нажмите «Create new key».',
      'Админ добавляет ключ на сервер как MISTRAL_API_KEY.',
    ],
  },
];

export function AiChatScreen({
  profile,
  settings,
  messages,
  songs,
  isLiteMode,
  linkedTaskTitle,
  linkedTaskPrompt,
  pendingImageDataUrl,
  onClearLinkedTask,
  onClearPendingImage,
  onUpdateSettings,
  onAddMessage,
  onClearMessages,
  onUpdateSongs,
  syncingCloud,
  onRefreshCloud,
  onShowToast,
}: {
  profile: UserProfile;
  settings: AppSettings;
  messages: AiChatMessage[];
  songs: SquadSong[];
  isLiteMode: boolean;
  linkedTaskTitle?: string;
  linkedTaskPrompt?: string;
  pendingImageDataUrl?: string | null;
  onClearLinkedTask: () => void;
  onClearPendingImage: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onAddMessage: (msg: AiChatMessage) => void;
  onClearMessages: () => void;
  onUpdateSongs: (nextSongs: SquadSong[]) => void;
  syncingCloud: boolean;
  onRefreshCloud: () => void;
  onShowToast: (msg: string) => void;
}) {
  const [subMode, setSubMode] = useState<'CHAT' | 'BUILDER'>('CHAT');
  const [promptInput, setPromptInput] = useState(linkedTaskPrompt || '');
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Builder fields
  const [postType, setPostType] = useState(POST_TYPES[0]);
  const [whatHappened, setWhatHappened] = useState(linkedTaskTitle || '');
  const [whoParticipated, setWhoParticipated] = useState('');
  const [detailsOrResult, setDetailsOrResult] = useState(linkedTaskPrompt || '');

  // Modals
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showChatGptModal, setShowChatGptModal] = useState(false);
  const [showAiGuideModal, setShowAiGuideModal] = useState(false);
  const [attachedPhoto, setAttachedPhoto] = useState<string | null>(pendingImageDataUrl || null);
  const [providerStatus, setProviderStatus] = useState<ProviderStatusMap>({
    gemini: false,
    groq: false,
    openrouter: false,
    mistral: false,
  });
  const [customApiKeys, setCustomApiKeys] = useState<CustomApiKeysMap>(() => loadCustomApiKeys());
  const [keyInputProvider, setKeyInputProvider] = useState<CustomApiKeyProvider>('gemini');
  const [showCustomApiKey, setShowCustomApiKey] = useState(false);

  const activeKeyProvider: CustomApiKeyProvider =
    settings.aiProvider && settings.aiProvider !== 'auto'
      ? settings.aiProvider
      : keyInputProvider;

  const updateCustomApiKey = (provider: CustomApiKeyProvider, value: string) => {
    setCustomApiKeys((prev) => {
      const next: CustomApiKeysMap = { ...prev };
      if (value.trim()) next[provider] = value;
      else delete next[provider];
      persistCustomApiKeys(next);
      return next;
    });
  };

  const clearCustomApiKey = (provider: CustomApiKeyProvider) => {
    setCustomApiKeys((prev) => {
      const next: CustomApiKeysMap = { ...prev };
      delete next[provider];
      persistCustomApiKeys(next);
      return next;
    });
    onShowToast('Личный API-ключ удалён');
  };

  // Songs editor state inside Settings gear modal
  const [newSongArtist, setNewSongArtist] = useState('');
  const [newSongTitle, setNewSongTitle] = useState('');
  const [newSongMood, setNewSongMood] = useState('');
  const [newSongSquad, setNewSongSquad] = useState(true);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const effectiveImage = pendingImageDataUrl || attachedPhoto;

  const isPrivileged = profile.role === 'ADMIN' || profile.role === 'TRUSTED';

  const refreshProviderHealth = async () => {
    try {
      const resp = await fetch('/api/health', { cache: 'no-store' });
      if (resp.ok) {
        const data = await resp.json();
        if (data?.providers) {
          setProviderStatus(data.providers);
        }
      }
    } catch {
      // Offline
    }
  };

  useEffect(() => {
    refreshProviderHealth();
  }, []);

  const systemInstruction = useMemo(() => {
    const base = (settings.customTrainingContext || DEFAULT_TRAINING_CONTEXT).trim();
    const squadSongs = songs
      .filter((s) => s.isSquadSong)
      .map((s) => `- ${s.artist} — ${s.title} [Настроение: ${s.mood}; Смысл: ${s.lyricsHint}]`)
      .join('\n');
    const cleanExternal = songs
      .filter((s) => !s.isSquadSong)
      .map((s) => `- ${s.artist} — ${s.title} [Тема: ${s.mood}]`)
      .join('\n');
    const guardLine = settings.topicGuardEnabled
      ? '\nПРОВЕРКА ЧИСТОТЫ: Никакого мата, алкоголя, курения/наркотиков и темы смерти в тексте или треках.'
      : '';
    return `${base}${guardLine}\n\nБАЗА ОТРЯДНЫХ ПЕСЕН (выбери 2 подходящие по смыслу):\n${squadSongs}\n\nПРОВЕРЕННЫЕ ВНЕШНИЕ ПРИМЕРЫ (подбери 3 реальные чистые песни под смысл поста):\n${cleanExternal}`;
  }, [settings.customTrainingContext, settings.topicGuardEnabled, songs]);

  const sendToGemini = async (userText: string, imgData?: string | null) => {
    const cleanPrompt = userText.trim();
    if (!cleanPrompt && !imgData) return;

    const userMsg: AiChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      postText: cleanPrompt || 'Сделай пост по прикреплённому фото',
      tracksText: '',
      rawText: cleanPrompt || 'Сделай пост по прикреплённому фото',
      imageDataUrl: imgData || undefined,
      createdAtMs: Date.now(),
    };
    onAddMessage(userMsg);
    setPromptInput('');
    setAttachedPhoto(null);
    onClearPendingImage();
    setSubMode('CHAT');
    setSending(true);

    try {
      const nonEmptyUserKeys: CustomApiKeysMap = {};
      for (const p of ['gemini', 'groq', 'openrouter', 'mistral'] as const) {
        const val = customApiKeys[p]?.trim();
        if (val) nonEmptyUserKeys[p] = val;
      }

      const resp = await fetch('/api/ai/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actorId: profile.profileId,
          session: profile.session,
          prompt: cleanPrompt || 'Напиши пост по прикреплённому изображению в стиле ССО «Авангард».',
          history: messages.slice(-6).map((m) => ({
            role: m.role,
            text: m.rawText,
          })),
          systemInstruction,
          model: settings.geminiModel,
          provider: settings.aiProvider || 'auto',
          imageDataUrl: imgData || '',
          ...(Object.keys(nonEmptyUserKeys).length > 0 ? { userApiKeys: nonEmptyUserKeys } : {}),
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        onShowToast(json.error || 'Ошибка нейросети');
        onAddMessage({
          id: `err_${Date.now()}`,
          role: 'assistant',
          postText: json.error || 'Не удалось получить ответ от сервера ИИ.',
          tracksText: '',
          rawText: json.error || 'Ошибка',
          createdAtMs: Date.now(),
        });
        return;
      }

      onAddMessage({
        id: `a_${Date.now()}`,
        role: 'assistant',
        postText: json.postText || json.text || '',
        tracksText: json.tracksText || '',
        rawText: json.text || '',
        createdAtMs: Date.now(),
      });
    } catch {
      onShowToast('Нет связи с сервером ИИ');
    } finally {
      setSending(false);
    }
  };

  const handleCopyPostOnly = async (msg: AiChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.postText);
      setCopiedId(msg.id);
      onShowToast('Текст поста скопирован (без треков)');
      setTimeout(() => setCopiedId((prev) => (prev === msg.id ? null : prev)), 2000);
    } catch {
      onShowToast('Не удалось скопировать в буфер');
    }
  };

  const handleCopyPromptAndOpenChatGpt = async (targetUrl: string) => {
    const combined = buildCombinedPromptRequest({
      postType,
      whatHappened: whatHappened || linkedTaskTitle || promptInput,
      whoParticipated,
      detailsOrResult: detailsOrResult || linkedTaskPrompt || '',
      songs,
    });
    try {
      await navigator.clipboard.writeText(combined);
      onShowToast('Промт, конструктор и песни скопированы в буфер!');
    } catch {
      // Ignore clipboard restriction
    }
    const safeTargetUrl = safeExternalUrl(targetUrl);
    if (safeTargetUrl) {
      window.open(safeTargetUrl, '_blank', 'noopener,noreferrer');
    } else {
      onShowToast('Некорректная ссылка: открытие заблокировано');
    }
    setShowChatGptModal(false);
  };

  const handleAddSong = () => {
    if (!newSongArtist.trim() || !newSongTitle.trim()) return;
    const next: SquadSong[] = [
      {
        id: `song_${Date.now()}`,
        artist: newSongArtist.trim(),
        title: newSongTitle.trim(),
        category: newSongSquad ? 'Отрядная' : 'Тематическая',
        mood: newSongMood.trim() || 'Позитив, команда',
        tags: [],
        lyricsHint: newSongMood.trim() || 'Чистый трек для постов ССО',
        isSquadSong: newSongSquad,
      },
      ...songs,
    ];
    onUpdateSongs(next);
    setNewSongArtist('');
    setNewSongTitle('');
    setNewSongMood('');
    onShowToast('Песня добавлена в базу');
  };

  return (
    <div className="flex flex-col h-[calc(100dvh-124px)] bg-[#070B0D]">
      {/* Sticky Task & Mode Header */}
      <div className="sticky top-0 z-20 border-b border-[#232F36] bg-[#0E1417] px-3 py-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#0BFF11] shrink-0" />
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#A7B5BC]">
                Текущая тема
              </p>
              <p className="text-xs font-extrabold text-white truncate">
                {linkedTaskTitle || 'Свободный чат'}
              </p>
            </div>
            {linkedTaskTitle && (
              <button
                type="button"
                onClick={onClearLinkedTask}
                className="p-1 rounded-lg bg-[#151D22] text-[#A7B5BC] hover:text-white shrink-0"
                title="Сбросить задачу на свободный чат"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                refreshProviderHealth();
                setShowAiGuideModal(true);
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-[#232F36] bg-[#151D22] px-2.5 py-1.5 text-xs font-bold text-[#0BFF11] hover:border-[#01A824]"
              title="Где взять бесплатный API и какой ИИ лучше"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Гид ИИ</span>
            </button>

            <button
              type="button"
              onClick={() => setShowChatGptModal(true)}
              className="inline-flex items-center gap-1 rounded-xl border border-[#232F36] bg-[#151D22] px-2.5 py-1.5 text-xs font-bold text-white hover:border-[#01A824]"
            >
              <span>ChatGPT</span>
              <ExternalLink className="w-3 h-3 text-[#0BFF11]" />
            </button>

            <button
              type="button"
              onClick={() => {
                refreshProviderHealth();
                setShowSettingsModal(true);
              }}
              className="p-2 rounded-xl border border-[#232F36] bg-[#151D22] text-[#A7B5BC] hover:text-[#0BFF11]"
              aria-label="Настройки ИИ и музыки"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Sub-mode tabs */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setSubMode('CHAT')}
            className={`rounded-xl py-1.5 text-xs font-bold transition ${
              subMode === 'CHAT'
                ? 'bg-[#0BFF11] text-[#070B0D]'
                : 'border border-[#232F36] bg-[#151D22] text-[#A7B5BC]'
            }`}
          >
            Чат с ИИ
          </button>
          <button
            type="button"
            onClick={() => setSubMode('BUILDER')}
            className={`rounded-xl py-1.5 text-xs font-bold transition ${
              subMode === 'BUILDER'
                ? 'bg-[#0BFF11] text-[#070B0D]'
                : 'border border-[#232F36] bg-[#151D22] text-[#A7B5BC]'
            }`}
          >
            Конструктор поста
          </button>
        </div>
      </div>

      {subMode === 'BUILDER' ? (
        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-3">
          <div className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-4 space-y-3">
            <div>
              <label className="block text-xs font-bold text-[#A7B5BC] mb-1">Формат поста</label>
              <select
                value={postType}
                onChange={(e) => setPostType(e.target.value)}
                className="w-full rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2.5 text-sm text-white outline-none"
              >
                {POST_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#A7B5BC] mb-1">Что произошло / повод *</label>
              <textarea
                rows={2}
                value={whatHappened}
                onChange={(e) => setWhatHappened(e.target.value)}
                placeholder="Например: Провели открытую спевку с кандидатами в ПГУАС"
                className="w-full rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-sm text-white outline-none focus:border-[#0BFF11]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#A7B5BC] mb-1">Участники / именинник</label>
              <input
                type="text"
                value={whoParticipated}
                onChange={(e) => setWhoParticipated(e.target.value)}
                placeholder="Имена бойцов, комсостав или приглашённые"
                className="w-full rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-sm text-white outline-none focus:border-[#0BFF11]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#A7B5BC] mb-1">Живая деталь / итог</label>
              <textarea
                rows={2}
                value={detailsOrResult}
                onChange={(e) => setDetailsOrResult(e.target.value)}
                placeholder="Цифры, смешной момент, атмосфера, планы"
                className="w-full rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-sm text-white outline-none focus:border-[#0BFF11]"
              />
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                disabled={sending}
                onClick={() => {
                  const combined = `Формат: ${postType}\nПовод: ${whatHappened}\nУчастники: ${whoParticipated}\nДетали: ${detailsOrResult}`;
                  sendToGemini(combined, effectiveImage);
                }}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#0BFF11] py-3 text-sm font-extrabold text-[#070B0D] disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4" />
                <span>Написать пост и подобрать 5 песен</span>
              </button>

              <button
                type="button"
                onClick={() => setShowChatGptModal(true)}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[#232F36] bg-[#151D22] py-2.5 text-xs font-bold text-white hover:border-[#01A824]"
              >
                <ExternalLink className="w-3.5 h-3.5 text-[#0BFF11]" />
                <span>Скопировать промт и открыть ChatGPT</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Chat stream */}
          <div className="flex-1 overflow-y-auto px-3 py-3 space-y-3">
            {messages.length === 0 && (
              <div className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 text-center space-y-2.5 my-4">
                <Sparkles className="w-7 h-7 text-[#0BFF11] mx-auto" />
                <h3 className="text-sm font-extrabold text-white">Редактор ССО «Авангард»</h3>
                <p className="text-xs text-[#A7B5BC] leading-relaxed">
                  Опишите событие своими словами или прикрепите фото. Я напишу пост по стандарту отряда и отдельно подберу 2 отрядные + 3 подходящие по смыслу чистые песни.
                </p>
                {!isLiteMode && (
                  <p className="text-[11px] text-[#A7B5BC]">
                    Провайдер: <span className="text-white font-semibold">{settings.aiProvider || 'auto'}</span> • Модель: <span className="text-white font-semibold">{settings.geminiModel}</span>
                  </p>
                )}
                <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      refreshProviderHealth();
                      setShowAiGuideModal(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-1.5 text-xs font-bold text-[#0BFF11]"
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                    <span>Нет ключа? Инструкция и выбор ИИ</span>
                  </button>
                </div>
              </div>
            )}

            {messages.map((msg) =>
              msg.role === 'user' ? (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl border border-[#232F36] bg-[#151D22] px-3.5 py-2.5 space-y-2">
                    {msg.imageDataUrl && (
                      <img
                        src={msg.imageDataUrl}
                        alt="Прикреплённое фото"
                        className="w-40 h-40 object-cover rounded-xl border border-[#232F36]"
                      />
                    )}
                    <p className="text-xs text-white whitespace-pre-wrap leading-relaxed">
                      {msg.postText}
                    </p>
                  </div>
                </div>
              ) : (
                <div key={msg.id} className="space-y-2">
                  {/* Block 1: Post text ONLY */}
                  <div className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-[#0BFF11]">Готовый пост</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleCopyPostOnly(msg)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#0BFF11] px-2.5 py-1 text-[11px] font-extrabold text-[#070B0D]"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="w-3 h-3" />
                              <span>Скопировано</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Копировать</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-white whitespace-pre-wrap leading-relaxed select-text">
                      {msg.postText}
                    </p>
                  </div>

                  {/* Block 2: Music suggestions — selectable text, NO copy button */}
                  {msg.tracksText && (
                    <div className="rounded-2xl border border-[#232F36] bg-[#151D22] p-3.5 space-y-1.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#A7B5BC]">
                        <Music className="w-3.5 h-3.5 text-[#0BFF11]" />
                        <span>Подходящие треки (2 отрядные + 3 по теме)</span>
                      </div>
                      <p className="text-xs text-white whitespace-pre-wrap leading-relaxed select-text">
                        {msg.tracksText}
                      </p>
                    </div>
                  )}
                </div>
              )
            )}

            {sending && (
              <div className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-3.5 text-xs text-[#A7B5BC]">
                Пишу текст и подбираю чистые треки...
              </div>
            )}
          </div>

          {/* Input composer */}
          <div className="border-t border-[#232F36] bg-[#0E1417] p-2.5 space-y-2">
            {effectiveImage && (
              <div className="flex items-center justify-between rounded-xl border border-[#232F36] bg-[#151D22] p-2">
                <div className="flex items-center gap-2">
                  <img src={effectiveImage} alt="Превью" className="w-10 h-10 rounded-lg object-cover" />
                  <span className="text-xs text-[#A7B5BC]">Фото прикреплено для анализа ИИ</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAttachedPhoto(null);
                    onClearPendingImage();
                  }}
                  className="p-1.5 rounded-lg text-[#A7B5BC] hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            <div className="flex items-end gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="p-2.5 rounded-xl border border-[#232F36] bg-[#151D22] text-[#0BFF11] shrink-0"
                title="Прикрепить фото для ИИ"
              >
                <ImagePlus className="w-4 h-4" />
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const url = await fileToDataUrl(f, 1200);
                  setAttachedPhoto(url);
                  e.target.value = '';
                }}
                className="hidden"
              />

              <textarea
                rows={1}
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                placeholder="Опишите событие или правки..."
                className="flex-1 max-h-24 rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2.5 text-sm text-white outline-none focus:border-[#0BFF11] resize-none"
              />

              <button
                type="button"
                disabled={sending || (!promptInput.trim() && !effectiveImage)}
                onClick={() => sendToGemini(promptInput, effectiveImage)}
                className="p-2.5 rounded-xl bg-[#0BFF11] text-[#070B0D] shrink-0 disabled:opacity-40"
                aria-label="Отправить"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>

            {messages.length > 0 && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={onClearMessages}
                  className="text-[11px] font-semibold text-[#A7B5BC] hover:text-[#FF009D]"
                >
                  Очистить историю чата
                </button>
              </div>
            )}
          </div>
        </>
      )}

      {/* ChatGPT Choice Modal */}
      {showChatGptModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-white">Открыть в ChatGPT</h3>
              <button
                type="button"
                onClick={() => setShowChatGptModal(false)}
                className="p-1.5 rounded-lg bg-[#151D22] text-[#A7B5BC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#A7B5BC] leading-relaxed">
              Мы скопируем в буфер системный промт «Авангарда», данные из конструктора и список отрядных песен — вам останется только нажать «Вставить».
            </p>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => handleCopyPromptAndOpenChatGpt(AVANPOST_PROMPTS.CHATGPT_PROJECT_URL)}
                className="w-full flex items-center justify-between rounded-xl bg-[#0BFF11] px-4 py-3 text-xs font-extrabold text-[#070B0D]"
              >
                <span>Проект: Посты ССО «Авангард»</span>
                <ExternalLink className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  handleCopyPromptAndOpenChatGpt(AVANPOST_PROMPTS.BIRTHDAY_CHATGPT_CARDS_URL)
                }
                className="w-full flex items-center justify-between rounded-xl border border-[#232F36] bg-[#151D22] px-4 py-3 text-xs font-bold text-white"
              >
                <span>Проект: Открытки ко Дню рождения</span>
                <ExternalLink className="w-4 h-4 text-[#0BFF11]" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Gear Settings Modal: Model, Topic Guard, Training Context, songs.json */}
      {showSettingsModal && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-white">Настройки ИИ и музыки</h3>
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className="p-1.5 rounded-lg bg-[#151D22] text-[#A7B5BC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-[#A7B5BC]">Провайдер ИИ на сервере</label>
                <button
                  type="button"
                  onClick={() => setShowAiGuideModal(true)}
                  className="text-[11px] font-bold text-[#0BFF11]"
                >
                  Сравнить и получить ключ →
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  {
                    id: 'auto' as const,
                    label: 'Авто (первый рабочий)',
                    serverActive: Object.values(providerStatus).some(Boolean),
                    localActive: Object.values(customApiKeys).some((v) => Boolean(v?.trim())),
                  },
                  {
                    id: 'gemini' as const,
                    label: 'Google Gemini',
                    serverActive: providerStatus.gemini,
                    localActive: Boolean(customApiKeys.gemini?.trim()),
                  },
                  {
                    id: 'groq' as const,
                    label: 'Groq (Llama)',
                    serverActive: providerStatus.groq,
                    localActive: Boolean(customApiKeys.groq?.trim()),
                  },
                  {
                    id: 'openrouter' as const,
                    label: 'OpenRouter Free',
                    serverActive: providerStatus.openrouter,
                    localActive: Boolean(customApiKeys.openrouter?.trim()),
                  },
                  {
                    id: 'mistral' as const,
                    label: 'Mistral AI',
                    serverActive: providerStatus.mistral,
                    localActive: Boolean(customApiKeys.mistral?.trim()),
                  },
                ].map((p) => {
                  const selected = (settings.aiProvider || 'auto') === p.id;
                  const isActive = p.serverActive || p.localActive;
                  const dotTitle =
                    p.localActive && p.serverActive
                      ? 'Задан свой ключ и настроен на сервере'
                      : p.localActive
                      ? 'Задан свой ключ в браузере'
                      : p.serverActive
                      ? 'Настроен на сервере'
                      : 'Не задан';
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        onUpdateSettings({ aiProvider: p.id });
                        if (p.id !== 'auto') setKeyInputProvider(p.id);
                      }}
                      className={`rounded-xl py-2 px-2.5 text-left border ${
                        selected
                          ? 'border-[#0BFF11] bg-[#151D22] text-white'
                          : 'border-[#232F36] bg-[#070B0D] text-[#A7B5BC]'
                      } ${p.id === 'auto' ? 'col-span-2' : ''}`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold truncate">{p.label}</span>
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            isActive ? 'bg-[#0BFF11]' : 'bg-[#232F36]'
                          }`}
                          title={dotTitle}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Personal API key (stored strictly in localStorage) */}
            <div className="rounded-xl border border-[#232F36] bg-[#151D22] p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-[#0BFF11]" />
                  <label className="text-xs font-bold text-white">Свой API-ключ</label>
                </div>
                {customApiKeys[activeKeyProvider]?.trim() && (
                  <span className="text-[10px] font-bold text-[#0BFF11]">Сохранён локально</span>
                )}
              </div>

              {(settings.aiProvider || 'auto') === 'auto' && (
                <div className="grid grid-cols-4 gap-1">
                  {(
                    [
                      { id: 'gemini', label: 'Gemini' },
                      { id: 'groq', label: 'Groq' },
                      { id: 'openrouter', label: 'OpenR' },
                      { id: 'mistral', label: 'Mistral' },
                    ] as const
                  ).map((item) => {
                    const hasKey = Boolean(customApiKeys[item.id]?.trim());
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setKeyInputProvider(item.id)}
                        className={`rounded-lg py-1 px-1.5 text-[10px] font-bold border flex items-center justify-center gap-1 ${
                          keyInputProvider === item.id
                            ? 'border-[#0BFF11] bg-[#0E1417] text-white'
                            : 'border-[#232F36] bg-[#070B0D] text-[#A7B5BC]'
                        }`}
                      >
                        <span className="truncate">{item.label}</span>
                        {hasKey && <span className="w-1.5 h-1.5 rounded-full bg-[#0BFF11] shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex items-center gap-1.5">
                <div className="relative flex-1 min-w-0">
                  <input
                    type={showCustomApiKey ? 'text' : 'password'}
                    autoComplete="off"
                    spellCheck={false}
                    value={customApiKeys[activeKeyProvider] || ''}
                    onChange={(e) => updateCustomApiKey(activeKeyProvider, e.target.value)}
                    placeholder={`Ключ для ${
                      activeKeyProvider === 'gemini'
                        ? 'Gemini'
                        : activeKeyProvider === 'groq'
                        ? 'Groq'
                        : activeKeyProvider === 'openrouter'
                        ? 'OpenRouter'
                        : 'Mistral'
                    }...`}
                    className="w-full rounded-lg border border-[#232F36] bg-[#0E1417] pl-2.5 pr-9 py-2 text-xs font-mono text-white outline-none focus:border-[#0BFF11]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCustomApiKey((prev) => !prev)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#A7B5BC] hover:text-white"
                    aria-label={showCustomApiKey ? 'Скрыть ключ' : 'Показать ключ'}
                  >
                    {showCustomApiKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <button
                  type="button"
                  disabled={!customApiKeys[activeKeyProvider]?.trim()}
                  onClick={() => clearCustomApiKey(activeKeyProvider)}
                  className="shrink-0 rounded-lg border border-[#232F36] bg-[#0E1417] px-2.5 py-2 text-xs font-bold text-[#FF009D] disabled:opacity-40"
                >
                  Очистить
                </button>
              </div>

              <p className="text-[10px] text-[#A7B5BC] leading-relaxed">
                Хранится только в этом браузере. В Штаб и GitHub не отправляется.
              </p>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-[#A7B5BC]">Режим Gemini (если выбран Gemini)</label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'gemini-4-hydrogen' as const, label: 'Умный (точный)' },
                  { id: 'gemini-3.5-flash-lite' as const, label: 'Быстрый (лайт)' },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onUpdateSettings({ geminiModel: m.id })}
                    className={`rounded-xl py-2 px-2.5 text-xs font-bold border ${
                      settings.geminiModel === m.id
                        ? 'border-[#0BFF11] bg-[#151D22] text-[#0BFF11]'
                        : 'border-[#232F36] bg-[#070B0D] text-[#A7B5BC]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center justify-between rounded-xl border border-[#232F36] bg-[#151D22] p-3 cursor-pointer">
              <div>
                <p className="text-xs font-bold text-white">Ценз музыки и текста</p>
                <p className="text-[11px] text-[#A7B5BC]">
                  Без мата, алкоголя, курения и темы смерти
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.topicGuardEnabled}
                onChange={(e) => onUpdateSettings({ topicGuardEnabled: e.target.checked })}
                className="w-4 h-4 accent-[#0BFF11]"
              />
            </label>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-bold text-[#A7B5BC]">Системный стиль постов</label>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ customTrainingContext: DEFAULT_TRAINING_CONTEXT })}
                  className="text-[11px] font-bold text-[#0BFF11]"
                >
                  Сбросить
                </button>
              </div>
              <textarea
                rows={4}
                value={settings.customTrainingContext}
                onChange={(e) => onUpdateSettings({ customTrainingContext: e.target.value })}
                className="w-full rounded-xl border border-[#232F36] bg-[#151D22] p-2.5 text-xs text-white outline-none focus:border-[#0BFF11]"
              />
            </div>

            {/* Songs database manager */}
            <div className="border-t border-[#232F36] pt-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-extrabold text-white">
                    База песен отряда ({songs.length})
                  </h4>
                  {isPrivileged && profile.gasUrl && (
                    <span className="text-[10px] font-bold text-[#0BFF11]">Облако синхронизируется</span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={onRefreshCloud}
                  disabled={syncingCloud}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#232F36] bg-[#151D22] px-2.5 py-1.5 text-[11px] font-bold text-[#0BFF11] disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${syncingCloud ? 'animate-spin' : ''}`} />
                  <span>Обновить с сервера</span>
                </button>
              </div>

              <div className="rounded-xl border border-[#232F36] bg-[#151D22] p-3 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={newSongArtist}
                    onChange={(e) => setNewSongArtist(e.target.value)}
                    placeholder="Исполнитель"
                    className="rounded-lg border border-[#232F36] bg-[#0E1417] px-2.5 py-1.5 text-xs text-white outline-none"
                  />
                  <input
                    type="text"
                    value={newSongTitle}
                    onChange={(e) => setNewSongTitle(e.target.value)}
                    placeholder="Название песни"
                    className="rounded-lg border border-[#232F36] bg-[#0E1417] px-2.5 py-1.5 text-xs text-white outline-none"
                  />
                </div>
                <input
                  type="text"
                  value={newSongMood}
                  onChange={(e) => setNewSongMood(e.target.value)}
                  placeholder="Повод / тема (целина, костёр, спорт...)"
                  className="w-full rounded-lg border border-[#232F36] bg-[#0E1417] px-2.5 py-1.5 text-xs text-white outline-none"
                />
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-1.5 text-xs text-[#A7B5BC]">
                    <input
                      type="checkbox"
                      checked={newSongSquad}
                      onChange={(e) => setNewSongSquad(e.target.checked)}
                      className="accent-[#0BFF11]"
                    />
                    <span>Отрядная песня</span>
                  </label>
                  <button
                    type="button"
                    onClick={handleAddSong}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#0BFF11] px-3 py-1.5 text-xs font-extrabold text-[#070B0D]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Добавить</span>
                  </button>
                </div>
              </div>

              <div className="max-h-48 overflow-y-auto space-y-1.5">
                {songs.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">
                        {s.artist} — {s.title}
                      </p>
                      <p className="text-[10px] text-[#A7B5BC] truncate">
                        {s.isSquadSong ? 'Отрядная' : 'Внешняя'} • {s.mood}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onUpdateSongs(songs.filter((x) => x.id !== s.id))}
                      className="p-1 text-[#A7B5BC] hover:text-[#FF009D]"
                      aria-label="Удалить песню"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* AI Providers Comparison & Instructions Modal */}
      {showAiGuideModal && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold text-white">Бесплатные ИИ: инструкции и сравнение</h3>
                <p className="text-[11px] text-[#A7B5BC]">
                  Что выбрать для ССО «Авангард» и как получить бесплатный ключ
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAiGuideModal(false)}
                className="p-1.5 rounded-lg bg-[#151D22] text-[#A7B5BC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Zero-key option for squad fighters */}
            <div className="rounded-xl border border-[#01A824] bg-[#151D22] p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[#0BFF11]">Вариант 0 — вообще без API-ключа</span>
                <span className="rounded-lg bg-[#0BFF11] px-2 py-0.5 text-[10px] font-extrabold text-[#070B0D]">
                  Для всех бойцов
                </span>
              </div>
              <p className="text-xs text-[#A7B5BC] leading-relaxed">
                Если у вас нет своего API или сервер не настроен, просто нажмите кнопку <strong className="text-white">«ChatGPT»</strong> сверху: приложение само скопирует промт, стиль отряда, данные из конструктора и базу песен в буфер обмена — останется только вставить в готовый проект ChatGPT.
              </p>
              <button
                type="button"
                onClick={() => {
                  setShowAiGuideModal(false);
                  setShowChatGptModal(true);
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0BFF11] py-2 text-xs font-extrabold text-[#070B0D]"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Открыть проект ChatGPT</span>
              </button>
            </div>

            {/* Provider cards */}
            <div className="space-y-3">
              {AI_PROVIDER_GUIDE.map((item) => {
                const isActiveOnServer = providerStatus[item.id];
                const hasLocalKey = Boolean(customApiKeys[item.id]?.trim());
                const isActive = isActiveOnServer || hasLocalKey;
                const safeGuideUrl = safeExternalUrl(item.url);
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-[#232F36] bg-[#151D22] p-3.5 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-xs font-extrabold text-white">{item.name}</h4>
                          <span className="rounded-md border border-[#232F36] bg-[#0E1417] px-1.5 py-0.5 text-[10px] font-bold text-[#0BFF11]">
                            {item.badge}
                          </span>
                        </div>
                        <p className="text-[10px] font-mono text-[#A7B5BC] mt-0.5">
                          Переменная сервера: {item.envName}
                        </p>
                      </div>
                      <span
                        className={`rounded-lg px-2 py-0.5 text-[10px] font-bold shrink-0 ${
                          isActive
                            ? 'bg-[#01A824]/25 text-[#0BFF11]'
                            : 'bg-[#0E1417] text-[#A7B5BC]'
                        }`}
                      >
                        {hasLocalKey && !isActiveOnServer ? 'Свой ключ ✓' : isActive ? 'Активен ✓' : 'Не задан'}
                      </span>
                    </div>

                    <div className="space-y-1 text-xs leading-relaxed">
                      <p className="text-[#A7B5BC]">
                        <span className="text-[#0BFF11] font-bold">+ Плюсы: </span>
                        {item.pros}
                      </p>
                      <p className="text-[#A7B5BC]">
                        <span className="text-[#FF009D] font-bold">− Минусы: </span>
                        {item.cons}
                      </p>
                    </div>

                    <div className="rounded-lg border border-[#232F36] bg-[#0E1417] p-2.5 space-y-1">
                      <p className="text-[11px] font-bold text-white">Как получить бесплатный ключ:</p>
                      <ol className="list-decimal list-inside space-y-1 text-[11px] text-[#A7B5BC]">
                        {item.steps.map((step, i) => (
                          <li key={i}>{step}</li>
                        ))}
                      </ol>
                    </div>

                    {safeGuideUrl && (
                      <a
                        href={safeGuideUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0BFF11]"
                      >
                        <span>Открыть кабинет получения ключа</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
