import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  ExternalLink,
  Play,
  X,
} from 'lucide-react';
import { VIDEO_GUIDE_CHECKLIST, VIDEO_GUIDE_GROUPS } from '../data/videoGuideData';
import { VideoChapterItem, VideoGuideItem } from '../types';

const CHECKLIST_STORAGE_KEY = 'avanpost_guide_checklist_v1';

interface VkPlayer {
  seek(seconds: number): void;
  play(): void;
  getState(): string;
  on(event: 'timeupdate', callback: (data: { time: number }) => void): void;
  destroy(): void;
}

type VkApi = { VideoPlayer: (frame: HTMLIFrameElement) => VkPlayer };

let vkApiPromise: Promise<VkApi> | undefined;

function loadVkPlayerApi(): Promise<VkApi> {
  const getVk = () => (window as Window & { VK?: VkApi }).VK;
  const loadScript = (host: string) =>
    new Promise<VkApi>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = `https://${host}/js/api/videoplayer.js`;
      script.async = true;
      script.onload = () => {
        const api = getVk();
        if (api?.VideoPlayer) resolve(api);
        else reject(new Error('VK VideoPlayer API not initialized'));
      };
      script.onerror = () => reject(new Error(`Failed to load ${host} videoplayer.js`));
      document.head.appendChild(script);
    });

  const existing = getVk();
  if (existing?.VideoPlayer) return Promise.resolve(existing);

  vkApiPromise ??= loadScript('vk.ru')
    .catch(() => loadScript('vk.com'))
    .catch((err) => {
      vkApiPromise = undefined;
      throw err;
    });

  return vkApiPromise;
}

function appendVkTimestamp(embedUrl: string, timeSec: number, autoplay: boolean): string {
  try {
    const parsed = new URL(embedUrl);
    if (!parsed.searchParams.has('js_api')) {
      parsed.searchParams.set('js_api', '1');
    }
    if (timeSec > 0) {
      parsed.searchParams.set('t', String(timeSec));
    } else {
      parsed.searchParams.delete('t');
    }
    if (autoplay) {
      parsed.searchParams.set('autoplay', '1');
    }
    return parsed.toString();
  } catch {
    return embedUrl;
  }
}

