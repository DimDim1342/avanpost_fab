import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Layers,
  Lock,
  MessageSquare,
  Phone,
  Plus,
  QrCode,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  AVATAR_EMOJIS,
  CATEGORY_META,
  MONTHS_NOM,
  WEEKDAYS_SHORT,
  computeEventsForYear,
} from '../data/avanpostData';
import { decryptPhoneFromCloud } from '../lib/crypto';
import {
  CollageTemplate,
  RosterMember,
  SquadCalendarEvent,
  SquadTask,
  TaskFilterId,
  TaskStatus,
  TasksSubTabId,
  UserProfile,
  UserRole,
} from '../types';

// Stage 09: Fighter-first order: Мои · Свободные · Все (+ secondary status filter)
const PRIMARY_FILTERS: Array<{ id: TaskFilterId; label: string }> = [
  { id: 'MY', label: 'Мои' },
  { id: 'FREE', label: 'Свободные' },
  { id: 'ALL', label: 'Все' },
];

const SECONDARY_FILTERS: Array<{ id: TaskFilterId; label: string }> = [
  { id: 'IN_PROGRESS', label: 'В работе' },
  { id: 'REVIEW', label: 'На проверке' },
  { id: 'DONE', label: 'Готово' },
];

const ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: 'Админ',
  TRUSTED: 'Доверенный',
  MEMBER: 'Боец',
};

function getReviewLabel(task: SquadTask): { text: string; tone: 'neutral' | 'warn' | 'ok' | 'pink' } | null {
  if (task.reviewStatus === 'PENDING_REVIEW') {
    return { text: 'На проверке', tone: 'warn' };
  }
  if (task.reviewStatus === 'CHANGES_REQUESTED') {
    return { text: 'Нужны правки', tone: 'pink' };
  }
  if (task.reviewStatus === 'APPROVED' || task.status === 'Готово') {
    return { text: 'Принято · Готово', tone: 'ok' };
  }
  return null;
}

