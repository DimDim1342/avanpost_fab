import { VoiceInput } from './VoiceInput';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  History,
  ImagePlus,
  Layers,
  Music,
  Plus,
  RefreshCw,
  RotateCcw,
  Scissors,
  Send,
  Settings,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {

  DEFAULT_TRAINING_CONTEXT,

} from '../data/avanpostData';
import { fileToDataUrl } from '../lib/canvasEditor';
import { AiChatMessage, AiProviderId, AppSettings, SquadSong, UserProfile } from '../types';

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

const POST_TYPES = [
  'Мероприятие / выезд',
  'День рождения бойца',
  'Целина / стройка',
  'Спорт / конкурс / победа',
  'Пост-объявление / набор',
  'Спевка / гитара / традиция',
];

const TONE_OPTIONS = [
  { id: 'ЖИВО', label: 'Живо', prompt: 'Тёплый, живой студенческий тон ССО без канцелярита' },
  { id: 'ОФИЦИАЛЬНО', label: 'Официально', prompt: 'Уверенный, структурный и аккуратный официальный тон' },
  { id: 'ЮМОР', label: 'С юмором', prompt: 'Лёгкий добрый отрядный юмор и бодрая подача' },
] as const;

const QUICK_PRESETS = [
  {
    id: 'improve',
    label: 'Улучшить текст',
    hint: 'Убрать штампы и сделать живее',
    prompt: 'Улучши этот черновик поста, сделай его живым и структурированным:\n\n',
  },
  {
    id: 'ideas',
    label: 'Придумать идеи',
    hint: 'Темы рубрик и постов на неделю',
    prompt: 'Предложи 5 свежих идей постов для ССО «Авангард» на эту неделю с короткими тезисами.',
  },
  {
    id: 'bday',
    label: 'Поздравить бойца',
    hint: 'Тёплое поздравление с днём рождения',
    prompt: 'Напиши тёплое поздравление с днём рождения бойцу нашего отряда.',
  },
  {
    id: 'reel',
    label: 'Сценарий ролика',
    hint: 'Раскадровка для VK Клипа 25–35 с',
    prompt: 'Напиши короткий сценарий для VK Клипа на 25–35 секунд с раскадровкой.',
  },
];

interface ProviderStatusMap {
  gemini: boolean;
  groq: boolean;
  openrouter: boolean;
  mistral: boolean;
}

import { AiConnections, ChatProjects } from './AiConnections';

function isOldFailure(msg: Pick<AiChatMessage, 'role' | 'postText'>) {
  return msg.role === 'assistant' && /^(Ни один ИИ-ключ|Ключ .+ не задан|Не удалось получить ответ от ИИ|Ошибка обращения к серверу ИИ)/i.test(msg.postText);
}

