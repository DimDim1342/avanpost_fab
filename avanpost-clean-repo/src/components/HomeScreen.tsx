import React from 'react';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  FolderOpen,
  Grid,
  ImagePlus,
  Play,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { DailyTipItem, WhatsNewItem } from '../data/lessonsData';
import { CollageTemplate, SavedProject, SquadTask, UserProfile } from '../types';

export function HomeScreen({
  profile,
  tasks,
  savedProjects,
  officialTemplates,
  activeDraftProjectId,
  activeTip,
  activeWhatsNew,
  showFirstRunGuideCard,
  onOpenTask,
  onClaimFreeTask,
  onGoToMyTasks,
  onGoToFreeTasks,
  onGoToReviewTasks,
  onGoToCalendar,
  onStartCollageWizard,
  onStartAiPost,
  onOpenProject,
  onGoToAllProjects,
  onGoToAllTemplates,
  onOpenLessonStory,
  onOpenInteractiveTour,
  onDismissFirstRunGuide,
  onDismissTip,
  onDismissWhatsNew,
}: {
  profile: UserProfile;
  tasks: SquadTask[];
  savedProjects: SavedProject[];
  officialTemplates: CollageTemplate[];
  activeDraftProjectId?: string | null;
  activeTip: DailyTipItem | null;
  activeWhatsNew: WhatsNewItem | null;
  showFirstRunGuideCard: boolean;
  onOpenTask: (task: SquadTask) => void;
  onClaimFreeTask?: (task: SquadTask) => void;
  onGoToMyTasks: () => void;
  onGoToFreeTasks?: () => void;
  onGoToReviewTasks: () => void;
  onGoToCalendar?: () => void;
  onStartCollageWizard: () => void;
  onStartAiPost: () => void;
  onOpenProject: (proj: SavedProject) => void;
  onGoToAllProjects: () => void;
  onPickTemplateForWizard?: (tpl: CollageTemplate) => void;
  onGoToAllTemplates: () => void;
  onOpenLessonStory: (lessonId: string) => void;
  onOpenInteractiveTour: (lessonId: string) => void;
  onDismissFirstRunGuide: () => void;
  onDismissTip: () => void;
  onDismissWhatsNew: () => void;
}) {
  const isStaff = profile.role === 'ADMIN' || profile.role === 'TRUSTED';

  // Stage 04: Active personal tasks sorted by nearest deadline (undated last)
  const myActiveTasks = React.useMemo(() => {
    const mine = tasks.filter(
      (t) =>
        t.status !== 'Готово' &&
        Boolean(t.assigneeProfileId) &&
        t.assigneeProfileId === profile.profileId
    );
    return mine.sort((a, b) => {
      const hasA = typeof a.dueTimestampMs === 'number' && a.dueTimestampMs > 0;
      const hasB = typeof b.dueTimestampMs === 'number' && b.dueTimestampMs > 0;
      if (hasA && hasB) return (a.dueTimestampMs || 0) - (b.dueTimestampMs || 0);
      if (hasA) return -1;
      if (hasB) return 1;
      return b.updatedAtMs - a.updatedAtMs;
    });
  }, [tasks, profile.profileId]);

  const freeTasks = React.useMemo(() => {
    return tasks
      .filter((t) => t.status === 'Свободна' && !t.assigneeProfileId)
      .sort((a, b) => {
        const hasA = typeof a.dueTimestampMs === 'number' && a.dueTimestampMs > 0;
        const hasB = typeof b.dueTimestampMs === 'number' && b.dueTimestampMs > 0;
        if (hasA && hasB) return (a.dueTimestampMs || 0) - (b.dueTimestampMs || 0);
        if (hasA) return -1;
        if (hasB) return 1;
        return b.createdAtMs - a.createdAtMs;
      });
  }, [tasks]);

  const primaryTask = myActiveTasks[0] || null;
  const secondaryTask = myActiveTasks[1] || null;
  const nearestFreeTask = freeTasks[0] || null;

  const pendingReviewCount = React.useMemo(
    () => (isStaff ? tasks.filter((t) => t.reviewStatus === 'PENDING_REVIEW').length : 0),
    [isStaff, tasks]
  );

  // Deduplicate project already linked to the primary task shown on Home
  const visibleProjects = React.useMemo(() => {
    return savedProjects
      .filter((p) => !primaryTask || p.linkedTaskId !== primaryTask.id)
      .slice(0, 6);
  }, [savedProjects, primaryTask]);

  const isOverdue = (t: SquadTask) =>
    Boolean(t.dueTimestampMs && t.dueTimestampMs < Date.now());

  const formatDeadlineText = (t: SquadTask) => {
    if (t.dueDateLabel) return `Срок: ${t.dueDateLabel}`;
    if (t.dueTimestampMs) {
      return `Срок: ${new Date(t.dueTimestampMs).toLocaleDateString('ru-RU', {
        day: '2-digit',
        month: 'short',
      })}`;
    }
    return 'Без точного срока';
  };

  // Stage 18 priority: First help -> What's New -> Tip of the day (max 1 card)
  const hintSlot: 'ONBOARDING' | 'WHATS_NEW' | 'TIP' | null = showFirstRunGuideCard
    ? 'ONBOARDING'
    : activeWhatsNew
    ? 'WHATS_NEW'
    : activeTip
    ? 'TIP'
    : null;

  return (
    <div className="px-3 @md:px-5 @4xl:px-6 py-4 space-y-4 max-w-6xl mx-auto">
      {/* Greeting */}
      <section className="space-y-0.5">
        <h2 className="font-['Dela_Gothic_One'] text-xl @md:text-2xl text-white tracking-tight text-balance">
          Привет, {profile.nickname || 'боец'}!
        </h2>
        <p className="text-xs text-[#A7B5BC]">
          {primaryTask
            ? 'Твоя главная задача на сегодня'
            : nearestFreeTask
            ? 'Есть свободные задания в отряде'
            : 'Сводка пресс-службы ССО «Авангард»'}
        </p>
      </section>

      {/* Primary Hero Zone: 1-col on 360/390px Phone, 12-col Bento on Tablet Portrait/Landscape */}
      <div className="grid grid-cols-1 @2xl:grid-cols-12 gap-3.5 items-stretch">
        <section className="@2xl:col-span-7 min-w-0 rounded-2xl border border-[#232F36] bg-[#0E1417] p-4 flex flex-col justify-between gap-3">
          {primaryTask ? (
            <>
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs text-[#A7B5BC]">
                  <span className="font-bold text-[#0BFF11]">
                    {primaryTask.reviewStatus === 'CHANGES_REQUESTED'
                      ? 'Нужны правки'
                      : primaryTask.reviewStatus === 'PENDING_REVIEW'
                      ? 'На проверке'
                      : primaryTask.status}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 tabular-nums ${
                      isOverdue(primaryTask) ? 'text-[#FF009D] font-bold' : 'text-[#A7B5BC]'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" />
                    {formatDeadlineText(primaryTask)}
                  </span>
                </div>

                <h3 className="text-base @md:text-lg font-extrabold text-white leading-snug">
                  {primaryTask.title}
                </h3>

                {primaryTask.reviewerComment && primaryTask.reviewStatus === 'CHANGES_REQUESTED' && (
                  <p className="text-xs text-[#FF009D] bg-[#151D22] rounded-xl px-3 py-2">
                    Комментарий: {primaryTask.reviewerComment}
                  </p>
                )}
              </div>

              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenTask(primaryTask)}
                  className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#0BFF11] px-4 py-3 text-sm font-extrabold text-[#070B0D] active:scale-[0.98] transition"
                >
                  <span>Продолжить работу</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                {secondaryTask && (
                  <button
                    type="button"
                    onClick={() => onOpenTask(secondaryTask)}
                    className="w-full min-h-[44px] flex items-center justify-between gap-2 rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-left text-xs hover:border-[#01A824] transition"
                  >
                    <span className="font-bold text-white truncate">{secondaryTask.title}</span>
                    <span className="text-[#A7B5BC] shrink-0 tabular-nums">
                      {secondaryTask.dueDateLabel || secondaryTask.status}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onGoToMyTasks}
                  className="w-full min-h-[40px] inline-flex items-center justify-between px-1 text-xs font-bold text-[#A7B5BC] hover:text-white"
                >
                  <span>Все мои задачи ({myActiveTasks.length})</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </>
          ) : nearestFreeTask ? (
            <>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-[#0BFF11]">Свободная задача отряда</span>
                  <span className="text-[#A7B5BC] tabular-nums">{formatDeadlineText(nearestFreeTask)}</span>
                </div>
                <h3 className="text-base font-extrabold text-white leading-snug">
                  {nearestFreeTask.title}
                </h3>
                {nearestFreeTask.description && (
                  <p className="text-xs text-[#A7B5BC] line-clamp-2">{nearestFreeTask.description}</p>
                )}
              </div>

              <div className="flex flex-col @md:flex-row gap-2 pt-1">
                {onClaimFreeTask ? (
                  <button
                    type="button"
                    onClick={() => onClaimFreeTask(nearestFreeTask)}
                    className="flex-1 min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#0BFF11] px-4 py-3 text-sm font-extrabold text-[#070B0D] active:scale-[0.98] transition"
                  >
                    <span>Взять задачу</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onOpenTask(nearestFreeTask)}
                    className="flex-1 min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#0BFF11] px-4 py-3 text-sm font-extrabold text-[#070B0D]"
                  >
                    <span>Открыть задачу</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onGoToFreeTasks || onGoToMyTasks}
                  className="min-h-[48px] rounded-xl border border-[#232F36] bg-[#151D22] px-4 py-3 text-xs font-bold text-white hover:border-[#01A824]"
                >
                  Все ({freeTasks.length})
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1">
                <p className="text-xs font-bold text-[#0BFF11]">Личных поручений пока нет</p>
                <p className="text-sm font-bold text-white">
                  Выбери инфоповод из календаря РСО или начни новый выпуск во вкладке «Создать».
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={onGoToCalendar || onGoToMyTasks}
                  className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-[#232F36] bg-[#151D22] px-3.5 py-2 text-xs font-bold text-white hover:border-[#01A824]"
                >
                  <Calendar className="w-4 h-4 text-[#0BFF11]" />
                  <span>Календарь РСО</span>
                </button>
                <button
                  type="button"
                  onClick={onGoToAllTemplates}
                  className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-[#232F36] bg-[#151D22] px-3.5 py-2 text-xs font-bold text-white hover:border-[#01A824]"
                >
                  <Grid className="w-4 h-4 text-[#0BFF11]" />
                  <span>Рамки отряда ({officialTemplates.length})</span>
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Secondary Compact Quick Start Card */}
        <section className="@2xl:col-span-5 min-w-0 flex flex-col justify-between gap-2.5">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              data-guide="quick-collage"
              onClick={onStartCollageWizard}
              className="min-w-0 min-h-[76px] rounded-2xl border border-[#232F36] bg-[#0E1417] p-3.5 text-left flex flex-col justify-between gap-2 text-white hover:border-[#01A824] active:scale-[0.98] transition"
            >
              <ImagePlus className="w-5 h-5 text-[#0BFF11]" />
              <div className="min-w-0">
                <p className="text-sm font-extrabold leading-tight">Новый коллаж</p>
                <p className="text-xs text-[#A7B5BC] mt-0.5">Фото и рамка</p>
              </div>
            </button>

            <button
              type="button"
              data-guide="quick-ai"
              onClick={onStartAiPost}
              className="min-w-0 min-h-[76px] rounded-2xl border border-[#232F36] bg-[#0E1417] p-3.5 text-left flex flex-col justify-between gap-2 text-white hover:border-[#01A824] active:scale-[0.98] transition"
            >
              <Sparkles className="w-5 h-5 text-[#0BFF11]" />
              <div className="min-w-0">
                <p className="text-sm font-extrabold leading-tight">Написать пост</p>
                <p className="text-xs text-[#A7B5BC] mt-0.5">ИИ и 5 треков</p>
              </div>
            </button>
          </div>

          {/* Staff Review Banner (Stage 04 + Stage 11) */}
          {isStaff && pendingReviewCount > 0 && (
            <button
              type="button"
              onClick={onGoToReviewTasks}
              className="w-full min-h-[48px] rounded-2xl border border-[#FF009D]/60 bg-[#151D22] px-4 py-3 flex items-center justify-between gap-3 text-left hover:border-[#FF009D] transition"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <ShieldCheck className="w-5 h-5 text-[#FF009D] shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-extrabold text-white truncate">
                    Ожидают проверки: {pendingReviewCount}
                  </p>
                  <p className="text-xs text-[#A7B5BC]">Открыть работы бойцов</p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[#FF009D] shrink-0" />
            </button>
          )}
        </section>
      </div>

      {/* Recent Projects ("Продолжить") — hidden completely if empty */}
      {visibleProjects.length > 0 && (
        <section data-guide="home-projects" className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-white">Продолжить черновики</h3>
            <button
              type="button"
              onClick={onGoToAllProjects}
              className="min-h-[40px] inline-flex items-center gap-1 text-xs font-bold text-[#0BFF11]"
            >
              <span>Все ({savedProjects.length})</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex @2xl:grid @2xl:grid-cols-3 @4xl:grid-cols-4 gap-3 overflow-x-auto @2xl:overflow-visible no-scrollbar pb-1">
            {visibleProjects.map((proj) => {
              const firstImg = Object.values(proj.slotStates || {}).find((s) => s.src)?.src;
              const isActiveDraft = activeDraftProjectId === proj.projectId;
              return (
                <button
                  key={proj.projectId}
                  type="button"
                  onClick={() => onOpenProject(proj)}
                  className="shrink-0 w-36 @2xl:w-auto rounded-2xl border border-[#232F36] bg-[#0E1417] overflow-hidden text-left hover:border-[#01A824] transition"
                >
                  <div className="h-24 bg-[#151D22] flex items-center justify-center relative overflow-hidden">
                    {firstImg ? (
                      <img
                        src={firstImg}
                        alt={proj.projectName}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <FolderOpen className="w-6 h-6 text-[#A7B5BC]" />
                    )}
                    {isActiveDraft && (
                      <span className="absolute bottom-1.5 left-1.5 rounded bg-[#070B0D]/85 px-1.5 py-0.5 text-[10px] font-bold text-[#0BFF11]">
                        Черновик
                      </span>
                    )}
                  </div>
                  <div className="p-2.5 space-y-0.5">
                    <p className="text-xs font-bold text-white truncate">{proj.projectName}</p>
                    <p className="text-[11px] text-[#A7B5BC] tabular-nums">
                      {new Date(proj.updatedAt).toLocaleDateString('ru-RU', {
                        day: '2-digit',
                        month: '2-digit',
                      })}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Single Hint Slot (Onboarding / What's New / Daily Tip) */}
      {hintSlot === 'ONBOARDING' && (
        <section className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-bold text-[#0BFF11]">
            <Play className="w-3.5 h-3.5" />
            <span>Быстрый старт: первый коллаж</span>
          </div>
          <p className="text-sm font-bold text-white">
            Посмотри 4 коротких кадра или пройди подсказку прямо по кнопкам
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenLessonStory('first_collage')}
              className="min-h-[44px] rounded-xl bg-[#01A824] px-3.5 py-2 text-xs font-extrabold text-white"
            >
              Посмотреть 4 шага
            </button>
            <button
              type="button"
              onClick={() => onOpenInteractiveTour('first_collage')}
              className="min-h-[44px] rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-xs font-bold text-white"
            >
              Пройти вживую
            </button>
            <button
              type="button"
              onClick={onDismissFirstRunGuide}
              className="min-h-[44px] px-2 text-xs font-semibold text-[#A7B5BC] hover:text-white"
            >
              Пропустить
            </button>
          </div>
        </section>
      )}

      {hintSlot === 'WHATS_NEW' && activeWhatsNew && (
        <section className="rounded-2xl border border-[#01A824] bg-[#0E1417] p-4 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-sm font-extrabold text-white">{activeWhatsNew.title}</p>
              <p className="text-xs text-[#A7B5BC] mt-1 leading-relaxed">
                {activeWhatsNew.description}
              </p>
            </div>
            <button
              type="button"
              onClick={onDismissWhatsNew}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#A7B5BC] hover:text-white shrink-0"
              aria-label="Закрыть"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onDismissWhatsNew();
                if (activeWhatsNew.lessonId) {
                  onOpenLessonStory(activeWhatsNew.lessonId);
                } else {
                  onStartCollageWizard();
                }
              }}
              className="min-h-[44px] rounded-xl bg-[#0BFF11] px-4 py-2 text-xs font-extrabold text-[#070B0D]"
            >
              {activeWhatsNew.ctaLabel}
            </button>
            <button
              type="button"
              onClick={onDismissWhatsNew}
              className="min-h-[44px] px-3 text-xs font-bold text-[#A7B5BC] hover:text-white"
            >
              Позже
            </button>
          </div>
        </section>
      )}

      {hintSlot === 'TIP' && activeTip && (
        <section className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-4 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#0BFF11]">
                <BookOpen className="w-3.5 h-3.5" />
                <span>Совет дня</span>
              </div>
              <p className="text-sm text-white leading-snug">{activeTip.text}</p>
            </div>
            <button
              type="button"
              onClick={onDismissTip}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#A7B5BC] hover:text-white shrink-0"
              aria-label="Скрыть совет"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              if (activeTip.lessonId) onOpenLessonStory(activeTip.lessonId);
              else onGoToAllTemplates();
            }}
            className="min-h-[44px] inline-flex items-center gap-1.5 text-xs font-bold text-[#0BFF11] hover:underline"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{activeTip.actionLabel}</span>
          </button>
        </section>
      )}
    </div>
  );
}