export function TasksHubScreen({
  profile,
  subTab,
  onChangeSubTab,
  tasks,
  roster,
  customDates,
  allTemplates = [],
  focusedTaskId,
  onClearFocusedTask,
  isOnline = true,
  syncingCloud,
  onRefreshCloud,
  onSaveTask,
  onClaimTask,
  onReviewTask,
  onDeleteTask,
  onOpenTaskInTemplate,
  onOpenTaskInAi,
  onAddCustomDate,
  onUpdateRosterMember,
  onDeleteRosterMember,
  onOpenMemberTransferQr,
  onCreatePresetMemberQr,
  onOpenInviteQr,
  onShowToast,
}: {
  profile: UserProfile;
  subTab: TasksSubTabId;
  onChangeSubTab: (t: TasksSubTabId) => void;
  tasks: SquadTask[];
  roster: RosterMember[];
  customDates: SquadCalendarEvent[];
  allTemplates?: CollageTemplate[];
  focusedTaskId?: string | null;
  onClearFocusedTask?: () => void;
  isOnline?: boolean;
  syncingCloud: boolean;
  onRefreshCloud: () => void;
  onSaveTask: (task: SquadTask) => void;
  onClaimTask?: (task: SquadTask) => Promise<void> | void;
  onReviewTask?: (
    task: SquadTask,
    decision: 'SUBMIT' | 'APPROVE' | 'CHANGES_REQUESTED',
    comment?: string,
    vkUrl?: string
  ) => Promise<void> | void;
  onDeleteTask: (taskId: string) => void;
  onOpenTaskInTemplate: (task: SquadTask) => void;
  onOpenTaskInAi: (task: SquadTask) => void;
  onAddCustomDate: (ev: SquadCalendarEvent) => void;
  onUpdateRosterMember: (memberProfileId: string, patch: Partial<RosterMember>) => void;
  onDeleteRosterMember: (memberProfileId: string) => void;
  onOpenMemberTransferQr: (member: RosterMember) => void;
  onCreatePresetMemberQr: (member: RosterMember) => void;
  onOpenInviteQr: () => void;
  onShowToast: (msg: string) => void;
}) {
  const [taskFilter, setTaskFilter] = useState<TaskFilterId>('MY');
  const [highlightedTaskId, setHighlightedTaskId] = useState<string | null>(null);
  const [detailTaskId, setDetailTaskId] = useState<string | null>(null);
  const [vkDraftUrl, setVkDraftUrl] = useState('');
  const [submissionNote, setSubmissionNote] = useState('');
  const [reviewerNote, setReviewerNote] = useState('');

  // Create task modal
  const [showNewTask, setShowNewTask] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newDue, setNewDue] = useState('');
  const [newExactDateTime, setNewExactDateTime] = useState('');
  const [newLinkedTemplateId, setNewLinkedTemplateId] = useState('');

  // Calendar state
  const now = new Date();
  const [calYear, setCalYear] = useState(now.getFullYear());
  const [calMonth, setCalMonth] = useState(now.getMonth() + 1);
  const [selectedDay, setSelectedDay] = useState<number | null>(now.getDate());
  const [showAddDateModal, setShowAddDateModal] = useState(false);
  const [dateTitle, setDateTitle] = useState('');
  const [dateSubtitle, setDateSubtitle] = useState('');
  const [dateDay, setDateDay] = useState(now.getDate());
  const [dateMonth, setDateMonth] = useState(now.getMonth() + 1);

  // Admin confirmation & QR transfer modals
  const [confirmAdminTarget, setConfirmAdminTarget] = useState<RosterMember | null>(null);
  const [confirmDeleteUser, setConfirmDeleteUser] = useState<RosterMember | null>(null);
  const [showPresetQrModal, setShowPresetQrModal] = useState(false);
  const [presetNick, setPresetNick] = useState('');
  const [presetRole, setPresetRole] = useState<UserRole>('MEMBER');
  const [presetEmoji, setPresetEmoji] = useState('');

  const isPrivileged = profile.role === 'ADMIN' || profile.role === 'TRUSTED';

  useEffect(() => {
    if (focusedTaskId) {
      setHighlightedTaskId(focusedTaskId);
      setDetailTaskId(focusedTaskId);
      onChangeSubTab('FEED');
    }
  }, [focusedTaskId, onChangeSubTab]);

  const detailTask = useMemo(
    () => (detailTaskId ? tasks.find((t) => t.id === detailTaskId) || null : null),
    [detailTaskId, tasks]
  );

  useEffect(() => {
    if (detailTask) {
      setVkDraftUrl(detailTask.vkPostUrl || '');
      setSubmissionNote(detailTask.submissionComment || '');
      setReviewerNote(detailTask.reviewerComment || '');
    }
  }, [detailTask?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const takenRosterEmojis = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of roster) {
      if (m.avatarEmoji) map.set(m.avatarEmoji, m.nickname);
    }
    return map;
  }, [roster]);

  const effectivePresetEmoji =
    presetEmoji && !takenRosterEmojis.has(presetEmoji)
      ? presetEmoji
      : AVATAR_EMOJIS.find((em) => !takenRosterEmojis.has(em)) || AVATAR_EMOJIS[0];

  const presetNickTaken = useMemo(() => {
    const clean = presetNick.trim().toLowerCase();
    if (!clean) return null;
    return roster.find((m) => m.nickname.trim().toLowerCase() === clean) || null;
  }, [presetNick, roster]);

  // Stage 10: Staff workload summary ONLY for privileged leadership (never public competition ranking)
  const staffWorkloadSummary = useMemo(() => {
    const map = new Map<string, { nickname: string; activeCount: number; reviewCount: number; doneCount: number }>();
    for (const m of roster) {
      map.set(m.nickname, { nickname: m.nickname, activeCount: 0, reviewCount: 0, doneCount: 0 });
    }
    for (const t of tasks) {
      const nick = (t.assigneeNickname || '').trim();
      if (!nick) continue;
      const cur = map.get(nick) || { nickname: nick, activeCount: 0, reviewCount: 0, doneCount: 0 };
      if (t.status === 'Готово') cur.doneCount += 1;
      else if (t.reviewStatus === 'PENDING_REVIEW') cur.reviewCount += 1;
      else if (t.status === 'Взял' || t.status === 'В работе') cur.activeCount += 1;
      map.set(nick, cur);
    }
    return Array.from(map.values()).sort(
      (a, b) => b.activeCount - a.activeCount || b.reviewCount - a.reviewCount || a.nickname.localeCompare(b.nickname, 'ru')
    );
  }, [roster, tasks]);

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      const isMine =
        t.assigneeProfileId === profile.profileId ||
        (t.assigneeNickname && t.assigneeNickname === profile.nickname);
      if (taskFilter === 'FREE') return t.status === 'Свободна';
      if (taskFilter === 'MY') return Boolean(isMine) && t.status !== 'Готово';
      if (taskFilter === 'IN_PROGRESS') return t.status === 'В работе' || t.status === 'Взял';
      if (taskFilter === 'REVIEW') return t.reviewStatus === 'PENDING_REVIEW';
      if (taskFilter === 'DONE') return t.status === 'Готово';
      return true;
    });
  }, [tasks, taskFilter, profile.profileId, profile.nickname]);

  const monthEvents = useMemo(() => {
    const all = [...computeEventsForYear(calYear), ...customDates];
    return all.filter((e) => e.month === calMonth);
  }, [calYear, calMonth, customDates]);

  const calendarGridDays = useMemo(() => {
    const first = new Date(calYear, calMonth - 1, 1);
    const totalDays = new Date(calYear, calMonth, 0).getDate();
    const startOffset = (first.getDay() + 6) % 7;
    const cells: Array<number | null> = [];
    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let d = 1; d <= totalDays; d++) cells.push(d);
    return cells;
  }, [calYear, calMonth]);

  const handleCreateTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    let dueTimestampMs: number | undefined;
    let dueLabel = newDue.trim();
    let hasExactTime = false;
    if (newExactDateTime) {
      const parsed = new Date(newExactDateTime);
      if (!Number.isNaN(parsed.getTime())) {
        dueTimestampMs = parsed.getTime();
        hasExactTime = true;
        if (!dueLabel) {
          dueLabel = parsed.toLocaleString('ru-RU', {
            day: '2-digit',
            month: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
          });
        }
      }
    }

    const task: SquadTask = {
      id: `task_${Date.now()}`,
      title: newTitle.trim(),
      description: newDesc.trim(),
      dueDateLabel: dueLabel,
      dueTimestampMs,
      hasExactTime,
      deadlineVersion: dueTimestampMs ? 1 : undefined,
      linkedTemplateId: newLinkedTemplateId || undefined,
      origin: 'STAFF',
      linkedPrompt: `${newTitle.trim()}. ${newDesc.trim()}`.trim(),
      status: 'Свободна',
      reviewStatus: 'NONE',
      createdBy: profile.nickname || 'Штаб',
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
    onSaveTask(task);
    setNewTitle('');
    setNewDesc('');
    setNewDue('');
    setNewExactDateTime('');
    setNewLinkedTemplateId('');
    setShowNewTask(false);
    onShowToast('Задача добавлена в ленту');
  };

  const changeTaskStatus = (task: SquadTask, nextStatus: TaskStatus, claimSelf = false) => {
    if (nextStatus === 'Взял' && claimSelf && onClaimTask) {
      onClaimTask(task);
      return;
    }
    onSaveTask({
      ...task,
      status: nextStatus,
      reviewStatus: nextStatus === 'Свободна' ? 'NONE' : nextStatus === 'Готово' ? 'APPROVED' : task.reviewStatus,
      assigneeNickname:
        nextStatus === 'Свободна'
          ? ''
          : claimSelf
          ? profile.nickname
          : task.assigneeNickname || profile.nickname,
      assigneeProfileId:
        nextStatus === 'Свободна'
          ? ''
          : claimSelf
          ? profile.profileId
          : task.assigneeProfileId || profile.profileId,
      updatedAtMs: Date.now(),
    });
  };

  const handleCreateTaskFromEvent = (ev: SquadCalendarEvent) => {
    const dateLabel = `${String(ev.day).padStart(2, '0')}.${String(ev.month).padStart(2, '0')}`;
    const isBday = ev.category.startsWith('BIRTHDAY');
    const newTask: SquadTask = {
      id: `cal_${ev.id}_${calYear}`,
      title: `${isBday ? 'Пост к ДР' : 'Пост к дате'}: ${ev.title}`,
      description: ev.subtitle || `Подготовить текст и визуал к ${dateLabel}`,
      dueDateLabel: dateLabel,
      dueTimestampMs: new Date(calYear, ev.month - 1, ev.day).getTime(),
      hasExactTime: false,
      origin: 'CALENDAR',
      calendarEventId: ev.id,
      linkedPrompt: isBday
        ? `Напиши поздравительный пост (${dateLabel}) для: ${ev.title} (${ev.subtitle}).`
        : `Напиши пост к дате ${dateLabel}: ${ev.title} (${ev.subtitle}).`,
      status: 'Свободна',
      reviewStatus: 'NONE',
      createdBy: profile.nickname || 'Календарь',
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
    onSaveTask(newTask);
    onChangeSubTab('FEED');
    setTaskFilter('FREE');
    setHighlightedTaskId(newTask.id);
    onShowToast('Задача создана из календаря');
  };

  const handleCreateCustomDate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dateTitle.trim()) return;
    onAddCustomDate({
      id: `custom_dt_${Date.now()}`,
      month: dateMonth,
      day: dateDay,
      title: dateTitle.trim(),
      subtitle: dateSubtitle.trim() || 'Добавлено в календарь отряда',
      category: 'CUSTOM',
      sourceTag: 'Своя дата',
    });
    setDateTitle('');
    setDateSubtitle('');
    setShowAddDateModal(false);
    onShowToast('Дата добавлена в календарь');
  };

  const closeDetailModal = () => {
    setDetailTaskId(null);
    onClearFocusedTask?.();
  };

  const renderTaskDetailContent = (task: SquadTask, inlinePane = false) => {
    const isMine =
      task.assigneeProfileId === profile.profileId ||
      (task.assigneeNickname && task.assigneeNickname === profile.nickname);

    return (
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-[#0BFF11]">
              {task.status}
              {task.dueDateLabel ? ` · до ${task.dueDateLabel}` : ''}
            </p>
            <h3 className="text-base font-extrabold text-white mt-0.5">{task.title}</h3>
          </div>
          {!inlinePane && (
            <button
              type="button"
              onClick={closeDetailModal}
              className="p-1.5 rounded-lg bg-[#151D22] text-[#A7B5BC]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {!isOnline && (
          <div className="rounded-xl border border-[#FF009D]/40 bg-[#151D22] p-2.5 flex items-center gap-2 text-xs text-[#A7B5BC]">
            <AlertCircle className="w-4 h-4 text-[#FF009D] shrink-0" />
            <span>Вы офлайн: действие сохранится локально и отправится в Штаб при появлении сети.</span>
          </div>
        )}

        {task.description && (
          <p className="text-xs text-[#A7B5BC] leading-relaxed whitespace-pre-wrap">
            {task.description}
          </p>
        )}

        {task.assigneeNickname && (
          <p className="text-xs text-white font-semibold">
            Ответственный: <span className="text-[#0BFF11]">{task.assigneeNickname}</span>
          </p>
        )}

        {task.reviewStatus === 'CHANGES_REQUESTED' && task.reviewerComment && (
          <div className="rounded-xl border border-[#FF009D] bg-[#151D22] p-3 text-xs text-white space-y-1">
            <p className="font-bold text-[#FF009D]">Нужны правки ({task.reviewedByNickname || 'Штаб'}):</p>
            <p>{task.reviewerComment}</p>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              if (!inlinePane) closeDetailModal();
              onOpenTaskInTemplate(task);
            }}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-xs font-bold text-white hover:border-[#01A824]"
          >
            <Layers className="w-4 h-4 text-[#0BFF11]" />
            <span>Открыть шаблон</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (!inlinePane) closeDetailModal();
              onOpenTaskInAi(task);
            }}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-xs font-bold text-white hover:border-[#01A824]"
          >
            <Sparkles className="w-4 h-4 text-[#0BFF11]" />
            <span>Написать текст</span>
          </button>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-bold text-[#A7B5BC]">Ссылка на пост ВК (если уже опубликован)</label>
          <div className="flex gap-2">
            <input
              type="url"
              value={vkDraftUrl}
              onChange={(e) => setVkDraftUrl(e.target.value)}
              placeholder="https://vk.com/wall..."
              className="flex-1 min-w-0 min-h-[42px] rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-xs text-white outline-none focus:border-[#0BFF11]"
            />
            <button
              type="button"
              onClick={() => {
                onSaveTask({ ...task, vkPostUrl: vkDraftUrl.trim(), updatedAtMs: Date.now() });
                onShowToast('Ссылка на пост сохранена');
              }}
              className="rounded-xl border border-[#232F36] bg-[#151D22] px-3 text-xs font-bold text-[#0BFF11] shrink-0"
            >
              Сохранить
            </button>
          </div>
        </div>

        <div className="space-y-2.5 border-t border-[#232F36] pt-3">
          {task.status === 'Свободна' && (
            <button
              type="button"
              onClick={() => changeTaskStatus(task, 'Взял', true)}
              className="w-full min-h-[48px] rounded-xl bg-[#0BFF11] py-3 text-sm font-extrabold text-[#070B0D]"
            >
              Взять задачу себе
            </button>
          )}

          {(task.status === 'Взял' || task.status === 'В работе') &&
            (isMine || isPrivileged) &&
            task.reviewStatus !== 'PENDING_REVIEW' && (
              <div className="space-y-2">
                <textarea
                  rows={2}
                  value={submissionNote}
                  onChange={(e) => setSubmissionNote(e.target.value)}
                  placeholder="Комментарий к сдаче (что готово, что приложил)..."
                  className="w-full rounded-xl border border-[#232F36] bg-[#151D22] p-2.5 text-xs text-white outline-none focus:border-[#0BFF11]"
                />
                <div className="grid grid-cols-1 @md:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (onReviewTask) {
                        onReviewTask(task, 'SUBMIT', submissionNote.trim(), vkDraftUrl.trim());
                      } else {
                        onSaveTask({
                          ...task,
                          status: 'В работе',
                          reviewStatus: 'PENDING_REVIEW',
                          submissionComment: submissionNote.trim() || undefined,
                          submissionVersion: (task.submissionVersion || 0) + 1,
                          submittedAtMs: Date.now(),
                          vkPostUrl: vkDraftUrl.trim() || task.vkPostUrl,
                          updatedAtMs: Date.now(),
                        });
                      }
                    }}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0BFF11] px-3 py-2 text-xs font-extrabold text-[#070B0D]"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Отправить на проверку</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => changeTaskStatus(task, 'Готово')}
                    className="min-h-[44px] rounded-xl border border-[#01A824] bg-[#151D22] px-3 py-2 text-xs font-bold text-[#0BFF11]"
                  >
                    Отметить готовой
                  </button>
                </div>
              </div>
            )}

          {isPrivileged && task.reviewStatus === 'PENDING_REVIEW' && (
            <div className="rounded-xl border border-[#01A824] bg-[#151D22] p-3 space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#0BFF11]">
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Проверка работы комсоставом</span>
              </div>
              {task.submissionComment && (
                <p className="text-xs text-white bg-[#0E1417] rounded-lg p-2">
                  {task.submissionComment}
                </p>
              )}
              <textarea
                rows={2}
                value={reviewerNote}
                onChange={(e) => setReviewerNote(e.target.value)}
                placeholder="Комментарий (обязателен при возврате на доработку)"
                className="w-full rounded-xl border border-[#232F36] bg-[#0E1417] p-2.5 text-xs text-white outline-none focus:border-[#0BFF11]"
              />
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (onReviewTask) {
                      onReviewTask(task, 'APPROVE', reviewerNote.trim());
                    } else {
                      onSaveTask({
                        ...task,
                        status: 'Готово',
                        reviewStatus: 'APPROVED',
                        reviewedByNickname: profile.nickname,
                        reviewedAtMs: Date.now(),
                        updatedAtMs: Date.now(),
                      });
                    }
                  }}
                  className="min-h-[42px] rounded-xl bg-[#0BFF11] py-2 text-xs font-extrabold text-[#070B0D]"
                >
                  Принять ✓
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!reviewerNote.trim()) {
                      onShowToast('Напишите, что именно нужно поправить');
                      return;
                    }
                    if (onReviewTask) {
                      onReviewTask(task, 'CHANGES_REQUESTED', reviewerNote.trim());
                    } else {
                      onSaveTask({
                        ...task,
                        status: 'В работе',
                        reviewStatus: 'CHANGES_REQUESTED',
                        reviewerComment: reviewerNote.trim(),
                        reviewedByNickname: profile.nickname,
                        reviewedAtMs: Date.now(),
                        updatedAtMs: Date.now(),
                      });
                    }
                  }}
                  className="min-h-[42px] rounded-xl border border-[#FF009D] bg-[#0E1417] py-2 text-xs font-bold text-[#FF009D]"
                >
                  На доработку
                </button>
              </div>
            </div>
          )}

          {task.status !== 'Свободна' && (isMine || isPrivileged) && (
            <button
              type="button"
              onClick={() => changeTaskStatus(task, 'Свободна')}
              className="w-full min-h-[40px] rounded-xl border border-[#232F36] bg-[#151D22] py-2 text-xs font-semibold text-[#A7B5BC]"
            >
              Освободить задачу
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="px-3 @md:px-5 @4xl:px-6 py-3.5 space-y-3.5 max-w-6xl mx-auto">
      {/* Sub-navigation + Refresh */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex-1 grid grid-cols-3 gap-1.5">
          {[
            { id: 'FEED' as const, label: 'Задачи' },
            { id: 'CALENDAR' as const, label: 'Календарь' },
            { id: 'STAFF' as const, label: `Штаб (${roster.length})` },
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
          className="min-h-[40px] inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl border border-[#232F36] bg-[#0E1417] text-xs font-bold text-[#0BFF11] shrink-0 disabled:opacity-50"
          title="Обновить с сервера"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncingCloud ? 'animate-spin' : ''}`} />
          <span className="hidden @md:inline">Обновить</span>
        </button>
      </div>

      {/* FEED SUBTAB */}
      {subTab === 'FEED' && (
        <div className="space-y-3">
          {/* Primary Filters: Мои · Свободные · Все */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
              {PRIMARY_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setTaskFilter(f.id)}
                  className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                    taskFilter === f.id
                      ? 'bg-[#151D22] border border-[#0BFF11] text-[#0BFF11]'
                      : 'border border-[#232F36] bg-[#0E1417] text-[#A7B5BC]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {isPrivileged && (
              <button
                type="button"
                onClick={() => setShowNewTask(true)}
                className="min-h-[38px] shrink-0 inline-flex items-center gap-1 rounded-xl bg-[#0BFF11] px-3 py-1.5 text-xs font-extrabold text-[#070B0D]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Задача</span>
              </button>
            )}
          </div>

          {/* Secondary Status Row */}
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
            {SECONDARY_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setTaskFilter(f.id)}
                className={`shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                  taskFilter === f.id
                    ? 'bg-[#151D22] border border-[#01A824] text-white'
                    : 'border border-[#232F36] bg-[#0E1417] text-[#A7B5BC]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Master-Detail Split View on Tablet Landscape (@4xl), single column + modal on Phone & Tablet Portrait */}
          <div className="grid grid-cols-1 @4xl:grid-cols-[1fr_370px] gap-4 items-start">
            <div>
              {filteredTasks.length === 0 ? (
                <div className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-7 text-center space-y-2.5">
                  <CheckCircle2 className="w-8 h-8 text-[#A7B5BC] mx-auto" />
                  <p className="text-sm font-bold text-white">
                    {taskFilter === 'MY' ? 'У вас пока нет активных задач' : 'Задач в этой категории нет'}
                  </p>
                  <p className="text-xs text-[#A7B5BC]">
                    {taskFilter === 'MY'
                      ? 'Загляните во вкладку «Свободные», чтобы взять задачу или пост к дате из календаря.'
                      : 'Ближайшие события за 7 дней из календаря появляются здесь автоматически.'}
                  </p>
                  {taskFilter === 'MY' && (
                    <button
                      type="button"
                      onClick={() => setTaskFilter('FREE')}
                      className="inline-flex items-center justify-center rounded-xl bg-[#0BFF11] px-4 py-2 text-xs font-extrabold text-[#070B0D]"
                    >
                      Посмотреть свободные задачи
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredTasks.map((task) => {
                    const isMine =
                      task.assigneeProfileId === profile.profileId ||
                      (task.assigneeNickname && task.assigneeNickname === profile.nickname);
                    const isSelected = detailTaskId === task.id;
                    const isHighlighted = highlightedTaskId === task.id;
                    const reviewBadge = getReviewLabel(task);

                    return (
                      <div
                        key={task.id}
                        className={`rounded-2xl border p-3.5 space-y-2.5 transition ${
                          isSelected
                            ? 'border-[#0BFF11] bg-[#10191D]'
                            : isHighlighted
                            ? 'border-[#01A824] bg-[#0E1417]'
                            : 'border-[#232F36] bg-[#0E1417]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setDetailTaskId(task.id)}
                          className="w-full text-left space-y-1.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 space-y-1">
                              <p className="text-[11px] font-bold text-[#A7B5BC] truncate">
                                {task.origin === 'CALENDAR'
                                  ? 'Календарь'
                                  : task.origin === 'IDEA'
                                  ? 'Из идей'
                                  : 'Задача штаба'}
                                {task.dueDateLabel ? ` · ${task.dueDateLabel}` : ''}
                                {task.assigneeNickname ? ` · ${task.assigneeNickname}` : ''}
                              </p>
                              <h3 className="text-sm font-extrabold text-white leading-snug">{task.title}</h3>
                            </div>

                            <span
                              className={`text-[11px] font-bold shrink-0 ${
                                reviewBadge?.tone === 'pink'
                                  ? 'text-[#FF009D]'
                                  : reviewBadge?.tone === 'ok'
                                  ? 'text-[#0BFF11]'
                                  : reviewBadge?.tone === 'warn'
                                  ? 'text-amber-300'
                                  : task.status === 'Свободна'
                                  ? 'text-[#A7B5BC]'
                                  : 'text-[#0BFF11]'
                              }`}
                            >
                              {reviewBadge ? reviewBadge.text : task.status}
                            </span>
                          </div>

                          {task.description && (
                            <p className="text-xs text-[#A7B5BC] leading-relaxed line-clamp-2">{task.description}</p>
                          )}
                        </button>

                        {task.reviewStatus === 'CHANGES_REQUESTED' && task.reviewerComment && (
                          <div className="rounded-xl border border-[#FF009D]/50 bg-[#151D22] p-2.5 text-xs text-white">
                            <span className="font-bold text-[#FF009D]">Комментарий Штаба: </span>
                            {task.reviewerComment}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          {task.status === 'Свободна' && (
                            <button
                              type="button"
                              onClick={() => changeTaskStatus(task, 'Взял', true)}
                              className="min-h-[38px] rounded-xl bg-[#0BFF11] px-3.5 py-1.5 text-xs font-extrabold text-[#070B0D]"
                            >
                              Взять задачу
                            </button>
                          )}
                          {(task.status === 'Взял' || task.status === 'В работе') && (isMine || isPrivileged) && (
                            <button
                              type="button"
                              onClick={() => setDetailTaskId(task.id)}
                              className="min-h-[38px] rounded-xl bg-[#0BFF11] px-3 py-1.5 text-xs font-extrabold text-[#070B0D]"
                            >
                              Открыть и сдать
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenTaskInTemplate(task)}
                            className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-[#232F36] bg-[#151D22] px-2.5 py-1.5 text-xs font-bold text-white hover:border-[#01A824]"
                          >
                            <Layers className="w-3.5 h-3.5 text-[#0BFF11]" />
                            <span>Шаблон</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenTaskInAi(task)}
                            className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-[#232F36] bg-[#151D22] px-2.5 py-1.5 text-xs font-bold text-white hover:border-[#01A824]"
                          >
                            <Sparkles className="w-3.5 h-3.5 text-[#0BFF11]" />
                            <span>Текст</span>
                          </button>
                          {isPrivileged && (
                            <button
                              type="button"
                              onClick={() => onDeleteTask(task.id)}
                              className="ml-auto p-2 rounded-lg text-[#A7B5BC] hover:text-[#FF009D]"
                              aria-label="Удалить задачу"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right Pane on Tablet Landscape (@4xl): Sticky Task Details & Review */}
            <aside className="hidden @4xl:block sticky top-4 rounded-2xl border border-[#232F36] bg-[#0E1417] p-5">
              {detailTask ? (
                renderTaskDetailContent(detailTask, true)
              ) : (
                <div className="py-10 text-center space-y-2">
                  <CheckCircle2 className="w-8 h-8 text-[#0BFF11]/70 mx-auto" />
                  <p className="text-sm font-bold text-white">Детали и проверка задачи</p>
                  <p className="text-xs text-[#A7B5BC] leading-relaxed">
                    Выберите любую карточку слева, чтобы прикрепить ссылку на пост ВК, открыть шаблон или отправить работу в Штаб.
                  </p>
                </div>
              )}
            </aside>
          </div>
        </div>
      )}

      {/* CALENDAR SUBTAB */}
      {subTab === 'CALENDAR' && (
        <div className="grid grid-cols-1 @4xl:grid-cols-[350px_1fr] gap-4 items-start">
          <div className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  if (calMonth === 1) {
                    setCalMonth(12);
                    setCalYear((y) => y - 1);
                  } else {
                    setCalMonth((m) => m - 1);
                  }
                  setSelectedDay(null);
                }}
                className="p-2 rounded-xl bg-[#151D22] border border-[#232F36] text-white"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <div className="text-center">
                <p className="text-sm font-extrabold text-white">
                  {MONTHS_NOM[calMonth - 1]} {calYear}
                </p>
                <p className="text-[11px] text-[#A7B5BC]">Событий в месяце: {monthEvents.length}</p>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowAddDateModal(true)}
                  className="p-2 rounded-xl bg-[#0BFF11] text-[#070B0D]"
                  title="Добавить свою дату"
                >
                  <Plus className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (calMonth === 12) {
                      setCalMonth(1);
                      setCalYear((y) => y + 1);
                    } else {
                      setCalMonth((m) => m + 1);
                    }
                    setSelectedDay(null);
                  }}
                  className="p-2 rounded-xl bg-[#151D22] border border-[#232F36] text-white"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center">
              {WEEKDAYS_SHORT.map((wd) => (
                <div key={wd} className="text-[10px] font-bold text-[#A7B5BC] py-1">
                  {wd}
                </div>
              ))}
              {calendarGridDays.map((dayNum, idx) => {
                if (!dayNum) return <div key={`empty_${idx}`} />;
                const dayEvents = monthEvents.filter((e) => e.day === dayNum);
                const isToday =
                  calYear === now.getFullYear() &&
                  calMonth === now.getMonth() + 1 &&
                  dayNum === now.getDate();
                const isSelected = selectedDay === dayNum;
                const hasBday = dayEvents.some((e) => e.category.startsWith('BIRTHDAY'));
                return (
                  <button
                    key={dayNum}
                    type="button"
                    onClick={() => setSelectedDay(selectedDay === dayNum ? null : dayNum)}
                    className={`relative rounded-xl py-2 text-xs font-bold transition ${
                      isSelected
                        ? 'bg-[#0BFF11] text-[#070B0D]'
                        : isToday
                        ? 'border border-[#0BFF11] bg-[#151D22] text-white'
                        : dayEvents.length > 0
                        ? 'bg-[#151D22] text-white border border-[#232F36]'
                        : 'text-[#A7B5BC]'
                    }`}
                  >
                    {dayNum}
                    {dayEvents.length > 0 && (
                      <span
                        className={`block mx-auto mt-0.5 w-1.5 h-1.5 rounded-full ${
                          isSelected
                            ? 'bg-[#070B0D]'
                            : hasBday
                            ? 'bg-[#FF009D]'
                            : 'bg-[#0BFF11]'
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            {(selectedDay ? monthEvents.filter((e) => e.day === selectedDay) : monthEvents).map((ev) => {
              const meta = CATEGORY_META[ev.category] || CATEGORY_META.CUSTOM;
              const dateLabel = `${String(ev.day).padStart(2, '0')}.${String(ev.month).padStart(2, '0')}`;
              return (
                <div
                  key={ev.id}
                  className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-3.5 space-y-2"
                >
                  <div className="min-w-0">
                    <p className="text-[11px] font-mono font-bold text-[#0BFF11]">
                      {dateLabel} · {meta.badge}
                    </p>
                    <h4 className="text-sm font-extrabold text-white">{ev.title}</h4>
                    {ev.subtitle && <p className="text-xs text-[#A7B5BC]">{ev.subtitle}</p>}
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleCreateTaskFromEvent(ev)}
                      className="rounded-xl bg-[#151D22] border border-[#232F36] px-3 py-1.5 text-xs font-bold text-[#0BFF11] hover:border-[#01A824]"
                    >
                      Создать задачу
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenTaskInAi({
                          id: `tmp_${ev.id}`,
                          title: ev.title,
                          description: ev.subtitle,
                          origin: 'CALENDAR',
                          linkedPrompt: `Напиши пост к дате ${dateLabel}: ${ev.title} (${ev.subtitle}).`,
                          status: 'Свободна',
                          createdBy: 'Календарь',
                          createdAtMs: Date.now(),
                          updatedAtMs: Date.now(),
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-xl bg-[#151D22] border border-[#232F36] px-3 py-1.5 text-xs font-bold text-white"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#0BFF11]" />
                      <span>Текст в ИИ</span>
                    </button>
                  </div>
                </div>
              );
            })}
            {selectedDay && monthEvents.filter((e) => e.day === selectedDay).length === 0 && (
              <div className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-4 text-center text-xs text-[#A7B5BC]">
                На {selectedDay} {MONTHS_NOM[calMonth - 1].toLowerCase()} событий нет.{' '}
                <button
                  type="button"
                  onClick={() => setSelectedDay(null)}
                  className="text-[#0BFF11] font-bold ml-1"
                >
                  Показать весь месяц
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* STAFF SUBTAB */}
      {subTab === 'STAFF' && (
        <div className="space-y-3">
          {/* Stage 10: Staff Workload Summary ONLY for Admin / Trusted (NO competition leaderboard for fighters) */}
          {isPrivileged && (
            <div className="rounded-2xl border border-[#01A824] bg-[#0E1417] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#0BFF11]">
                  Нагрузка Штаба (для комсостава)
                </h3>
                <button
                  type="button"
                  onClick={onRefreshCloud}
                  disabled={syncingCloud}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0BFF11]"
                >
                  <RefreshCw className={`w-3 h-3 ${syncingCloud ? 'animate-spin' : ''}`} />
                  <span>Обновить</span>
                </button>
              </div>
              {staffWorkloadSummary.length === 0 ? (
                <p className="text-xs text-[#A7B5BC]">Нет активных назначений.</p>
              ) : (
                <div className="space-y-1.5">
                  {staffWorkloadSummary.map((row) => (
                    <div
                      key={row.nickname}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2"
                    >
                      <span className="text-xs font-bold text-white truncate">{row.nickname}</span>
                      <span className="text-[11px] font-mono shrink-0 text-[#A7B5BC]">
                        В работе: {row.activeCount} · На проверке: {row.reviewCount} · Готово: {row.doneCount}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {isPrivileged && (
            <div className={`grid gap-2 ${profile.role === 'ADMIN' ? 'grid-cols-2' : 'grid-cols-1'}`}>
              <button
                type="button"
                onClick={onOpenInviteQr}
                className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl bg-[#0BFF11] py-2.5 px-3 text-xs font-extrabold text-[#070B0D]"
              >
                <QrCode className="w-4 h-4 shrink-0" />
                <span>Пригласить (QR)</span>
              </button>
              {profile.role === 'ADMIN' && (
                <button
                  type="button"
                  onClick={() => {
                    setPresetNick('');
                    setPresetRole('MEMBER');
                    setPresetEmoji(AVATAR_EMOJIS.find((em) => !takenRosterEmojis.has(em)) || AVATAR_EMOJIS[0]);
                    setShowPresetQrModal(true);
                  }}
                  className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl border border-[#01A824] bg-[#151D22] py-2.5 px-3 text-xs font-extrabold text-[#0BFF11]"
                >
                  <UserPlus className="w-4 h-4 shrink-0" />
                  <span>Выдать аккаунт QR</span>
                </button>
              )}
            </div>
          )}

          {roster.length === 0 ? (
            <div className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-8 text-center space-y-2">
              <Users className="w-8 h-8 text-[#A7B5BC] mx-auto" />
              <p className="text-sm font-bold text-white">Список Штаба пока пуст</p>
              <p className="text-xs text-[#A7B5BC]">
                Нажмите «Обновить» или сохраните свой профиль для синхронизации.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 @2xl:grid-cols-2 gap-3">
              {roster.map((member) => {
                const decryptedPhone = decryptPhoneFromCloud(member.phoneEncrypted);
                const memberTasks = tasks.filter(
                  (t) =>
                    t.status !== 'Готово' &&
                    (t.assigneeProfileId === member.profileId ||
                      (t.assigneeNickname && t.assigneeNickname === member.nickname))
                );
                const isSelf = member.profileId === profile.profileId || member.nickname === profile.nickname;
                const deviceCount = Math.max(1, member.linkedDeviceIds?.length || 1);

                return (
                  <div
                    key={member.profileId}
                    className={`rounded-2xl border bg-[#0E1417] p-3.5 space-y-2.5 ${
                      member.isBlocked ? 'border-[#FF009D]/70 opacity-75' : 'border-[#232F36]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-3 min-w-0">
                        {member.avatarPhotoDataUrl ? (
                          <img
                            src={member.avatarPhotoDataUrl}
                            alt={member.nickname}
                            className="w-11 h-11 rounded-xl object-cover border border-[#232F36] shrink-0"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-xl bg-[#151D22] border border-[#232F36] flex items-center justify-center text-xl shrink-0">
                            {member.avatarEmoji || '⚡'}
                          </div>
                        )}

                        <div className="min-w-0">
                          <p className="text-sm font-extrabold text-white truncate">
                            {member.nickname}
                            {isSelf ? ' (Вы)' : ''}
                          </p>
                          <p className="text-[11px] text-[#A7B5BC]">
                            <span
                              className={
                                member.role === 'ADMIN'
                                  ? 'text-[#0BFF11] font-bold'
                                  : member.role === 'TRUSTED'
                                  ? 'text-white font-semibold'
                                  : ''
                              }
                            >
                              {ROLE_LABELS[member.role]}
                            </span>
                            {deviceCount > 1 ? ` · ${deviceCount} устр.` : ''}
                            {member.isBlocked ? ' · Заблокирован' : ''}
                          </p>
                        </div>
                      </div>

                      {profile.role === 'ADMIN' && (
                        <button
                          type="button"
                          onClick={() => onOpenMemberTransferQr(member)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#232F36] bg-[#151D22] px-2.5 py-1.5 text-[11px] font-bold text-[#0BFF11] shrink-0 hover:border-[#01A824]"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          <span>QR</span>
                        </button>
                      )}
                    </div>

                    {(member.vkUrl || decryptedPhone) && (
                      <div className="flex flex-wrap gap-2">
                        {member.vkUrl && (
                          <a
                            href={member.vkUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-[#232F36] bg-[#151D22] px-2.5 py-1 text-xs font-bold text-[#0BFF11]"
                          >
                            <span>Профиль ВК</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                        {decryptedPhone && (
                          <a
                            href={`tel:${decryptedPhone.replace(/[^+\d]/g, '')}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#232F36] bg-[#151D22] px-2.5 py-1 text-xs font-bold text-white"
                          >
                            <Phone className="w-3 h-3 text-[#0BFF11]" />
                            <span>{decryptedPhone}</span>
                          </a>
                        )}
                      </div>
                    )}

                    {memberTasks.length > 0 && (
                      <div className="space-y-1">
                        <p className="text-[11px] font-bold text-[#A7B5BC]">
                          Взятые задачи ({memberTasks.length}):
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {memberTasks.map((mt) => (
                            <button
                              key={mt.id}
                              type="button"
                              onClick={() => {
                                setHighlightedTaskId(mt.id);
                                setDetailTaskId(mt.id);
                                setTaskFilter('ALL');
                                onChangeSubTab('FEED');
                              }}
                              className="rounded-lg border border-[#232F36] bg-[#151D22] px-2.5 py-1 text-[11px] font-semibold text-white hover:border-[#0BFF11] text-left"
                            >
                              {mt.title}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {profile.role === 'ADMIN' && !isSelf && (
                      <div className="border-t border-[#232F36] pt-2.5 flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateRosterMember(member.profileId, {
                              role: member.role === 'TRUSTED' ? 'MEMBER' : 'TRUSTED',
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-[#232F36] bg-[#151D22] px-2.5 py-1 text-[11px] font-bold text-white"
                        >
                          <UserCheck className="w-3.5 h-3.5 text-[#0BFF11]" />
                          <span>
                            {member.role === 'TRUSTED' ? 'Сделать Бойцом' : 'Сделать Доверенным'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setConfirmAdminTarget(member)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#232F36] bg-[#151D22] px-2.5 py-1 text-[11px] font-bold text-[#0BFF11]"
                        >
                          <ShieldAlert className="w-3.5 h-3.5" />
                          <span>Передать Админа</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            onUpdateRosterMember(member.profileId, { isBlocked: !member.isBlocked })
                          }
                          className="rounded-lg border border-[#232F36] bg-[#151D22] px-2.5 py-1 text-[11px] font-bold text-[#FF009D]"
                        >
                          {member.isBlocked ? 'Разблокировать' : 'Заблокировать'}
                        </button>

                        <button
                          type="button"
                          onClick={() => setConfirmDeleteUser(member)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#FF009D]/50 bg-[#151D22] px-2.5 py-1 text-[11px] font-bold text-[#FF009D]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Удалить</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Stage 09 & 11: Task Detail & Review Modal for Phone & Tablet Portrait (< 896px) */}
      {detailTask && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-end @md:items-center justify-center p-0 @md:p-4 @4xl:hidden">
          <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-t-3xl @md:rounded-2xl border border-[#232F36] bg-[#0E1417] p-5">
            {renderTaskDetailContent(detailTask, false)}
          </div>
        </div>
      )}

      {/* New Task Modal */}
      {showNewTask && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateTask}
            className="w-full max-w-sm rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-white">Новая задача в ленту</h3>
              <button
                type="button"
                onClick={() => setShowNewTask(false)}
                className="p-1.5 rounded-lg bg-[#151D22] text-[#A7B5BC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Название поста или съёмки *"
              className="w-full min-h-[42px] rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-sm text-white outline-none focus:border-[#0BFF11]"
            />
            <textarea
              rows={3}
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Что нужно снять, кого отметить, детали..."
              className="w-full rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-sm text-white outline-none focus:border-[#0BFF11]"
            />
            <input
              type="text"
              value={newDue}
              onChange={(e) => setNewDue(e.target.value)}
              placeholder="Подпись дедлайна (например: 25.04)"
              className="w-full min-h-[42px] rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-sm text-white outline-none focus:border-[#0BFF11]"
            />
            <div>
              <label className="block text-[11px] font-bold text-[#A7B5BC] mb-1">
                Точное время (для push за 24ч и 2ч)
              </label>
              <input
                type="datetime-local"
                value={newExactDateTime}
                onChange={(e) => setNewExactDateTime(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-xs text-white outline-none focus:border-[#0BFF11]"
              />
            </div>
            {allTemplates.length > 0 && (
              <div>
                <label className="block text-[11px] font-bold text-[#A7B5BC] mb-1">
                  Рекомендуемый шаблон (необязательно)
                </label>
                <select
                  value={newLinkedTemplateId}
                  onChange={(e) => setNewLinkedTemplateId(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-xs text-white outline-none"
                >
                  <option value="">Выберет боец</option>
                  {allTemplates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-[#0BFF11] py-2.5 text-sm font-extrabold text-[#070B0D]"
            >
              Опубликовать задачу
            </button>
          </form>
        </div>
      )}

      {/* Custom Date Modal */}
      {showAddDateModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateCustomDate}
            className="w-full max-w-sm rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-white">Добавить дату в календарь</h3>
              <button
                type="button"
                onClick={() => setShowAddDateModal(false)}
                className="p-1.5 rounded-lg bg-[#151D22] text-[#A7B5BC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                min={1}
                max={31}
                value={dateDay}
                onChange={(e) => setDateDay(Number(e.target.value))}
                className="rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-sm text-white"
              />
              <select
                value={dateMonth}
                onChange={(e) => setDateMonth(Number(e.target.value))}
                className="rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-sm text-white"
              >
                {MONTHS_NOM.map((m, i) => (
                  <option key={m} value={i + 1}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <input
              type="text"
              value={dateTitle}
              onChange={(e) => setDateTitle(e.target.value)}
              placeholder="Событие или имя *"
              className="w-full rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-sm text-white outline-none focus:border-[#0BFF11]"
            />
            <input
              type="text"
              value={dateSubtitle}
              onChange={(e) => setDateSubtitle(e.target.value)}
              placeholder="Пояснение (необязательно)"
              className="w-full rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-sm text-white outline-none focus:border-[#0BFF11]"
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-[#0BFF11] py-2.5 text-sm font-extrabold text-[#070B0D]"
            >
              Сохранить дату
            </button>
          </form>
        </div>
      )}

      {/* Admin Transfer Confirmation Modal */}
      {confirmAdminTarget && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl border border-[#FF009D] bg-[#0E1417] p-5 space-y-4">
            <div className="flex items-center gap-2.5 text-[#FF009D]">
              <ShieldAlert className="w-5 h-5 shrink-0" />
              <h3 className="text-sm font-extrabold text-white">Передать права Админа?</h3>
            </div>
            <p className="text-xs text-[#A7B5BC] leading-relaxed">
              Боец <strong className="text-white">{confirmAdminTarget.nickname}</strong> получит полные права Админа пресс-центра.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmAdminTarget(null)}
                className="flex-1 rounded-xl border border-[#232F36] bg-[#151D22] py-2.5 text-xs font-bold text-white"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdateRosterMember(confirmAdminTarget.profileId, { role: 'ADMIN' });
                  setConfirmAdminTarget(null);
                  onShowToast(`Права Админа выданы: ${confirmAdminTarget.nickname}`);
                }}
                className="flex-1 rounded-xl bg-[#FF009D] py-2.5 text-xs font-extrabold text-white"
              >
                Подтвердить
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete User Confirmation Modal */}
      {confirmDeleteUser && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl border border-[#FF009D] bg-[#0E1417] p-5 space-y-4">
            <div className="flex items-center gap-2.5 text-[#FF009D]">
              <Trash2 className="w-5 h-5 shrink-0" />
              <h3 className="text-sm font-extrabold text-white">Удалить бойца из Штаба?</h3>
            </div>
            <p className="text-xs text-[#A7B5BC] leading-relaxed">
              Пользователь <strong className="text-white">{confirmDeleteUser.nickname}</strong> будет удалён из списка отряда в облаке и освободит свой эмодзи-атар.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteUser(null)}
                className="flex-1 rounded-xl border border-[#232F36] bg-[#151D22] py-2.5 text-xs font-bold text-white"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteRosterMember(confirmDeleteUser.profileId);
                  setConfirmDeleteUser(null);
                }}
                className="flex-1 rounded-xl bg-[#FF009D] py-2.5 text-xs font-extrabold text-white"
              >
                Удалить
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Admin Create & Handover Account QR Modal */}
      {showPresetQrModal && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const cleanNick = presetNick.trim();
              if (cleanNick.length < 2) {
                onShowToast('Введите позывной (от 2 символов)');
                return;
              }
              if (presetNickTaken) {
                onShowToast(`Позывной «${presetNickTaken.nickname}» уже занят — выдайте QR прямо с его карточки`);
                return;
              }
              const newMember: RosterMember = {
                profileId: `preset_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                deviceId: `preset_dev_${Date.now()}`,
                linkedDeviceIds: [],
                nickname: cleanNick,
                role: presetRole,
                avatarEmoji: effectivePresetEmoji,
                lastSeenMillis: Date.now(),
              };
              onCreatePresetMemberQr(newMember);
              setShowPresetQrModal(false);
            }}
            className="w-full max-w-sm rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-[#0BFF11]" />
                <h3 className="text-sm font-extrabold text-white">Создать и передать аккаунт</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPresetQrModal(false)}
                className="p-1.5 rounded-lg bg-[#151D22] text-[#A7B5BC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#A7B5BC] mb-1">Позывной / Имя *</label>
              <input
                type="text"
                value={presetNick}
                onChange={(e) => setPresetNick(e.target.value)}
                placeholder="Имя или позывной бойца"
                className={`w-full rounded-xl border bg-[#151D22] px-3 py-2 text-sm text-white outline-none ${
                  presetNickTaken ? 'border-[#FF009D]' : 'border-[#232F36] focus:border-[#0BFF11]'
                }`}
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#A7B5BC] mb-1">Роль</label>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { id: 'MEMBER' as const, label: 'Боец' },
                  { id: 'TRUSTED' as const, label: 'Доверенный' },
                  { id: 'ADMIN' as const, label: 'Админ' },
                ].map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setPresetRole(r.id)}
                    className={`rounded-xl py-2 text-xs font-bold border ${
                      presetRole === r.id
                        ? 'border-[#0BFF11] bg-[#151D22] text-[#0BFF11]'
                        : 'border-[#232F36] bg-[#070B0D] text-[#A7B5BC]'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#A7B5BC] mb-1">Свободный эмодзи</label>
              <div className="grid grid-cols-8 gap-1 max-h-28 overflow-y-auto p-1 rounded-xl border border-[#232F36] bg-[#070B0D]">
                {AVATAR_EMOJIS.map((em) => {
                  const isTaken = takenRosterEmojis.has(em);
                  const selected = effectivePresetEmoji === em;
                  return (
                    <button
                      key={em}
                      type="button"
                      disabled={isTaken}
                      onClick={() => setPresetEmoji(em)}
                      className={`relative h-8 rounded-lg border text-base flex items-center justify-center ${
                        isTaken
                          ? 'border-[#232F36] opacity-30 cursor-not-allowed'
                          : selected
                          ? 'border-[#0BFF11] bg-[#151D22]'
                          : 'border-[#232F36] bg-[#0E1417]'
                      }`}
                    >
                      <span>{em}</span>
                      {isTaken && <Lock className="w-2 h-2 text-[#FF009D] absolute bottom-0.5 right-0.5" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              disabled={Boolean(presetNickTaken)}
              className="w-full rounded-xl bg-[#0BFF11] py-2.5 text-sm font-extrabold text-[#070B0D] disabled:opacity-50"
            >
              Сохранить и открыть QR
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