export function VideoGuideModal({
  videoGuide,
  initialChapterSec,
  onOpenLinkedLesson,
  onClose,
  onShowToast,
}: {
  videoGuide: VideoGuideItem;
  initialChapterSec?: number;
  onOpenLinkedLesson?: (lessonId: string) => void;
  onClose: () => void;
  onShowToast: (msg: string) => void;
}) {
  const chapters = useMemo(
    () =>
      [...(videoGuide.chapters || [])].sort((a, b) => a.timeSec - b.timeSec),
    [videoGuide.chapters]
  );

  const initialIdx = useMemo(() => {
    if (typeof initialChapterSec !== 'number' || chapters.length === 0) return 0;
    let found = 0;
    for (let i = 0; i < chapters.length; i++) {
      if (chapters[i].timeSec <= initialChapterSec + 1) found = i;
    }
    return found;
  }, [chapters, initialChapterSec]);

  const [activeIndex, setActiveIndex] = useState(initialIdx);
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [showOverlayHud, setShowOverlayHud] = useState(true);
  const [showChecklist, setShowChecklist] = useState(false);
  const [fallbackTimeSec, setFallbackTimeSec] = useState<number>(initialChapterSec || 0);
  const [fallbackNonce, setFallbackNonce] = useState(0);
  const [checklistState, setChecklistState] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(CHECKLIST_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const playerRef = useRef<VkPlayer | null>(null);
  const chaptersRef = useRef<VideoChapterItem[]>(chapters);
  chaptersRef.current = chapters;

  // Bind VK VideoPlayer JS API for live timeupdate tracking
  useEffect(() => {
    let cancelled = false;
    const frame = iframeRef.current;
    if (!frame) return;

    loadVkPlayerApi()
      .then((api) => {
        if (cancelled || !iframeRef.current) return;
        const player = api.VideoPlayer(iframeRef.current);
        playerRef.current = player;
        player.on('timeupdate', ({ time }) => {
          const sec = Math.floor(Number(time) || 0);
          const list = chaptersRef.current;
          if (!list.length) return;
          let matched = 0;
          for (let i = 0; i < list.length; i++) {
            if (list[i].timeSec <= sec) matched = i;
          }
          setActiveIndex(matched);
        });
      })
      .catch(() => {
        // Safe fallback via iframe ?t= param when VK script blocked
      });

    return () => {
      cancelled = true;
      try {
        playerRef.current?.destroy();
      } catch {
        // ignore cleanup
      }
      playerRef.current = null;
    };
  }, [videoGuide.id, fallbackNonce]);

  const activeChapter = chapters[activeIndex] || chapters[0] || null;

  const filteredChapters = useMemo(() => {
    if (groupFilter === 'all') return chapters;
    return chapters.filter((ch) => ch.group === groupFilter);
  }, [chapters, groupFilter]);

  const availableGroups = useMemo(() => {
    const present = new Set(chapters.map((c) => c.group));
    return VIDEO_GUIDE_GROUPS.filter((g) => g.id === 'all' || present.has(g.id as VideoChapterItem['group']));
  }, [chapters]);

  const jumpToChapter = (idx: number) => {
    const target = chapters[idx];
    if (!target) return;
    setActiveIndex(idx);

    const player = playerRef.current;
    if (player) {
      try {
        player.seek(target.timeSec);
        player.play();
        return;
      } catch {
        // Fallback below
      }
    }
    setFallbackTimeSec(target.timeSec);
    setFallbackNonce((n) => n + 1);
  };

  const toggleChecklistItem = (id: string) => {
    setChecklistState((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      try {
        localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota
      }
      return next;
    });
  };

  const copyAllTimecodes = async () => {
    const text = chapters.map((ch) => `${ch.timeLabel} — ${ch.title}`).join('\n');
    try {
      await navigator.clipboard.writeText(`${videoGuide.title}\n\n${text}`);
      onShowToast('Таймкоды скопированы');
    } catch {
      onShowToast('Не удалось скопировать таймкоды');
    }
  };

  const iframeSrc = useMemo(
    () => appendVkTimestamp(videoGuide.vkEmbedUrl, fallbackTimeSec, fallbackNonce > 0),
    [videoGuide.vkEmbedUrl, fallbackTimeSec, fallbackNonce]
  );

  const completedChecklistCount = VIDEO_GUIDE_CHECKLIST.filter((c) => checklistState[c.id]).length;

  return (
    <div className="fixed inset-0 z-50 bg-[#070B0D]/95 backdrop-blur-md flex flex-col overflow-hidden @container">
      {/* Top Modal Bar */}
      <header className="shrink-0 border-b border-[#232F36] bg-[#0E1417] px-3 @md:px-5 py-2.5 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono text-[11px] font-bold text-[#0BFF11] tabular-nums">
              {videoGuide.durationLabel || 'Видео ВК'}
            </span>
            <span className="text-[11px] text-[#A7B5BC] tabular-nums">
              · {chapters.length} глав
            </span>
          </div>
          <h2 className="text-sm @md:text-base font-extrabold text-white truncate">
            {videoGuide.title}
          </h2>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowOverlayHud((v) => !v)}
            className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-[#232F36] bg-[#151D22] px-2.5 text-[11px] font-bold text-[#A7B5BC] hover:text-white"
            title="Показать или скрыть плашку темы поверх видео"
          >
            {showOverlayHud ? <Eye className="w-3.5 h-3.5 text-[#0BFF11]" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span className="hidden @md:inline">Плашка</span>
          </button>

          <a
            href={videoGuide.vkWatchUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-[#232F36] bg-[#151D22] px-2.5 text-[11px] font-bold text-[#0BFF11]"
            title="Открыть видео в ВК"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span className="hidden @md:inline">В ВК</span>
          </a>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-[#232F36] bg-[#151D22] text-white hover:border-[#0BFF11]"
            aria-label="Закрыть видеогайд"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Responsive Container: Stacked on Phone/Tablet Portrait, Theater Split on Tablet Landscape */}
      <div className="flex-1 overflow-y-auto @4xl:overflow-hidden p-3 @md:p-5">
        <div className="max-w-7xl mx-auto h-full grid grid-cols-1 @4xl:grid-cols-[1.35fr_1fr] gap-4 items-start">
          {/* LEFT PANE: Video Player + Floating Timecode HUD + Prev/Next + Active Chapter Details */}
          <div className="space-y-3 @4xl:overflow-y-auto @4xl:max-h-full @4xl:pr-1">
            {/* Video Frame Wrapper with Floating Bottom-Left Timecode Topic Overlay */}
            <div className="relative w-full aspect-video rounded-2xl overflow-hidden border border-[#232F36] bg-black shadow-2xl">
              <iframe
                key={`${videoGuide.id}_${fallbackNonce}`}
                ref={iframeRef}
                src={iframeSrc}
                title={videoGuide.title}
                allow="autoplay; encrypted-media; fullscreen; picture-in-picture; screen-wake-lock;"
                allowFullScreen
                className="w-full h-full border-0"
              />

              {/* Floating Bottom-Left Topic & Timecode Overlay Box */}
              {showOverlayHud && activeChapter && (
                <div className="pointer-events-none absolute bottom-11 left-2.5 @md:left-3 z-20 max-w-[85%] rounded-xl border border-[#0BFF11]/55 bg-[#070B0D]/88 backdrop-blur-md px-3 py-1.5 shadow-xl">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-mono text-[11px] font-extrabold text-[#0BFF11] tabular-nums">
                      Глава {activeChapter.number} · {activeChapter.timeLabel}
                    </span>
                    {activeChapter.legacyUiWarning && (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-amber-300">
                        <AlertTriangle className="w-2.5 h-2.5" />
                        <span>прежн. экран</span>
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-extrabold text-white truncate mt-0.5">
                    {activeChapter.title}
                  </p>
                </div>
              )}
            </div>

            {/* Chapter Step Controls: Prev Chapter · Indicator · Next Chapter */}
            {chapters.length > 0 && (
              <div className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-2.5 flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={activeIndex <= 0}
                  onClick={() => jumpToChapter(activeIndex - 1)}
                  className="min-h-[40px] inline-flex items-center gap-1 rounded-xl border border-[#232F36] bg-[#151D22] px-3 text-xs font-bold text-white hover:border-[#0BFF11] disabled:opacity-40"
                >
                  <ChevronLeft className="w-4 h-4 text-[#0BFF11]" />
                  <span>Пред. глава</span>
                </button>

                <div className="text-center min-w-0 px-1">
                  <p className="font-mono text-[11px] font-bold text-[#0BFF11] tabular-nums">
                    {activeChapter?.timeLabel || '00:00'} · {activeIndex + 1}/{chapters.length}
                  </p>
                  <p className="text-xs font-bold text-white truncate">
                    {activeChapter?.title || videoGuide.title}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={activeIndex >= chapters.length - 1}
                  onClick={() => jumpToChapter(activeIndex + 1)}
                  className="min-h-[40px] inline-flex items-center gap-1 rounded-xl border border-[#232F36] bg-[#151D22] px-3 text-xs font-bold text-white hover:border-[#0BFF11] disabled:opacity-40"
                >
                  <span>След. глава</span>
                  <ChevronRight className="w-4 h-4 text-[#0BFF11]" />
                </button>
              </div>
            )}

            {/* Active Chapter Summary & Action Card */}
            {activeChapter && (
              <div className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div className="min-w-0">
                    <span className="font-mono text-[11px] font-bold text-[#0BFF11] tabular-nums">
                      Глава {activeChapter.number} · {activeChapter.timeLabel}
                    </span>
                    <h3 className="text-sm font-extrabold text-white mt-0.5">
                      {activeChapter.title}
                    </h3>
                  </div>

                  {activeChapter.linkedLessonId && onOpenLinkedLesson && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenLinkedLesson(activeChapter.linkedLessonId!);
                      }}
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-[#0BFF11] px-3 py-1.5 text-xs font-extrabold text-[#070B0D] shrink-0"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Интерактивный урок</span>
                    </button>
                  )}
                </div>

                {activeChapter.legacyUiWarning && (
                  <div className="rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-2 flex items-center gap-2 text-[11px] text-amber-200">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-300" />
                    <span>
                      В этом фрагменте показана предыдущая версия интерфейса. Актуальные шаги — в интерактивном уроке.
                    </span>
                  </div>
                )}

                {activeChapter.summary && (
                  <p className="text-xs text-[#A7B5BC] leading-relaxed">{activeChapter.summary}</p>
                )}

                {activeChapter.points && activeChapter.points.length > 0 && (
                  <ul className="space-y-1.5 pt-1">
                    {activeChapter.points.map((pt, idx) => (
                      <li key={idx} className="flex items-start gap-2 text-xs text-white leading-snug">
                        <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#0BFF11] shrink-0" />
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                )}

                {activeChapter.rule && (
                  <div className="rounded-xl border border-[#01A824]/60 bg-[#01A824]/10 p-3 text-xs text-white">
                    <span className="font-extrabold text-[#0BFF11]">Важно: </span>
                    {activeChapter.rule}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* RIGHT PANE: Timecodes Catalog + Beginner Checklist */}
          <div className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-3.5 space-y-3 flex flex-col @4xl:max-h-full">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h3 className="text-sm font-extrabold text-white">Тайм-коды видео</h3>
                <p className="text-[11px] text-[#A7B5BC]">Нажми на главу для перемотки</p>
              </div>
              <div className="flex items-center gap-1.5">
                {videoGuide.hasChecklist && (
                  <button
                    type="button"
                    onClick={() => setShowChecklist((v) => !v)}
                    className={`min-h-[36px] rounded-xl border px-2.5 text-[11px] font-bold transition ${
                      showChecklist
                        ? 'border-[#0BFF11] bg-[#151D22] text-[#0BFF11]'
                        : 'border-[#232F36] bg-[#151D22] text-white'
                    }`}
                  >
                    Чек-лист ({completedChecklistCount}/{VIDEO_GUIDE_CHECKLIST.length})
                  </button>
                )}
                <button
                  type="button"
                  onClick={copyAllTimecodes}
                  className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-[#232F36] bg-[#151D22] px-2.5 text-[11px] font-bold text-[#A7B5BC] hover:text-white"
                >
                  <Copy className="w-3.5 h-3.5 text-[#0BFF11]" />
                  <span>Копировать</span>
                </button>
              </div>
            </div>

            {showChecklist && videoGuide.hasChecklist ? (
              <div className="space-y-2 overflow-y-auto max-h-[380px] @4xl:max-h-none @4xl:flex-1 pr-0.5">
                {VIDEO_GUIDE_CHECKLIST.map((item) => {
                  const checked = Boolean(checklistState[item.id]);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => toggleChecklistItem(item.id)}
                      className={`w-full rounded-xl border p-3 flex items-start gap-2.5 text-left transition ${
                        checked
                          ? 'border-[#01A824] bg-[#01A824]/15 text-white'
                          : 'border-[#232F36] bg-[#151D22] text-[#A7B5BC]'
                      }`}
                    >
                      <span
                        className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                          checked
                            ? 'bg-[#0BFF11] border-[#0BFF11] text-[#070B0D]'
                            : 'border-[#3A4A54]'
                        }`}
                      >
                        {checked && <Check className="w-3 h-3 stroke-[3]" />}
                      </span>
                      <div className="min-w-0">
                        <p className={`text-xs font-bold ${checked ? 'text-white' : 'text-white/90'}`}>
                          {item.label}
                        </p>
                        <p className="font-mono text-[10px] text-[#0BFF11] mt-0.5">{item.hint}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <>
                {availableGroups.length > 2 && (
                  <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5 shrink-0">
                    {availableGroups.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => setGroupFilter(g.id)}
                        className={`shrink-0 rounded-xl px-2.5 py-1 text-[11px] font-bold border transition ${
                          groupFilter === g.id
                            ? 'border-[#0BFF11] bg-[#151D22] text-[#0BFF11]'
                            : 'border-[#232F36] bg-[#070B0D] text-[#A7B5BC]'
                        }`}
                      >
                        {g.label}
                      </button>
                    ))}
                  </div>
                )}

                <div className="space-y-1.5 overflow-y-auto max-h-[380px] @4xl:max-h-none @4xl:flex-1 pr-0.5">
                  {filteredChapters.map((ch) => {
                    const globalIdx = chapters.findIndex((item) => item.id === ch.id);
                    const isActive = globalIdx === activeIndex;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => jumpToChapter(globalIdx)}
                        className={`w-full rounded-xl border p-2.5 flex items-center justify-between gap-2 text-left transition ${
                          isActive
                            ? 'border-[#0BFF11] bg-[#151D22]'
                            : 'border-[#232F36] bg-[#070B0D] hover:border-[#01A824]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] font-extrabold text-[#0BFF11] tabular-nums shrink-0">
                              {ch.timeLabel}
                            </span>
                            <span className="text-xs font-bold text-white truncate">
                              {ch.number}. {ch.title}
                            </span>
                          </div>
                          {ch.legacyUiWarning && (
                            <p className="text-[10px] text-amber-300 mt-0.5">
                              В видео показана предыдущая версия экрана
                            </p>
                          )}
                        </div>
                        <Play
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isActive ? 'text-[#0BFF11]' : 'text-[#A7B5BC]'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