export function AiChatScreen({
  profile, onBack,
  settings,
  messages: storedMessages,
  songs,
  isLiteMode,
  linkedTaskTitle,
  linkedTaskPrompt,
  pendingImageDataUrl,
  hasActiveDraft = false,
  onClearLinkedTask,
  onClearPendingImage,
  onUpdateSettings,
  onAddMessage,
  onClearMessages,
  onUpdateSongs,
  onApplyTextToCollage,
  syncingCloud,
  onRefreshCloud,
  onShowToast,
}: {
  profile: UserProfile;
  onBack: () => void;
  settings: AppSettings;
  messages: AiChatMessage[];
  songs: SquadSong[];
  isLiteMode: boolean;
  linkedTaskTitle?: string;
  linkedTaskPrompt?: string;
  pendingImageDataUrl?: string | null;
  hasActiveDraft?: boolean;
  onClearLinkedTask: () => void;
  onClearPendingImage: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onAddMessage: (msg: AiChatMessage) => void;
  onClearMessages: () => void;
  onUpdateSongs: (nextSongs: SquadSong[]) => void;
  onApplyTextToCollage?: (text: string, target: 'CURRENT' | 'NEW') => void;
  syncingCloud: boolean;
  onRefreshCloud: () => void;
  onShowToast: (msg: string) => void;
}) {
  const messages = storedMessages.filter(m => !isOldFailure(m));
  const [subMode, setSubMode] = useState<'HUB' | 'BUILDER' | 'CHAT' | 'HISTORY'>('HUB');
  const [promptInput, setPromptInput] = useState('');
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [failedRequest, setFailedRequest] = useState<{
    text: string;
    img?: string | null;
    reason: string;
  } | null>(null);
  const [collageTargetText, setCollageTargetText] = useState<string | null>(null);

  // Builder fields
  const [postType, setPostType] = useState(POST_TYPES[0]);
  const [toneId, setToneId] = useState<(typeof TONE_OPTIONS)[number]['id']>('ЖИВО');
  const [whatHappened, setWhatHappened] = useState('');
  const [whoParticipated, setWhoParticipated] = useState('');
  const [detailsOrResult, setDetailsOrResult] = useState('');

  // Modals & settings sub-tab (to avoid single giant wall of settings)
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [customApiKeys, setCustomApiKeys] = useState(loadCustomApiKeys);
  const [settingsTab, setSettingsTab] = useState<'MODEL' | 'SONGS'>('MODEL');
  const [showChatGptModal, setShowChatGptModal] = useState(false);
  const [health, setHealth] = useState<'loading' | 'ready' | 'offline'>('loading');
  const [attachedPhoto, setAttachedPhoto] = useState<string | null>(pendingImageDataUrl || null);
  const [providerStatus, setProviderStatus] = useState<ProviderStatusMap>({
    gemini: false,
    groq: false,
    openrouter: false,
    mistral: false,
  });
  const provider = settings.aiProvider || 'auto';
  const hasKey = (id: CustomApiKeyProvider) => Boolean(customApiKeys[id]?.trim() || providerStatus[id]);
  const anyKey = (Object.keys(providerStatus) as CustomApiKeyProvider[]).some(hasKey);
  const canGenerate = provider === 'auto' ? anyKey : hasKey(provider);
  const openKeys = () => {
    setSettingsTab('MODEL');
    setShowSettingsModal(true);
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
      const resp = await fetch('/api/health', { cache: 'no-store', signal: AbortSignal.timeout(9000) });
      const data = await resp.json();
      if (!resp.ok || !data?.providers) throw new Error();
      setProviderStatus(data.providers);
      setHealth('ready');
    } catch {
      setHealth('offline');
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

  const applyLinkedTaskToForm = () => {
    if (linkedTaskTitle && !whatHappened.trim()) {
      setWhatHappened(linkedTaskTitle);
    }
    if (linkedTaskPrompt) {
      setDetailsOrResult((prev) =>
        prev.trim() ? `${prev.trim()}\n${linkedTaskPrompt}` : linkedTaskPrompt
      );
      setPromptInput((prev) => (prev.trim() ? prev : linkedTaskPrompt));
    }
    setSubMode('BUILDER');
    onShowToast('Тезисы задачи подставлены');
  };

  const sendToAi = async (userText: string, imgData?: string | null, clearDrafts = true) => {
    const cleanPrompt = userText.trim();
    if (!cleanPrompt && !imgData) return;
    if (sending) return;
    if (!canGenerate) { openKeys(); return; }
    const prevPromptInput = promptInput;
    setFailedRequest(null);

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
    if (clearDrafts) {
      setPromptInput('');
      setAttachedPhoto(null);
      onClearPendingImage();
    }
    setSubMode('CHAT');
    setSending(true);

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 120000);
      const resp = await fetch('/api/ai/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          actorId: profile.profileId,
          session: profile.session,
          userApiKeys: provider === 'auto' ? customApiKeys : { [provider]: customApiKeys[provider] },

          prompt: cleanPrompt || 'Напиши пост по прикреплённому изображению в стиле ССО «Авангард».',
          history: messages.slice(-6).map((m) => ({
            role: m.role,
            text: m.rawText,
          })),
          systemInstruction,
          model: settings.geminiModel,
          provider: settings.aiProvider || 'auto',
          imageDataUrl: imgData || '',
        }),
      });
      clearTimeout(timeout);
      const json = await resp.json();
      if (!resp.ok || !(json.postText || json.text)?.trim() || isOldFailure({role:'assistant', postText: json.postText || json.text || ''})) {
        let errMsg = '';
        let status = 500;
        if (resp.status === 429) {
          errMsg = 'Слишком много запросов. Попробуй чуть позже.';
        } else if (resp.status === 401) {
          errMsg = 'Войди в профиль заново.';
        } else if (resp.status === 503) {
          refreshProviderHealth();
          errMsg = 'Сервис ИИ временно недоступен. Попробуй позже.';
        } else if (json.error) {
          errMsg = json.error;
          status = resp.status;
        } else {
          errMsg = 'Нет ответа от помощника. Проверь API-ключ или открой ChatGPT.';
        }
        setFailedRequest({ text: cleanPrompt, img: imgData, reason: errMsg });
        if (resp.status === 503) refreshProviderHealth();
        setPromptInput(prevPromptInput);
        onShowToast(errMsg);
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
      const errMsg = 'Превышено время ожидания или нет связи с сервером ИИ. Черновик сохранён.';
      setFailedRequest({ text: cleanPrompt, img: imgData, reason: errMsg });
      if (clearDrafts && prevPromptInput) setPromptInput(prevPromptInput);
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

  const handleOpenCollageWithPost = (postText: string) => {
    if (!onApplyTextToCollage) return;
    if (hasActiveDraft) {
      setCollageTargetText(postText);
    } else {
      onApplyTextToCollage(postText, 'NEW');
    }
  };

  return (
    <div className="flex flex-col min-h-[calc(100dvh-160px)] max-w-2xl w-full mx-auto bg-[#070B0D]">
      {/* Compact Header (zero cluttered pills/sub-tabs on main hub) */}
      <div className="border-b border-[#232F36] bg-[#0E1417] px-3.5 py-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex items-center gap-2">
            <button type="button" className="icon-action" aria-label={subMode === 'HUB' ? 'К созданию' : 'К помощнику'}
              onClick={() => subMode === 'HUB' ? onBack() : setSubMode('HUB')}>
              <ArrowLeft size={19} />
            </button>
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-white truncate">
                {subMode === 'BUILDER'
                  ? 'Написать пост'
                  : subMode === 'HISTORY'
                  ? 'Заготовки постов'
                  : subMode === 'CHAT'
                  ? 'Диалог'
                  : 'Помощник'}
              </p>
              {linkedTaskTitle && (
                <p className="text-[11px] font-bold text-[#0BFF11] truncate">{linkedTaskTitle}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setSubMode(subMode === 'HISTORY' ? 'HUB' : 'HISTORY')}
              className={`min-h-[38px] inline-flex items-center gap-1 rounded-xl border px-2.5 text-xs font-bold ${
                subMode === 'HISTORY'
                  ? 'border-[#0BFF11] bg-[#151D22] text-[#0BFF11]'
                  : 'border-[#232F36] bg-[#151D22] text-[#A7B5BC] hover:text-white'
              }`}
              title="История заготовок"
            >
              <History className="w-3.5 h-3.5" />
              <span className="tabular-nums">{messages.filter((m) => m.role === 'assistant').length}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                refreshProviderHealth();
                setShowSettingsModal(true);
              }}
              className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl border border-[#232F36] bg-[#151D22] text-[#A7B5BC] hover:text-[#0BFF11]"
              aria-label="Настройки ИИ и музыки"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Linked Task banner with explicit Apply / Reset */}
        {(linkedTaskTitle || linkedTaskPrompt) && (
          <div className="rounded-xl border border-[#01A824]/50 bg-[#151D22] px-3 py-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-[#0BFF11] truncate">
                Задача: {linkedTaskTitle || 'Без названия'}
              </p>
              {linkedTaskPrompt && (
                <p className="text-[11px] text-[#A7B5BC] truncate">{linkedTaskPrompt}</p>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={canGenerate ? applyLinkedTaskToForm : openKeys}
                className="rounded-lg bg-[#0BFF11] px-2.5 py-1 text-[11px] font-extrabold text-[#070B0D]"
              >
                {canGenerate ? "Применить" : "Подключить ИИ"}
              </button>
              <button
                type="button"
                onClick={onClearLinkedTask}
                className="rounded-lg border border-[#232F36] bg-[#0E1417] px-2 py-1 text-[11px] font-bold text-[#A7B5BC] hover:text-white"
              >
                Сбросить
              </button>
            </div>
          </div>
        )}
      </div>

      {!canGenerate && subMode !== 'HISTORY' && (
        <section className="p-4 space-y-4">
          <div className="space-y-2" role="status">
            <h2 className="screen-title">{anyKey ? 'Выбери подключённый сервис' : health === 'loading' ? 'Проверяем доступ…' : health === 'offline' ? 'Нет связи с помощником' : 'У тебя нет API-ключа'}</h2>
            <p className="text-sm text-[#A7B5BC]">Открой проект отряда в ChatGPT и напиши тему своими словами.</p>
          </div>
          <ChatProjects />
          <div className="border-t border-[#232F36] pt-4 space-y-3">
            <h3 className="font-bold">Хочешь писать здесь?</h3>
            <p className="text-sm text-[#A7B5BC]">Для встроенного помощника нужен API-ключ от одной нейросети.</p>
            <button className="action-main" onClick={openKeys}><KeyRound size={18}/>{anyKey ? 'Выбрать сервис' : 'Подключить API-ключ'}</button>
            {health === 'offline' && <button className="action-alt" onClick={refreshProviderHealth}>Проверить ещё раз</button>}
          </div>
        </section>
      )}
      {subMode === 'HUB' && messages.length > 0 && <div className="px-4 pt-3">
        <button className="action-alt" onClick={() => setSubMode('CHAT')}><History size={17}/>{canGenerate ? "Продолжить диалог" : "Посмотреть диалог"}</button>
      </div>}
      {/* MODE 0: Clean Hub (Stage 08 Screen 1) */}
      {canGenerate && subMode === 'HUB' && (
        <div className="flex-1 flex flex-col justify-between px-3.5 py-3.5 space-y-4">
          <div className="space-y-3">
            {/* 1 Main Action */}
            <button
              type="button"
              data-guide="ai-write-post"
              onClick={() => setSubMode('BUILDER')}
              className="w-full min-h-[68px] rounded-2xl border border-[#0BFF11] bg-[#0E1417] px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#151D22] transition"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#0BFF11] text-[#070B0D] flex items-center justify-center shrink-0">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-extrabold text-white">Написать пост</p>
                  <p className="text-xs text-[#A7B5BC]">
                    Короткая анкета по событию + 5 чистых треков
                  </p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[#0BFF11] shrink-0" />
            </button>

            {/* 4 Clean Presets */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold text-[#A7B5BC] px-0.5">Быстрые сценарии</p>
              <div className="rounded-2xl border border-[#232F36] bg-[#0E1417] divide-y divide-[#232F36]">
                {QUICK_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setPromptInput(p.prompt);
                      setSubMode('CHAT');
                    }}
                    className="w-full min-h-[50px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-[#151D22] first:rounded-t-2xl last:rounded-b-2xl transition"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white">{p.label}</p>
                      <p className="text-[11px] text-[#A7B5BC] truncate">{p.hint}</p>
                    </div>
                    <ArrowRight className="w-4 h-4 text-[#7D8C95] shrink-0" />
                  </button>
                ))}
              </div>
            </div>

            <button className="action-alt" onClick={() => setShowChatGptModal(true)}><ExternalLink size={16}/>Проекты ChatGPT</button>
          </div>

          {/* Direct free-form prompt bar at bottom */}
          <div className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-2.5 space-y-2">
            {effectiveImage && (
              <div className="flex items-center justify-between rounded-xl bg-[#151D22] px-2.5 py-1.5">
                <div className="flex items-center gap-2">
                  <img src={effectiveImage} alt="Превью" className="w-8 h-8 rounded object-cover" />
                  <span className="text-[11px] text-[#A7B5BC]">Фото прикреплено</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAttachedPhoto(null);
                    onClearPendingImage();
                  }}
                  className="p-1 text-[#A7B5BC] hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            <div className="flex items-end gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-[#232F36] bg-[#151D22] text-[#0BFF11] shrink-0"
                title="Прикрепить фото"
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
              <input
                type="text"
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (promptInput.trim() || effectiveImage)) {
                    sendToAi(promptInput, effectiveImage, true);
                  }
                }}
                placeholder="Твой вопрос…"
                className="flex-1 min-w-0 min-h-[44px] rounded-xl border border-[#232F36] bg-[#151D22] px-3 text-xs text-white outline-none focus:border-[#0BFF11]"
              />
              <VoiceInput notify={onShowToast} onText={text => setPromptInput(prev => [prev.trimEnd(), text].filter(Boolean).join(" "))}/>
              <button
                type="button"
                disabled={sending || (!promptInput.trim() && !effectiveImage)}
                onClick={() => sendToAi(promptInput, effectiveImage, true)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-[#0BFF11] text-[#070B0D] shrink-0 disabled:opacity-40"
                aria-label="Отправить"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODE 1: Clean 3-Field Post Composer (Stage 08 Screen 2) */}
      {canGenerate && subMode === 'BUILDER' && (
        <div className="flex-1 px-3.5 py-3.5 space-y-3">
          <div className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-4 space-y-3.5">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="post-event" className="text-sm font-bold">Что произошло? *</label>
                <VoiceInput notify={onShowToast} onText={text => setWhatHappened(prev => [prev.trimEnd(), text].filter(Boolean).join(' '))}/>
              </div>
              <textarea
                rows={2}
                id="post-event" value={whatHappened}
                onChange={(e) => setWhatHappened(e.target.value)}
                placeholder="Например: Провели открытую спевку с кандидатами в ПГУАС"
                className="w-full rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2.5 text-sm text-white outline-none focus:border-[#0BFF11]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#A7B5BC] mb-1">
                Какие факты и имена упомянуть?
              </label>
              <input
                type="text"
                value={whoParticipated}
                onChange={(e) => setWhoParticipated(e.target.value)}
                placeholder="Бойцы, комсостав, дата, цифра или яркий момент"
                className="w-full min-h-[44px] rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2.5 text-sm text-white outline-none focus:border-[#0BFF11]"
              />
            </div>

            <div className="grid grid-cols-1 @md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#A7B5BC] mb-1">Тон текста</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {TONE_OPTIONS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setToneId(t.id)}
                      className={`min-h-[42px] rounded-xl border px-2 text-xs font-bold transition ${
                        toneId === t.id
                          ? 'border-[#0BFF11] bg-[#151D22] text-[#0BFF11]'
                          : 'border-[#232F36] bg-[#070B0D] text-[#A7B5BC]'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#A7B5BC] mb-1">Рубрика</label>
                <select
                  value={postType}
                  onChange={(e) => setPostType(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-[#232F36] bg-[#151D22] px-3 text-xs text-white outline-none"
                >
                  {POST_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                disabled={sending || (!whatHappened.trim() && !detailsOrResult.trim() && !effectiveImage)}
                onClick={() => {
                  const toneMeta = TONE_OPTIONS.find((t) => t.id === toneId);
                  const combined = `Формат: ${postType}\nТон: ${toneMeta?.prompt || 'Живо'}\nПовод: ${whatHappened}\nФакты и участники: ${whoParticipated}${detailsOrResult ? `\nДетали: ${detailsOrResult}` : ''}`;
                  sendToAi(combined, effectiveImage, true);
                }}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#0BFF11] py-3 text-sm font-extrabold text-[#070B0D] disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4" />
                <span>Создать текст и 5 треков</span>
              </button>

              <button
                type="button"
                onClick={() => setShowChatGptModal(true)}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-[#232F36] bg-[#151D22] py-2.5 text-xs font-bold text-white hover:border-[#01A824]"
              >
                <ExternalLink className="w-3.5 h-3.5 text-[#0BFF11]" />
                <span>Открыть ChatGPT</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODE 2: Chat Stream */}
      {subMode === 'CHAT' && (
        <div className="flex-1 flex flex-col">
          <div className="flex-1 px-3 py-3 space-y-3">
            {messages.length === 0 && (
              <div className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 text-center space-y-2 my-3">
                <Sparkles className="w-6 h-6 text-[#0BFF11] mx-auto" />
                <p className="text-sm font-extrabold text-white">Диалог с помощником</p>
                <p className="text-xs text-[#A7B5BC] leading-relaxed">
                  Опишите событие своими словами или прикрепите фото — я подготовлю текст поста и 5 чистых треков.
                </p>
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
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[11px] font-bold text-[#0BFF11]">Готовый пост</span>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {onApplyTextToCollage && (
                          <button
                            type="button"
                            onClick={() => handleOpenCollageWithPost(msg.postText)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#232F36] bg-[#151D22] px-2.5 py-1.5 text-[11px] font-bold text-white hover:border-[#0BFF11]"
                          >
                            <Layers className="w-3 h-3 text-[#0BFF11]" />
                            <span>В коллаж</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => handleCopyPostOnly(msg)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#0BFF11] px-2.5 py-1.5 text-[11px] font-extrabold text-[#070B0D]"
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

                    {/* Quick edit chips */}
                    <div className="flex flex-wrap gap-1.5 pt-1 border-t border-[#232F36]/70">
                      <button
                        type="button"
                        disabled={sending}
                        onClick={() =>
                          sendToAi(
                            `Сократи этот пост примерно на 30%, сохранив живой смысл и факты:\n\n${msg.postText}`,
                            null,
                            false
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-[#232F36] bg-[#151D22] px-2.5 py-1.5 text-[11px] font-bold text-[#A7B5BC] hover:text-white"
                      >
                        <Scissors className="w-3 h-3 text-[#0BFF11]" />
                        <span>Короче</span>
                      </button>
                      <button
                        type="button"
                        disabled={sending}
                        onClick={() =>
                          sendToAi(
                            `Перепиши этот пост в более живом и свежем ключе без штампов:\n\n${msg.postText}`,
                            null,
                            false
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-[#232F36] bg-[#151D22] px-2.5 py-1.5 text-[11px] font-bold text-[#A7B5BC] hover:text-white"
                      >
                        <RotateCcw className="w-3 h-3 text-[#0BFF11]" />
                        <span>Переписать</span>
                      </button>
                    </div>
                  </div>

                  {/* Block 2: Music suggestions */}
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

            {failedRequest && !sending && (
              <div className="rounded-2xl border border-[#FF009D]/60 bg-[#151D22] p-3.5 flex items-center justify-between gap-3">
                <p className="text-xs text-[#A7B5BC] leading-snug">{failedRequest.reason}</p>
                <button
                  type="button"
                  onClick={() => sendToAi(failedRequest.text, failedRequest.img, false)}
                  className="shrink-0 rounded-xl bg-[#0BFF11] px-3 py-2 text-xs font-extrabold text-[#070B0D]"
                >
                  Повторить
                </button>
              </div>
            )}
          </div>

          {canGenerate && (
          <div className="sticky bottom-[var(--dock-gap,0px)] border-t border-[#232F36] bg-[#0E1417] p-2.5 space-y-2">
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
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-[#232F36] bg-[#151D22] text-[#0BFF11] shrink-0"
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
                placeholder="Уточни детали…"
                className="flex-1 min-w-0 min-h-[44px] max-h-24 rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2.5 text-sm text-white outline-none focus:border-[#0BFF11] resize-none"
              />

              <VoiceInput notify={onShowToast} onText={text => setPromptInput(prev => [prev.trimEnd(), text].filter(Boolean).join(" "))}/>
              <button
                type="button"
                disabled={sending || (!promptInput.trim() && !effectiveImage)}
                onClick={() => sendToAi(promptInput, effectiveImage, true)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-[#0BFF11] text-[#070B0D] shrink-0 disabled:opacity-40"
                aria-label="Отправить"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>

            {messages.length > 0 && (
              <div className="flex items-center justify-between text-[11px]">
                <button
                  type="button"
                  onClick={() => setSubMode('BUILDER')}
                  className="font-bold text-[#0BFF11]"
                >
                  Новая анкета поста
                </button>
                <button
                  type="button"
                  onClick={onClearMessages}
                  className="font-semibold text-[#A7B5BC] hover:text-[#FF009D]"
                >
                  Очистить историю
                </button>
              </div>
            )}
          </div>)}
        </div>
      )}

      {/* MODE 3: Saved Drafts / History */}
      {subMode === 'HISTORY' && (
        <div className="flex-1 px-3.5 py-3.5 space-y-3">
          {messages.filter((m) => m.role === 'assistant' && m.postText).length === 0 ? (
            <div className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-8 text-center text-xs text-[#A7B5BC]">
              Здесь появятся готовые посты для быстрого копирования и отправки в коллаж.
            </div>
          ) : (
            <div className="space-y-2.5">
              {messages
                .filter((m) => m.role === 'assistant' && m.postText)
                .slice()
                .reverse()
                .map((m) => (
                  <div
                    key={m.id}
                    className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono text-[#A7B5BC]">
                        {new Date(m.createdAtMs).toLocaleString('ru-RU', {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {onApplyTextToCollage && (
                          <button
                            type="button"
                            onClick={() => handleOpenCollageWithPost(m.postText)}
                            className="rounded-lg border border-[#232F36] bg-[#151D22] px-2.5 py-1 text-[11px] font-bold text-white"
                          >
                            В коллаж
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleCopyPostOnly(m)}
                          className="rounded-lg bg-[#0BFF11] px-2.5 py-1 text-[11px] font-extrabold text-[#070B0D]"
                        >
                          {copiedId === m.id ? 'Скопировано' : 'Копировать'}
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-white whitespace-pre-wrap line-clamp-4">{m.postText}</p>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {/* Confirm Collage target modal */}
      {collageTargetText && onApplyTextToCollage && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 space-y-3.5">
            <h3 className="text-base font-extrabold text-white">Куда добавить подпись поста?</h3>
            <p className="text-xs text-[#A7B5BC] leading-relaxed">
              У вас уже открыт черновик коллажа. Можно обновить подпись в нём (прежний текст сохранится в истории) или начать новый коллаж.
            </p>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => {
                  const text = collageTargetText;
                  setCollageTargetText(null);
                  onApplyTextToCollage(text, 'CURRENT');
                }}
                className="w-full min-h-[44px] rounded-xl bg-[#0BFF11] py-2.5 text-xs font-extrabold text-[#070B0D]"
              >
                В текущий проект
              </button>
              <button
                type="button"
                onClick={() => {
                  const text = collageTargetText;
                  setCollageTargetText(null);
                  onApplyTextToCollage(text, 'NEW');
                }}
                className="w-full min-h-[44px] rounded-xl border border-[#232F36] bg-[#151D22] py-2.5 text-xs font-bold text-white"
              >
                Создать новый коллаж
              </button>
              <button
                type="button"
                onClick={() => setCollageTargetText(null)}
                className="w-full min-h-[40px] rounded-xl text-xs font-bold text-[#A7B5BC]"
              >
                Отмена
              </button>
            </div>
          </div>
        </div>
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
            <ChatProjects />
          </div>
        </div>
      )}

      {/* Gear Settings Modal: 2 compact tabs (Model/Style | Songs DB) */}
      {showSettingsModal && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-end @md:items-center justify-center p-0 @md:p-4">
          <div role="dialog" aria-modal="true" aria-label="Настройки ИИ" className="sheet-panel space-y-3.5">
            <div className="flex items-center justify-between sticky top-0 bg-[#0E1417] py-2 z-10">
              <h3 className="text-base font-extrabold text-white">Настройки ИИ</h3>
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className="icon-action" aria-label="Закрыть настройки"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setSettingsTab('MODEL')}
                className={`min-h-[40px] rounded-xl text-xs font-extrabold transition ${
                  settingsTab === 'MODEL'
                    ? 'bg-[#0BFF11] text-[#070B0D]'
                    : 'border border-[#232F36] bg-[#151D22] text-[#A7B5BC]'
                }`}
              >
                Подключение
              </button>
              <button
                type="button"
                onClick={() => setSettingsTab('SONGS')}
                className={`min-h-[40px] rounded-xl text-xs font-extrabold transition ${
                  settingsTab === 'SONGS'
                    ? 'bg-[#0BFF11] text-[#070B0D]'
                    : 'border border-[#232F36] bg-[#151D22] text-[#A7B5BC]'
                }`}
              >
                База песен ({songs.length})
              </button>
            </div>

            {settingsTab === 'MODEL' ? (
              <div className="space-y-3">
                <AiConnections keys={customApiKeys} server={providerStatus} selected={provider}
                  save={(aiProvider, keys) => {
                    setCustomApiKeys(keys);
                    persistCustomApiKeys(keys);
                    onUpdateSettings({ aiProvider });
                    if (aiProvider !== 'auto' || Object.values(keys).some(Boolean) || Object.values(providerStatus).some(Boolean)) setShowSettingsModal(false);
                  }} />
                <details className="menu-group">
                  <summary className="menu-row">Стиль постов и другие настройки</summary>
                  <div className="p-3 space-y-3">
                  <h4 className="text-sm font-bold">Модель Gemini</h4>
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

                <label className="flex items-center justify-between rounded-xl border border-[#232F36] bg-[#151D22] p-3 cursor-pointer">
                  <div>
                    <p className="text-xs font-bold text-white">Ценз музыки и текста</p>
                    <p className="text-[11px] text-[#A7B5BC]">Без мата, алкоголя и запретных тем</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.topicGuardEnabled}
                    onChange={(e) => onUpdateSettings({ topicGuardEnabled: e.target.checked })}
                    className="w-4 h-4 accent-[#0BFF11]"
                  />
                </label>

                <label className="flex items-center justify-between rounded-xl border border-[#232F36] bg-[#151D22] p-3 cursor-pointer">
                  <div>
                    <p className="text-xs font-bold text-white">Всегда показывать все инструменты</p>
                    <p className="text-[11px] text-[#A7B5BC]">Снимает режим новичка в редакторе</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(settings.alwaysShowAllTools)}
                    onChange={(e) =>
                      onUpdateSettings({
                        alwaysShowAllTools: e.target.checked,
                        isLiteMode: !e.target.checked && settings.isLiteMode,
                      })
                    }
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
                    rows={3}
                    value={settings.customTrainingContext}
                    onChange={(e) => onUpdateSettings({ customTrainingContext: e.target.value })}
                    className="w-full rounded-xl border border-[#232F36] bg-[#151D22] p-2.5 text-xs text-white outline-none focus:border-[#0BFF11]"
                  />
                </div>
                  </div>
                </details>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-[#A7B5BC]">
                    {isPrivileged && profile.gasUrl
                      ? 'Синхронизация со Штабом активна'
                      : 'Локальная база отряда'}
                  </span>
                  <button
                    type="button"
                    onClick={onRefreshCloud}
                    disabled={syncingCloud}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#232F36] bg-[#151D22] px-2.5 py-1.5 text-[11px] font-bold text-[#0BFF11] disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3 h-3 ${syncingCloud ? 'animate-spin' : ''}`} />
                    <span>Обновить</span>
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

                <div className="max-h-56 overflow-y-auto space-y-1.5">
                  {songs.map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate">
                          {s.artist} — {s.title}
                        </p>
                        <p className="text-[11px] text-[#A7B5BC] truncate">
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
            )}
          </div>
        </div>
      )}


    </div>
  );
}
