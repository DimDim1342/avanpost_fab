import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart2,
  BookOpen,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Edit3,
  ExternalLink,
  Lightbulb,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Settings2,
  Sparkles,
  StickyNote,
  ThumbsUp,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { AVANPOST_PROMPTS, computeEventsForYear } from '../data/avanpostData';
import { LESSONS_CATALOG, LessonCatalogItem } from '../data/lessonsData';
import { parseVkTimecodesFromText, parseVkVideoUrl } from '../lib/vkVideoParser';
import {
  IdeaItem,
  MaterialsSubTabId,
  PersonalNote,
  PressGuide,
  SquadPoll,
  UserProfile,
  VideoGuideItem,
} from '../types';

const LESSON_CATEGORY_LABELS: Record<LessonCatalogItem['category'], string> = {
  START: 'Старт',
  CREATE: 'Коллажи',
  AI: 'Текст и ИИ',
  TASKS: 'Задачи',
  AUTH: 'Вход и QR',
  PWA: 'Установка и Push',
  STAFF: 'Для Штаба',
};

type GuidesSectionFilter = 'ALL' | 'VIDEO' | 'LESSONS' | 'MEMOS';

export function MaterialsScreen({
  profile,
  subTab,
  onChangeSubTab,
  guides,
  videoGuides,
  ideas,
  polls,
  notes,
  completedLessonIds = [],
  onOpenLessonStory,
  onStartLessonTour,
  onOpenVideoGuide,
  onSaveVideoGuide,
  onDeleteVideoGuide,
  onOpenCalendar,
  onToggleGuideRead,
  onToggleGuideLike,
  onSaveGuide,
  onDeleteGuide,
  onAddIdea,
  onConvertIdeaToTask,
  onDeleteIdea,
  onCreatePoll,
  onVotePoll,
  onDeletePoll,
  onAddNote,
  onDeleteNote,
  onOpenAccessModal,
  syncingCloud,
  onRefreshCloud,
  onShowToast,
}: {
  profile: UserProfile;
  subTab: MaterialsSubTabId;
  onChangeSubTab: (t: MaterialsSubTabId) => void;
  guides: PressGuide[];
  videoGuides: VideoGuideItem[];
  ideas: IdeaItem[];
  polls: SquadPoll[];
  notes: PersonalNote[];
  completedLessonIds?: string[];
  onOpenLessonStory?: (lesson: LessonCatalogItem) => void;
  onStartLessonTour?: (lesson: LessonCatalogItem) => void;
  onOpenVideoGuide: (guide: VideoGuideItem, initialSec?: number) => void;
  onSaveVideoGuide: (guide: VideoGuideItem) => void;
  onDeleteVideoGuide: (guideId: string) => void;
  onOpenCalendar?: () => void;
  onToggleGuideRead: (guideId: string) => void;
  onToggleGuideLike: (guideId: string) => void;
  onSaveGuide: (guide: PressGuide) => void;
  onDeleteGuide: (guideId: string) => void;
  onAddIdea: (text: string) => void;
  onConvertIdeaToTask: (idea: IdeaItem) => void;
  onDeleteIdea: (ideaId: string) => void;
  onCreatePoll: (question: string, options: string[]) => void;
  onVotePoll: (pollId: string, optionId: string) => void;
  onDeletePoll: (pollId: string) => void;
  onAddNote: (title: string, body: string, url?: string) => void;
  onDeleteNote: (noteId: string) => void;
  onOpenAccessModal: () => void;
  syncingCloud: boolean;
  onRefreshCloud: () => void;
  onShowToast: (msg: string) => void;
}) {
  const isPrivileged = profile.role === 'ADMIN' || profile.role === 'TRUSTED';
  const [guidesSection, setGuidesSection] = useState<GuidesSectionFilter>('ALL');
  const [lessonCatFilter, setLessonCatFilter] = useState<string>('ALL');
  const [expandedVideoIds, setExpandedVideoIds] = useState<Record<string, boolean>>({});

  // Text Memo / Guide modal
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [guideTitle, setGuideTitle] = useState('');
  const [guideCategory, setGuideCategory] = useState('Пресс-служба');
  const [guideBody, setGuideBody] = useState('');
  const [guideVideo, setGuideVideo] = useState('');

  // Dynamic VK Video Guide modal
  const [showVideoModal, setShowVideoModal] = useState(false);
  const [editingVideoId, setEditingVideoId] = useState<string | null>(null);
  const [vgTitle, setVgTitle] = useState('');
  const [vgSubtitle, setVgSubtitle] = useState('');
  const [vgDuration, setVgDuration] = useState('');
  const [vgUrl, setVgUrl] = useState('');
  const [vgTimecodesText, setVgTimecodesText] = useState('');
  const [fetchingVkMeta, setFetchingVkMeta] = useState(false);
  const [quickTcTime, setQuickTcTime] = useState('');
  const [quickTcTitle, setQuickTcTitle] = useState('');
  const [quickTcLegacy, setQuickTcLegacy] = useState(false);

  // Idea input
  const [ideaText, setIdeaText] = useState('');

  // Poll modal
  const [showPollModal, setShowPollModal] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOpts, setPollOpts] = useState(['Да, берём!', 'Нужно доработать', 'Пропустить']);

  // Note modal
  const [showNoteModal, setShowNoteModal] = useState(false);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [noteUrl, setNoteUrl] = useState('');

  const upcomingEvents = useMemo(() => {
    const now = new Date();
    const todayVal = (now.getMonth() + 1) * 100 + now.getDate();
    const events = computeEventsForYear(now.getFullYear());
    return events
      .filter((e) => e.month * 100 + e.day >= todayVal)
      .slice(0, 4);
  }, []);

  const filteredLessons = useMemo(() => {
    if (lessonCatFilter === 'ALL') return LESSONS_CATALOG;
    return LESSONS_CATALOG.filter((l) => l.category === lessonCatFilter);
  }, [lessonCatFilter]);

  const parsedPreviewChapters = useMemo(
    () => parseVkTimecodesFromText(vgTimecodesText),
    [vgTimecodesText]
  );

  const openAddVideoModal = () => {
    setEditingVideoId(null);
    setVgTitle('');
    setVgSubtitle('');
    setVgDuration('');
    setVgUrl('');
    setVgTimecodesText('');
    setQuickTcTime('');
    setQuickTcTitle('');
    setQuickTcLegacy(false);
    setShowVideoModal(true);
  };

  const openEditVideoModal = (vg: VideoGuideItem) => {
    setEditingVideoId(vg.id);
    setVgTitle(vg.title);
    setVgSubtitle(vg.subtitle || '');
    setVgDuration(vg.durationLabel || '');
    setVgUrl(vg.vkWatchUrl || vg.vkEmbedUrl || '');
    setVgTimecodesText(
      vg.rawTimecodesText ||
        (vg.chapters || [])
          .map(
            (ch) =>
              `${ch.timeLabel} ${ch.title}${ch.legacyUiWarning ? ' [устарело]' : ''}`
          )
          .join('\n')
    );
    setQuickTcTime('');
    setQuickTcTitle('');
    setQuickTcLegacy(false);
    setShowVideoModal(true);
  };

  const handleFetchVkMeta = async () => {
    const parsed = parseVkVideoUrl(vgUrl);
    if (!parsed) {
      onShowToast('Вставьте ссылку вида vkvideo.ru/video-123_456 или video_ext.php');
      return;
    }
    setFetchingVkMeta(true);
    try {
      const resp = await fetch(`/api/vk/video-meta?url=${encodeURIComponent(parsed.watchUrl)}`);
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        title?: string;
        description?: string;
        timecodesText?: string;
        error?: string;
      };
      if (!resp.ok || !data.ok) {
        onShowToast(
          data.error || 'ВК ограничил авто-чтение — вставьте таймкоды из описания вручную'
        );
        return;
      }
      if (data.title && !vgTitle.trim()) {
        setVgTitle(data.title);
      }
      if (data.timecodesText) {
        setVgTimecodesText(data.timecodesText);
        onShowToast('Название и таймкоды подтянуты из ВК!');
      } else if (data.title) {
        onShowToast('Название подтянуто, добавьте строки таймкодов ниже');
      } else {
        onShowToast('Видео найдено — добавьте название и таймкоды');
      }
    } catch {
      onShowToast('Не удалось связаться с ВК — вставьте таймкоды вручную');
    } finally {
      setFetchingVkMeta(false);
    }
  };

  const handleAppendQuickTimecode = () => {
    const cleanTime = quickTcTime.trim();
    const cleanTitle = quickTcTitle.trim();
    if (!cleanTime || !cleanTitle) {
      onShowToast('Укажите время (например 01:25) и тему главы');
      return;
    }
    const line = `${cleanTime} ${cleanTitle}${quickTcLegacy ? ' [устарело]' : ''}`;
    setVgTimecodesText((prev) => (prev.trim() ? `${prev.trim()}\n${line}` : line));
    setQuickTcTime('');
    setQuickTcTitle('');
    setQuickTcLegacy(false);
  };

  const handleSaveVideoForm = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseVkVideoUrl(vgUrl);
    if (!parsed) {
      onShowToast('Проверьте ссылку на видео ВК');
      return;
    }
    if (!vgTitle.trim()) {
      onShowToast('Укажите название видеогайда');
      return;
    }

    const existing = editingVideoId ? videoGuides.find((v) => v.id === editingVideoId) : null;
    const rawTrimmed = vgTimecodesText.trim();
    const chapters =
      rawTrimmed.length > 0
        ? parseVkTimecodesFromText(rawTrimmed)
        : existing?.chapters || [
            {
              id: 'ch_0',
              number: '01',
              timeSec: 0,
              timeLabel: '00:00',
              title: vgTitle.trim(),
              group: 'content',
            },
          ];

    const item: VideoGuideItem = {
      id: existing?.id || `vg_${Date.now()}`,
      title: vgTitle.trim(),
      subtitle: vgSubtitle.trim() || `Видеоинструкция · ${chapters.length} глав`,
      durationLabel: vgDuration.trim() || existing?.durationLabel || 'Видео ВК',
      vkWatchUrl: parsed.watchUrl,
      vkEmbedUrl: parsed.embedUrl,
      rawTimecodesText: rawTrimmed || undefined,
      chapters,
      hasChecklist: existing?.hasChecklist,
      isDefault: existing?.isDefault,
      author: profile.nickname || existing?.author || 'Штаб',
      updatedAtMs: Date.now(),
    };

    onSaveVideoGuide(item);
    setShowVideoModal(false);
    onShowToast(existing ? 'Видеогайд обновлён' : 'Видеогайд добавлен и сохранён');
  };

  const handleSaveNewGuide = (e: React.FormEvent) => {
    e.preventDefault();
    if (!guideTitle.trim() || !guideBody.trim()) return;
    onSaveGuide({
      id: `guide_${Date.now()}`,
      title: guideTitle.trim(),
      category: guideCategory.trim() || 'Пресс-служба',
      body: guideBody.trim(),
      videoUrl: guideVideo.trim() || undefined,
      author: profile.nickname || 'Пресс-центр',
      readByNicknames: [],
      likedByNicknames: [],
      updatedAtMs: Date.now(),
    });
    setGuideTitle('');
    setGuideBody('');
    setGuideVideo('');
    setShowGuideModal(false);
    onShowToast('Памятка опубликована');
  };

  return (
    <div className="px-3 @md:px-5 py-3.5 space-y-4 max-w-6xl mx-auto">
      {/* Sub-tabs + Refresh + Access shortcut */}
      <div className="flex items-center gap-2">
        <div className="flex-1 grid grid-cols-3 gap-1.5">
          {[
            { id: 'GUIDES' as const, label: 'Гайды' },
            { id: 'RESOURCES' as const, label: 'Ресурсы' },
            { id: 'NOTES' as const, label: 'Заметки' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeSubTab(tab.id)}
              className={`min-h-[40px] rounded-xl py-2 text-xs font-bold transition ${
                subTab === tab.id
                  ? 'bg-[#0BFF11] text-[#070B0D]'
                  : 'border border-[#232F36] bg-[#0E1417] text-[#A7B5BC] hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onRefreshCloud}
          disabled={syncingCloud}
          className="min-h-[40px] inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-[#232F36] bg-[#0E1417] text-xs font-bold text-[#0BFF11] shrink-0 disabled:opacity-50"
          title="Обновить гайды, видео, опросы и идеи с сервера"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncingCloud ? 'animate-spin' : ''}`} />
        </button>

        <button
          type="button"
          onClick={onOpenAccessModal}
          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-[#232F36] bg-[#0E1417] text-[#0BFF11] shrink-0"
          title="Доступ и связь"
        >
          <Settings2 className="w-4 h-4" />
        </button>
      </div>

      {/* GUIDES SUBTAB */}
      {subTab === 'GUIDES' && (
        <div className="space-y-4">
          {/* Grouped section tabs so Video Guides, Lessons & Memos stay neatly organized */}
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {[
              { id: 'ALL' as const, label: 'Все разделы' },
              { id: 'VIDEO' as const, label: `Видео-гайды (${videoGuides.length})` },
              { id: 'LESSONS' as const, label: `Уроки (${LESSONS_CATALOG.length})` },
              { id: 'MEMOS' as const, label: `Памятки (${guides.length})` },
            ].map((sec) => (
              <button
                key={sec.id}
                type="button"
                onClick={() => setGuidesSection(sec.id)}
                className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-bold border transition ${
                  guidesSection === sec.id
                    ? 'border-[#0BFF11] bg-[#151D22] text-[#0BFF11]'
                    : 'border-[#232F36] bg-[#0E1417] text-[#A7B5BC] hover:text-white'
                }`}
              >
                {sec.label}
              </button>
            ))}
          </div>

          {/* SECTION 1: VIDEO GUIDES WITH LIVE VK TIMECODES */}
          {(guidesSection === 'ALL' || guidesSection === 'VIDEO') && (
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <Video className="w-4 h-4 text-[#0BFF11]" />
                  <h3 className="text-sm font-extrabold text-white">Видео-гайды и обзоры</h3>
                </div>
                {isPrivileged && (
                  <button
                    type="button"
                    onClick={openAddVideoModal}
                    className="min-h-[36px] inline-flex items-center gap-1 rounded-xl bg-[#0BFF11] px-3 text-xs font-extrabold text-[#070B0D]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Видеогайд</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 @4xl:grid-cols-2 gap-3">
                {videoGuides.map((vg) => {
                  const isExpanded = Boolean(expandedVideoIds[vg.id]);
                  const visibleChapters = isExpanded
                    ? vg.chapters
                    : vg.chapters.slice(0, 4);

                  return (
                    <div
                      key={vg.id}
                      className="rounded-2xl border border-[#01A824]/70 bg-[#0E1417] p-4 space-y-3 flex flex-col justify-between"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono text-[11px] font-bold text-[#0BFF11] tabular-nums">
                                {vg.durationLabel || 'Видео ВК'}
                              </span>
                              <span className="text-[11px] text-[#A7B5BC] tabular-nums">
                                · {vg.chapters.length} глав по тайм-кодам
                              </span>
                            </div>
                            <h4 className="text-sm font-extrabold text-white mt-0.5 leading-snug">
                              {vg.title}
                            </h4>
                            {vg.subtitle && (
                              <p className="text-xs text-[#A7B5BC] mt-0.5 leading-snug">
                                {vg.subtitle}
                              </p>
                            )}
                          </div>

                          {isPrivileged && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => openEditVideoModal(vg)}
                                className="p-1.5 rounded-lg bg-[#151D22] text-[#A7B5BC] hover:text-[#0BFF11]"
                                aria-label="Редактировать видеогайд"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              {!vg.isDefault && (
                                <button
                                  type="button"
                                  onClick={() => onDeleteVideoGuide(vg.id)}
                                  className="p-1.5 rounded-lg bg-[#151D22] text-[#A7B5BC] hover:text-[#FF009D]"
                                  aria-label="Удалить видеогайд"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => onOpenVideoGuide(vg)}
                          className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#0BFF11] px-4 py-2.5 text-xs font-extrabold text-[#070B0D] active:scale-[0.98] transition"
                        >
                          <Play className="w-4 h-4" />
                          <span>Посмотреть видеогайд с тайм-кодами</span>
                        </button>

                        {/* Quick chapter rows */}
                        {vg.chapters.length > 0 && (
                          <div className="space-y-1.5 pt-1">
                            {visibleChapters.map((ch) => (
                              <button
                                key={ch.id}
                                type="button"
                                onClick={() => onOpenVideoGuide(vg, ch.timeSec)}
                                className="w-full rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 flex items-center justify-between gap-2 text-left hover:border-[#01A824] transition"
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono text-[11px] font-extrabold text-[#0BFF11] tabular-nums shrink-0">
                                      {ch.timeLabel}
                                    </span>
                                    <span className="text-xs font-bold text-white truncate">
                                      {ch.title}
                                    </span>
                                  </div>
                                  {ch.legacyUiWarning && (
                                    <p className="inline-flex items-center gap-1 text-[10px] text-amber-300 mt-0.5">
                                      <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                                      <span>В видео показана предыдущая версия экрана</span>
                                    </p>
                                  )}
                                </div>
                                <Play className="w-3.5 h-3.5 text-[#0BFF11] shrink-0" />
                              </button>
                            ))}

                            {vg.chapters.length > 4 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedVideoIds((prev) => ({
                                    ...prev,
                                    [vg.id]: !prev[vg.id],
                                  }))
                                }
                                className="w-full min-h-[36px] inline-flex items-center justify-center gap-1 rounded-xl border border-[#232F36] bg-[#070B0D] text-[11px] font-bold text-[#A7B5BC] hover:text-white"
                              >
                                {isExpanded ? (
                                  <>
                                    <ChevronUp className="w-3.5 h-3.5" />
                                    <span>Свернуть главы</span>
                                  </>
                                ) : (
                                  <>
                                    <ChevronDown className="w-3.5 h-3.5" />
                                    <span>Показать все тайм-коды ({vg.chapters.length})</span>
                                  </>
                                )}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* SECTION 2: INTERACTIVE LESSONS CATALOG */}
          {(guidesSection === 'ALL' || guidesSection === 'LESSONS') && (
            <section className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold text-white">
                    Интерактивные уроки ({LESSONS_CATALOG.length})
                  </h3>
                  <p className="text-[11px] text-[#A7B5BC]">
                    Пройдено: {completedLessonIds.length} из {LESSONS_CATALOG.length} · Визуальный показ или пошаговый тур
                  </p>
                </div>
                <Sparkles className="w-4 h-4 text-[#0BFF11] shrink-0" />
              </div>

              <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                <button
                  type="button"
                  onClick={() => setLessonCatFilter('ALL')}
                  className={`shrink-0 rounded-xl px-2.5 py-1 text-[11px] font-bold border ${
                    lessonCatFilter === 'ALL'
                      ? 'border-[#0BFF11] bg-[#151D22] text-[#0BFF11]'
                      : 'border-[#232F36] bg-[#070B0D] text-[#A7B5BC]'
                  }`}
                >
                  Все
                </button>
                {Object.entries(LESSON_CATEGORY_LABELS).map(([catId, label]) => (
                  <button
                    key={catId}
                    type="button"
                    onClick={() => setLessonCatFilter(catId)}
                    className={`shrink-0 rounded-xl px-2.5 py-1 text-[11px] font-bold border ${
                      lessonCatFilter === catId
                        ? 'border-[#0BFF11] bg-[#151D22] text-[#0BFF11]'
                        : 'border-[#232F36] bg-[#070B0D] text-[#A7B5BC]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 @2xl:grid-cols-2 @4xl:grid-cols-3 gap-2.5 max-h-[520px] overflow-y-auto pr-0.5">
                {filteredLessons.map((lesson) => {
                  const done = completedLessonIds.includes(lesson.id);
                  return (
                    <div
                      key={lesson.id}
                      className="rounded-xl border border-[#232F36] bg-[#151D22] p-3 flex flex-col justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold text-[#0BFF11]">
                          {LESSON_CATEGORY_LABELS[lesson.category]}
                          {done ? ' · Пройдено ✓' : ''}
                        </p>
                        <h4 className="text-xs font-extrabold text-white mt-0.5">{lesson.title}</h4>
                        <p className="text-[11px] text-[#A7B5BC] leading-snug mt-0.5">{lesson.subtitle}</p>
                      </div>
                      <div className="flex gap-2">
                        {onOpenLessonStory && (
                          <button
                            type="button"
                            onClick={() => onOpenLessonStory(lesson)}
                            className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1 rounded-xl bg-[#0BFF11] px-2.5 py-1.5 text-[11px] font-extrabold text-[#070B0D]"
                          >
                            <Play className="w-3 h-3" />
                            <span>Посмотреть</span>
                          </button>
                        )}
                        {onStartLessonTour && (
                          <button
                            type="button"
                            onClick={() => onStartLessonTour(lesson)}
                            className="flex-1 min-h-[38px] rounded-xl border border-[#232F36] bg-[#0E1417] px-2.5 py-1.5 text-[11px] font-bold text-white hover:border-[#01A824]"
                          >
                            Пройти вживую
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* SECTION 3: SQUAD TEXT MEMOS & GUIDELINES */}
          {(guidesSection === 'ALL' || guidesSection === 'MEMOS') && (
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-[#0BFF11]" />
                  <h3 className="text-sm font-extrabold text-white">Памятки пресс-службы ({guides.length})</h3>
                </div>
                {isPrivileged && (
                  <button
                    type="button"
                    onClick={() => setShowGuideModal(true)}
                    className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-[#01A824] bg-[#151D22] px-3 text-xs font-extrabold text-[#0BFF11]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Памятка</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 @2xl:grid-cols-2 gap-3">
                {guides.map((g) => {
                  const isRead = g.readByNicknames.includes(profile.nickname);
                  const isLiked = g.likedByNicknames.includes(profile.nickname);
                  return (
                    <div
                      key={g.id}
                      className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-4 space-y-2.5 flex flex-col justify-between"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-[11px] font-bold text-[#0BFF11] uppercase tracking-wider">
                              {g.category}
                            </span>
                            <h3 className="text-sm font-extrabold text-white mt-0.5">{g.title}</h3>
                          </div>
                          {isPrivileged && (
                            <button
                              type="button"
                              onClick={() => onDeleteGuide(g.id)}
                              className="p-1.5 rounded-lg text-[#A7B5BC] hover:text-[#FF009D] shrink-0"
                              aria-label="Удалить памятку"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>

                        <p className="text-xs text-[#A7B5BC] whitespace-pre-wrap leading-relaxed">{g.body}</p>

                        {g.videoUrl && (
                          <a
                            href={g.videoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#232F36] bg-[#151D22] px-2.5 py-1.5 text-xs font-bold text-[#0BFF11]"
                          >
                            <span>Видео-инструкция</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#232F36] flex-wrap">
                        <button
                          type="button"
                          onClick={() => onToggleGuideRead(g.id)}
                          className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold border transition ${
                            isRead
                              ? 'border-[#01A824] bg-[#151D22] text-[#0BFF11]'
                              : 'border-[#232F36] bg-[#070B0D] text-[#A7B5BC]'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{isRead ? 'Изучено ✓' : 'Изучить'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onToggleGuideLike(g.id)}
                          className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold border transition ${
                            isLiked
                              ? 'border-[#0BFF11] bg-[#151D22] text-[#0BFF11]'
                              : 'border-[#232F36] bg-[#070B0D] text-[#A7B5BC]'
                          }`}
                        >
                          <ThumbsUp className="w-3.5 h-3.5" />
                          <span>Полезно ({g.likedByNicknames.length})</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}

      {/* RESOURCES + RSO CALENDAR + IDEAS + POLLS SUBTAB */}
      {subTab === 'RESOURCES' && (
        <div className="grid grid-cols-1 @4xl:grid-cols-2 gap-4 items-start">
          <div className="space-y-4">
            {/* RSO Infopovods Quick Preview (Stage 10) */}
            <div className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-[#0BFF11]" />
                  <h3 className="text-sm font-extrabold text-white">Календарь инфоповодов РСО</h3>
                </div>
                {onOpenCalendar && (
                  <button
                    type="button"
                    onClick={onOpenCalendar}
                    className="text-xs font-bold text-[#0BFF11]"
                  >
                    Весь календарь →
                  </button>
                )}
              </div>
              <div className="space-y-1.5">
                {upcomingEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <span className="text-xs font-bold text-white truncate">{ev.title}</span>
                    <span className="font-mono text-[11px] font-bold text-[#0BFF11] shrink-0 tabular-nums">
                      {String(ev.day).padStart(2, '0')}.{String(ev.month).padStart(2, '0')}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Official links */}
            <div className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-4 space-y-2.5">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-[#0BFF11]" />
                <h3 className="text-sm font-extrabold text-white">Площадки ССО «Авангард»</h3>
              </div>
              <div className="grid grid-cols-1 @md:grid-cols-2 gap-2">
                {[
                  { label: 'Группа ВК «Авангард»', url: AVANPOST_PROMPTS.VK_COMMUNITY_URL },
                  { label: 'Фотосток-чат ВК', url: AVANPOST_PROMPTS.VK_PHOTOSTOCK_CHAT_URL },
                  { label: 'Пресс-секретарь ВК', url: AVANPOST_PROMPTS.VK_PRESS_SECRETARY_URL },
                  { label: 'Плейлист отряда ВК', url: AVANPOST_PROMPTS.VK_SONGBOOK_PLAYLIST_URL },
                ].map((link) => (
                  <a
                    key={link.label}
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[42px] flex items-center justify-between rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2.5 text-xs font-bold text-white hover:border-[#01A824]"
                  >
                    <span className="truncate">{link.label}</span>
                    <ExternalLink className="w-3.5 h-3.5 text-[#0BFF11] shrink-0" />
                  </a>
                ))}
              </div>

              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(AVANPOST_PROMPTS.BIRTHDAY_IMAGE_PROMPT);
                  onShowToast('Промт для открыток ко ДР скопирован');
                }}
                className="w-full min-h-[42px] flex items-center justify-between rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2.5 text-xs font-bold text-[#0BFF11]"
              >
                <span>Скопировать промт для фото-открытки ДР</span>
                <Copy className="w-3.5 h-3.5 shrink-0" />
              </button>
            </div>
          </div>

          <div className="space-y-4">
            {/* Polls */}
            <div className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <BarChart2 className="w-4 h-4 text-[#0BFF11]" />
                  <h3 className="text-sm font-extrabold text-white">Опросы отряда</h3>
                </div>
                {isPrivileged && (
                  <button
                    type="button"
                    onClick={() => setShowPollModal(true)}
                    className="rounded-lg bg-[#0BFF11] px-2.5 py-1 text-[11px] font-extrabold text-[#070B0D]"
                  >
                    + Опрос
                  </button>
                )}
              </div>

              {polls.length === 0 ? (
                <p className="text-xs text-[#A7B5BC]">Активных голосований пока нет.</p>
              ) : (
                <div className="space-y-3">
                  {polls.map((poll) => {
                    const totalVotes = poll.options.reduce((sum, o) => sum + o.votesBy.length, 0);
                    return (
                      <div key={poll.id} className="rounded-xl border border-[#232F36] bg-[#151D22] p-3 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-extrabold text-white">{poll.question}</p>
                          {isPrivileged && (
                            <button
                              type="button"
                              onClick={() => onDeletePoll(poll.id)}
                              className="text-[#A7B5BC] hover:text-[#FF009D]"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        <div className="space-y-1.5">
                          {poll.options.map((opt) => {
                            const voted = opt.votesBy.includes(profile.nickname);
                            const pct = totalVotes ? Math.round((opt.votesBy.length / totalVotes) * 100) : 0;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => onVotePoll(poll.id, opt.id)}
                                className={`w-full relative overflow-hidden rounded-lg border px-3 py-2 text-left text-xs flex items-center justify-between ${
                                  voted ? 'border-[#0BFF11] text-white font-bold' : 'border-[#232F36] text-[#A7B5BC]'
                                }`}
                              >
                                <span
                                  className="absolute inset-y-0 left-0 bg-[#01A824]/25 pointer-events-none"
                                  style={{ width: `${pct}%` }}
                                />
                                <span className="relative z-10">{opt.text}</span>
                                <span className="relative z-10 font-mono text-[11px] text-[#0BFF11] tabular-nums">
                                  {opt.votesBy.length} ({pct}%)
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Idea Bank */}
            <div className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Lightbulb className="w-4 h-4 text-[#0BFF11]" />
                <h3 className="text-sm font-extrabold text-white">Копилка идей постов</h3>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={ideaText}
                  onChange={(e) => setIdeaText(e.target.value)}
                  placeholder="Предложить тему, мем или рубрику..."
                  className="flex-1 min-w-0 min-h-[42px] rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-xs text-white outline-none focus:border-[#0BFF11]"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!ideaText.trim()) return;
                    onAddIdea(ideaText.trim());
                    setIdeaText('');
                    onShowToast('Идея добавлена в копилку');
                  }}
                  className="min-h-[42px] shrink-0 rounded-xl bg-[#0BFF11] px-3 py-2 text-xs font-extrabold text-[#070B0D]"
                >
                  Добавить
                </button>
              </div>

              {ideas.length === 0 ? (
                <p className="text-xs text-[#A7B5BC]">Пока нет предложенных идей — станьте первым!</p>
              ) : (
                <div className="space-y-2">
                  {ideas.map((idea) => (
                    <div
                      key={idea.id}
                      className="rounded-xl border border-[#232F36] bg-[#151D22] p-3 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs text-white leading-relaxed">{idea.text}</p>
                        {(isPrivileged || idea.author === profile.nickname) && (
                          <button
                            type="button"
                            onClick={() => onDeleteIdea(idea.id)}
                            className="text-[#A7B5BC] hover:text-[#FF009D]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-[#A7B5BC]">Предложил: {idea.author}</span>
                        {idea.convertedTaskId ? (
                          <span className="text-[11px] font-bold text-[#0BFF11]">В задачах ✓</span>
                        ) : (
                          isPrivileged && (
                            <button
                              type="button"
                              onClick={() => onConvertIdeaToTask(idea)}
                              className="rounded-lg bg-[#0BFF11] px-2.5 py-1 text-[11px] font-extrabold text-[#070B0D]"
                            >
                              В задачу →
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* NOTES SUBTAB */}
      {subTab === 'NOTES' && (
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => setShowNoteModal(true)}
            className="w-full @md:w-auto min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0BFF11] px-5 py-2.5 text-xs font-extrabold text-[#070B0D]"
          >
            <Plus className="w-4 h-4" />
            <span>Новая личная заметка</span>
          </button>

          {notes.length === 0 ? (
            <div className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-8 text-center space-y-2">
              <StickyNote className="w-8 h-8 text-[#A7B5BC] mx-auto" />
              <p className="text-sm font-bold text-white">Заметок пока нет</p>
              <p className="text-xs text-[#A7B5BC]">
                Храните здесь ссылки на альбомы, черновики тезисов и списки бойцов — работает офлайн и привязано к вашему профилю.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 @2xl:grid-cols-2 @4xl:grid-cols-3 gap-2.5">
              {notes.map((n) => (
                <div
                  key={n.id}
                  className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-3.5 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="text-sm font-extrabold text-white">{n.title}</h4>
                    <button
                      type="button"
                      onClick={() => onDeleteNote(n.id)}
                      className="text-[#A7B5BC] hover:text-[#FF009D]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {n.body && <p className="text-xs text-[#A7B5BC] whitespace-pre-wrap">{n.body}</p>}
                  {n.url && (
                    <a
                      href={n.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#0BFF11] break-all"
                    >
                      <span>{n.url}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ADD / EDIT DYNAMIC VK VIDEO GUIDE MODAL */}
      {showVideoModal && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-end @md:items-center justify-center p-0 @md:p-4">
          <form
            onSubmit={handleSaveVideoForm}
            className="w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-3xl @md:rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Video className="w-4 h-4 text-[#0BFF11]" />
                <h3 className="text-sm font-extrabold text-white">
                  {editingVideoId ? 'Редактировать видеогайд' : 'Новый видеогайд из ВК'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowVideoModal(false)}
                className="p-1.5 rounded-lg bg-[#151D22] text-[#A7B5BC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[#A7B5BC]">
                Ссылка на видео ВК *
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={vgUrl}
                  onChange={(e) => setVgUrl(e.target.value)}
                  placeholder="https://vkvideo.ru/video-198305188_..."
                  className="flex-1 min-w-0 min-h-[42px] rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-xs text-white outline-none focus:border-[#0BFF11]"
                />
                <button
                  type="button"
                  disabled={fetchingVkMeta}
                  onClick={handleFetchVkMeta}
                  className="min-h-[42px] shrink-0 inline-flex items-center gap-1 rounded-xl border border-[#01A824] bg-[#151D22] px-3 text-xs font-bold text-[#0BFF11] disabled:opacity-50"
                >
                  {fetchingVkMeta ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                  <span>Из ВК</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 @md:grid-cols-[1fr_110px] gap-2">
              <input
                type="text"
                value={vgTitle}
                onChange={(e) => setVgTitle(e.target.value)}
                placeholder="Название видеогайда *"
                className="w-full min-h-[42px] rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-xs text-white outline-none focus:border-[#0BFF11]"
              />
              <input
                type="text"
                value={vgDuration}
                onChange={(e) => setVgDuration(e.target.value)}
                placeholder="Длит. 05:30"
                className="w-full min-h-[42px] rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-xs text-white font-mono outline-none focus:border-[#0BFF11]"
              />
            </div>

            <input
              type="text"
              value={vgSubtitle}
              onChange={(e) => setVgSubtitle(e.target.value)}
              placeholder="Краткое описание (о чём этот урок)"
              className="w-full min-h-[40px] rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-xs text-white outline-none focus:border-[#0BFF11]"
            />

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-[#A7B5BC]">
                  Тайм-коды (по одной строке)
                </label>
                <span className="font-mono text-[11px] font-bold text-[#0BFF11] tabular-nums">
                  Распознано глав: {parsedPreviewChapters.length}
                </span>
              </div>
              <textarea
                rows={5}
                value={vgTimecodesText}
                onChange={(e) => setVgTimecodesText(e.target.value)}
                placeholder={`00:00 Вступление\n01:15 Сборка коллажа\n03:40 Экспорт без потерь [устарело]`}
                className="w-full rounded-xl border border-[#232F36] bg-[#151D22] p-3 font-mono text-xs text-white outline-none focus:border-[#0BFF11]"
              />
            </div>

            {/* Quick single chapter row helper */}
            <div className="rounded-xl border border-[#232F36] bg-[#151D22] p-2.5 space-y-2">
              <p className="text-[11px] font-bold text-[#A7B5BC]">
                Быстро добавить строку тайм-кода:
              </p>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={quickTcTime}
                  onChange={(e) => setQuickTcTime(e.target.value)}
                  placeholder="01:25"
                  className="w-20 min-h-[36px] rounded-lg border border-[#232F36] bg-[#070B0D] px-2 text-xs font-mono text-white"
                />
                <input
                  type="text"
                  value={quickTcTitle}
                  onChange={(e) => setQuickTcTitle(e.target.value)}
                  placeholder="Название темы"
                  className="flex-1 min-w-0 min-h-[36px] rounded-lg border border-[#232F36] bg-[#070B0D] px-2.5 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={handleAppendQuickTimecode}
                  className="min-h-[36px] shrink-0 rounded-lg bg-[#0BFF11] px-2.5 text-xs font-extrabold text-[#070B0D]"
                >
                  +
                </button>
              </div>
              <label className="flex items-center gap-2 text-[11px] text-[#A7B5BC] cursor-pointer">
                <input
                  type="checkbox"
                  checked={quickTcLegacy}
                  onChange={(e) => setQuickTcLegacy(e.target.checked)}
                  className="accent-[#0BFF11]"
                />
                <span>Пометить главу «В видео показана предыдущая версия экрана»</span>
              </label>
            </div>

            <button
              type="submit"
              className="w-full min-h-[46px] rounded-xl bg-[#0BFF11] py-2.5 text-sm font-extrabold text-[#070B0D]"
            >
              {editingVideoId ? 'Сохранить изменения' : 'Опубликовать видеогайд'}
            </button>
          </form>
        </div>
      )}

      {/* Modals for Guides (Memos), Polls, Notes */}
      {showGuideModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveNewGuide}
            className="w-full max-w-sm rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-white">Новая памятка</h3>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="p-1.5 rounded-lg bg-[#151D22] text-[#A7B5BC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              value={guideTitle}
              onChange={(e) => setGuideTitle(e.target.value)}
              placeholder="Заголовок памятки *"
              className="w-full rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-sm text-white"
            />
            <input
              type="text"
              value={guideCategory}
              onChange={(e) => setGuideCategory(e.target.value)}
              placeholder="Раздел (например: Дизайн / ВК)"
              className="w-full rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-sm text-white"
            />
            <textarea
              rows={4}
              value={guideBody}
              onChange={(e) => setGuideBody(e.target.value)}
              placeholder="Пошаговая инструкция..."
              className="w-full rounded-xl border border-[#232F36] bg-[#151D22] p-3 text-xs text-white"
            />
            <input
              type="url"
              value={guideVideo}
              onChange={(e) => setGuideVideo(e.target.value)}
              placeholder="Ссылка на видео (необязательно)"
              className="w-full rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-sm text-white"
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-[#0BFF11] py-2.5 text-sm font-extrabold text-[#070B0D]"
            >
              Опубликовать
            </button>
          </form>
        </div>
      )}

      {showPollModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const cleanOpts = pollOpts.map((o) => o.trim()).filter(Boolean);
              if (!pollQuestion.trim() || cleanOpts.length < 2) return;
              onCreatePoll(pollQuestion.trim(), cleanOpts);
              setPollQuestion('');
              setShowPollModal(false);
              onShowToast('Опрос создан');
            }}
            className="w-full max-w-sm rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-white">Новый опрос</h3>
              <button
                type="button"
                onClick={() => setShowPollModal(false)}
                className="p-1.5 rounded-lg bg-[#151D22] text-[#A7B5BC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              value={pollQuestion}
              onChange={(e) => setPollQuestion(e.target.value)}
              placeholder="Вопрос опроса *"
              className="w-full rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-sm text-white"
            />
            {pollOpts.map((opt, idx) => (
              <input
                key={idx}
                type="text"
                value={opt}
                onChange={(e) => {
                  const next = [...pollOpts];
                  next[idx] = e.target.value;
                  setPollOpts(next);
                }}
                placeholder={`Вариант ${idx + 1}`}
                className="w-full rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-xs text-white"
              />
            ))}
            <button
              type="submit"
              className="w-full rounded-xl bg-[#0BFF11] py-2.5 text-sm font-extrabold text-[#070B0D]"
            >
              Запустить опрос
            </button>
          </form>
        </div>
      )}

      {showNoteModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!noteTitle.trim()) return;
              onAddNote(noteTitle.trim(), noteBody.trim(), noteUrl.trim() || undefined);
              setNoteTitle('');
              setNoteBody('');
              setNoteUrl('');
              setShowNoteModal(false);
              onShowToast('Заметка сохранена');
            }}
            className="w-full max-w-sm rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-white">Личная заметка</h3>
              <button
                type="button"
                onClick={() => setShowNoteModal(false)}
                className="p-1.5 rounded-lg bg-[#151D22] text-[#A7B5BC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              value={noteTitle}
              onChange={(e) => setNoteTitle(e.target.value)}
              placeholder="Заголовок *"
              className="w-full rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-sm text-white"
            />
            <textarea
              rows={3}
              value={noteBody}
              onChange={(e) => setNoteBody(e.target.value)}
              placeholder="Текст заметки..."
              className="w-full rounded-xl border border-[#232F36] bg-[#151D22] p-3 text-xs text-white"
            />
            <input
              type="url"
              value={noteUrl}
              onChange={(e) => setNoteUrl(e.target.value)}
              placeholder="Ссылка (необязательно)"
              className="w-full rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-sm text-white"
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-[#0BFF11] py-2.5 text-sm font-extrabold text-[#070B0D]"
            >
              Сохранить
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
