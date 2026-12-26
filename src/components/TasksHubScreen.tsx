import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Layers,
  Lock,
  Phone,
  Plus,
  QrCode,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Trash2,
  Trophy,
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
import { safeExternalUrl, safePhoneUrl } from '../lib/safeUrl';
import {
  RosterMember,
  SquadCalendarEvent,
  SquadTask,
  TaskFilterId,
  TaskStatus,
  TasksSubTabId,
  UserProfile,
  UserRole,
} from '../types';

const TASK_FILTERS: Array<{ id: TaskFilterId; label: string }> = [
  { id: 'ALL', label: 'Все' },
  { id: 'FREE', label: 'Свободные' },
  { id: 'MY', label: 'Мои' },
  { id: 'IN_PROGRESS', label: 'В работе' },
  { id: 'DONE', label: 'Готово' },
];

const ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: 'Админ',
  TRUSTED: 'Доверенный',
  MEMBER: 'Боец',
};

const ONLINE_THRESHOLD_MS = 5 * 60 * 1000;
const RECENT_THRESHOLD_MS = 20 * 60 * 1000;

function formatMemberPresence(lastSeenMillis: number, nowMs: number): {
  kind: 'online' | 'recent' | 'offline';
  label: string;
} {
  if (!lastSeenMillis || !Number.isFinite(lastSeenMillis) || lastSeenMillis <= 0) {
    return { kind: 'offline', label: 'Не в сети' };
  }
  const diff = nowMs - lastSeenMillis;
  if (diff < ONLINE_THRESHOLD_MS) {
    return { kind: 'online', label: 'Онлайн' };
  }
  if (diff < RECENT_THRESHOLD_MS) {
    return { kind: 'recent', label: 'Недавно' };
  }
  const seenDate = new Date(lastSeenMillis);
  const nowDate = new Date(nowMs);
  const isToday =
    seenDate.getFullYear() === nowDate.getFullYear() &&
    seenDate.getMonth() === nowDate.getMonth() &&
    seenDate.getDate() === nowDate.getDate();
  if (isToday) {
    const time = seenDate.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    return { kind: 'offline', label: `Был(а) в ${time}` };
  }
  const date = seenDate.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' });
  return { kind: 'offline', label: `Был(а) ${date}` };
}

export function TasksHubScreen({
  profile,
  subTab,
  onChangeSubTab,
  tasks,
  roster,
  customDates,
  syncingCloud,
  onRefreshCloud,
  onSaveTask,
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
  syncingCloud: boolean;
  onRefreshCloud: () => void;
  onSaveTask: (task: SquadTask) => void;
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
  const [taskFilter, setTaskFilter] = useState<TaskFilterId>('ALL');
  const [highlightedTaskId, setHighlightedTaskId] = useState<string | null>(null);

  // Create task modal
  const [showNewTask, setShowNewTask] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newDue, setNewDue] = useState('');

  // Calendar state
  const now = new Date();
  const [clockNowMs, setClockNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setClockNowMs(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const onlineCount = useMemo(
    () =>
      roster.filter(
        (m) => m.lastSeenMillis > 0 && clockNowMs - m.lastSeenMillis < ONLINE_THRESHOLD_MS
      ).length,
    [roster, clockNowMs]
  );
  const [calYear, setCalYear] = useState(now.getFullYear());
  const [calMonth, setCalMonth] = useState(now.getMonth() + 1); // 1-12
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

  const activityStats = useMemo(() => {
    const map = new Map<string, { nickname: string; doneCount: number; activeCount: number }>();
    for (const m of roster) {
      map.set(m.nickname, { nickname: m.nickname, doneCount: 0, activeCount: 0 });
    }
    for (const t of tasks) {
      const nick = (t.assigneeNickname || '').trim();
      if (!nick) continue;
      const cur = map.get(nick) || { nickname: nick, doneCount: 0, activeCount: 0 };
      if (t.status === 'Готово') cur.doneCount += 1;
      else if (t.status === 'Взял' || t.status === 'В работе') cur.activeCount += 1;
      map.set(nick, cur);
    }
    return Array.from(map.values()).sort(
      (a, b) => b.doneCount - a.doneCount || b.activeCount - a.activeCount || a.nickname.localeCompare(b.nickname, 'ru')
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
    // Monday = 0
    const startOffset = (first.getDay() + 6) % 7;
    const cells: Array<number | null> = [];
    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let d = 1; d <= totalDays; d++) cells.push(d);
    return cells;
  }, [calYear, calMonth]);

  const handleCreateTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const task: SquadTask = {
      id: `task_${Date.now()}`,
      title: newTitle.trim(),
      description: newDesc.trim(),
      dueDateLabel: newDue.trim(),
      origin: 'STAFF',
      linkedPrompt: `${newTitle.trim()}. ${newDesc.trim()}`.trim(),
      status: 'Свободна',
      createdBy: profile.nickname || 'Штаб',
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
    onSaveTask(task);
    setNewTitle('');
    setNewDesc('');
    setNewDue('');
    setShowNewTask(false);
    onShowToast('Задача добавлена в ленту');
  };

  const changeTaskStatus = (task: SquadTask, nextStatus: TaskStatus, claimSelf = false) => {
    onSaveTask({
      ...task,
      status: nextStatus,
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
      origin: 'CALENDAR',
      calendarEventId: ev.id,
      linkedPrompt: isBday
        ? `Напиши поздравительный пост (${dateLabel}) для: ${ev.title} (${ev.subtitle}).`
        : `Напиши пост к дате ${dateLabel}: ${ev.title} (${ev.subtitle}).`,
      status: 'Свободна',
      createdBy: profile.nickname || 'Календарь',
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
    onSaveTask(newTask);
    onChangeSubTab('FEED');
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

  return (
    <div className="px-3 py-3 space-y-3">
      {/* Sub-navigation + Refresh */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex-1 grid grid-cols-3 gap-1.5">
          {[
            { id: 'FEED' as const, label: 'Лента' },
            { id: 'CALENDAR' as const, label: 'Календарь' },
            { id: 'STAFF' as const, label: `Штаб (${roster.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeSubTab(tab.id)}
              className={`rounded-xl py-2 text-xs font-bold transition ${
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
          className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl border border-[#232F36] bg-[#0E1417] text-xs font-bold text-[#0BFF11] shrink-0 disabled:opacity-50"
          title="Обновить с сервера"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncingCloud ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">Обновить</span>
        </button>
      </div>

      {/* FEED SUBTAB */}
      {subTab === 'FEED' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {TASK_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setTaskFilter(f.id)}
                  className={`shrink-0 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-bold transition ${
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
                className="shrink-0 inline-flex items-center gap-1 rounded-xl bg-[#0BFF11] px-3 py-1.5 text-xs font-extrabold text-[#070B0D]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Задача</span>
              </button>
            )}
          </div>

          {filteredTasks.length === 0 ? (
            <div className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-8 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-[#A7B5BC] mx-auto" />
              <p className="text-sm font-bold text-white">Задач в этой категории нет</p>
              <p className="text-xs text-[#A7B5BC]">
                Ближайшие события за 7 дней из календаря появляются здесь автоматически.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredTasks.map((task) => {
                const isMine =
                  task.assigneeProfileId === profile.profileId ||
                  (!task.assigneeProfileId && task.assigneeNickname && task.assigneeNickname === profile.nickname);
                const isCal = task.origin === 'CALENDAR';
                const isHighlighted = highlightedTaskId === task.id;

                return (
                  <div
                    key={task.id}
                    className={`rounded-2xl border bg-[#0E1417] p-3.5 space-y-2.5 transition ${
                      isHighlighted ? 'border-[#0BFF11]' : 'border-[#232F36]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#A7B5BC]">
                            {isCal ? (
                              <>
                                <CalendarIcon className="w-3 h-3 text-[#0BFF11]" />
                                <span>Календарь</span>
                              </>
                            ) : (
                              <span>{task.origin === 'IDEA' ? 'Из идей' : 'Задача штаба'}</span>
                            )}
                          </span>
                          {task.dueDateLabel && (
                            <span className="text-[10px] font-mono font-bold text-[#0BFF11]">
                              • {task.dueDateLabel}
                            </span>
                          )}
                        </div>
                        <h3 className="text-sm font-extrabold text-white leading-snug">{task.title}</h3>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`rounded-lg px-2 py-1 text-[10px] font-bold border ${
                            task.status === 'Готово'
                              ? 'border-[#01A824] bg-[#151D22] text-[#0BFF11]'
                              : task.status === 'Свободна'
                              ? 'border-[#232F36] bg-[#151D22] text-[#A7B5BC]'
                              : 'border-[#FF009D] bg-[#151D22] text-[#FF009D]'
                          }`}
                        >
                          {task.status}
                        </span>
                        {isPrivileged && (
                          <button
                            type="button"
                            onClick={() => onDeleteTask(task.id)}
                            className="p-1.5 rounded-lg text-[#A7B5BC] hover:text-[#FF009D]"
                            aria-label="Удалить задачу"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {task.description && (
                      <p className="text-xs text-[#A7B5BC] leading-relaxed">{task.description}</p>
                    )}

                    {task.assigneeNickname && (
                      <p className="text-[11px] font-semibold text-white">
                        Ответственный: <span className="text-[#0BFF11]">{task.assigneeNickname}</span>
                      </p>
                    )}

                    {safeExternalUrl(task.vkPostUrl) && (
                      <a
                        href={safeExternalUrl(task.vkPostUrl)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-[#232F36] bg-[#151D22] px-2.5 py-1 text-[11px] font-bold text-[#0BFF11]"
                      >
                        <span>Пост в ВК</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}

                    {/* Action buttons */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {task.status === 'Свободна' && (
                        <button
                          type="button"
                          onClick={() => changeTaskStatus(task, 'Взял', true)}
                          className="rounded-xl bg-[#0BFF11] px-3 py-1.5 text-xs font-extrabold text-[#070B0D]"
                        >
                          Взять задачу
                        </button>
                      )}
                      {task.status === 'Взял' && (isMine || isPrivileged) && (
                        <button
                          type="button"
                          onClick={() => changeTaskStatus(task, 'В работе')}
                          className="rounded-xl bg-[#0BFF11] px-3 py-1.5 text-xs font-extrabold text-[#070B0D]"
                        >
                          В работу
                        </button>
                      )}
                      {(task.status === 'Взял' || task.status === 'В работе') && (isMine || isPrivileged) && (
                        <button
                          type="button"
                          onClick={() => changeTaskStatus(task, 'Готово')}
                          className="rounded-xl border border-[#01A824] bg-[#151D22] px-3 py-1.5 text-xs font-bold text-[#0BFF11]"
                        >
                          Готово ✓
                        </button>
                      )}
                      {task.status !== 'Свободна' && (isMine || isPrivileged) && (
                        <button
                          type="button"
                          onClick={() => changeTaskStatus(task, 'Свободна')}
                          className="rounded-xl border border-[#232F36] bg-[#151D22] px-2.5 py-1.5 text-xs font-semibold text-[#A7B5BC]"
                        >
                          Освободить
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onOpenTaskInTemplate(task)}
                        className="inline-flex items-center gap-1 rounded-xl border border-[#232F36] bg-[#151D22] px-2.5 py-1.5 text-xs font-bold text-white hover:border-[#01A824]"
                      >
                        <Layers className="w-3.5 h-3.5 text-[#0BFF11]" />
                        <span>В шаблон</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenTaskInAi(task)}
                        className="inline-flex items-center gap-1 rounded-xl border border-[#232F36] bg-[#151D22] px-2.5 py-1.5 text-xs font-bold text-white hover:border-[#01A824]"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-[#0BFF11]" />
                        <span>Текст в ИИ</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* CALENDAR SUBTAB */}
      {subTab === 'CALENDAR' && (
        <div className="space-y-3">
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

            {/* Weekdays header */}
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

          {/* Events list for selected day or whole month */}
          <div className="space-y-2">
            {(selectedDay ? monthEvents.filter((e) => e.day === selectedDay) : monthEvents).map((ev) => {
              const meta = CATEGORY_META[ev.category] || CATEGORY_META.CUSTOM;
              const dateLabel = `${String(ev.day).padStart(2, '0')}.${String(ev.month).padStart(2, '0')}`;
              return (
                <div
                  key={ev.id}
                  className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-3.5 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-mono font-bold text-[#0BFF11]">
                        {dateLabel} • {meta.badge}
                      </p>
                      <h4 className="text-sm font-extrabold text-white">{ev.title}</h4>
                      {ev.subtitle && <p className="text-xs text-[#A7B5BC]">{ev.subtitle}</p>}
                    </div>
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
          {/* Admin-only Activity Rating ("Активность отряда") */}
          {profile.role === 'ADMIN' && (
            <div className="rounded-2xl border border-[#01A824] bg-[#0E1417] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-[#0BFF11]" />
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#0BFF11]">
                    Рейтинг активности отряда (только Админ)
                  </h3>
                </div>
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
              {activityStats.length === 0 ? (
                <p className="text-xs text-[#A7B5BC]">
                  Статистика появится после первых взятых и выполненных задач.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {activityStats.map((row, idx) => (
                    <div
                      key={row.nickname}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2"
                    >
                      <span className="text-xs font-bold text-white truncate">
                        {idx + 1}. {row.nickname}
                      </span>
                      <span
                        className={`text-[11px] font-mono shrink-0 ${
                          row.doneCount > 0 ? 'text-[#0BFF11] font-bold' : 'text-[#A7B5BC]'
                        }`}
                      >
                        Готово: {row.doneCount} • В работе: {row.activeCount}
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
                className="flex items-center justify-center gap-1.5 rounded-xl bg-[#0BFF11] py-2.5 px-3 text-xs font-extrabold text-[#070B0D]"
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
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-[#01A824] bg-[#151D22] py-2.5 px-3 text-xs font-extrabold text-[#0BFF11]"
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
                Нажмите «Обновить» или сохраните свой профиль для появления в облаке отряда.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between rounded-xl border border-[#232F36] bg-[#0E1417] px-3.5 py-2">
                <div className="inline-flex items-center gap-2 text-xs font-bold text-white">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      onlineCount > 0 ? 'bg-[#0BFF11]' : 'bg-[#232F36]'
                    }`}
                  />
                  <span>Сейчас онлайн: {onlineCount}</span>
                </div>
                <span className="text-[11px] text-[#A7B5BC]">Всего: {roster.length}</span>
              </div>

              {roster.map((member) => {
                const decryptedPhone = decryptPhoneFromCloud(member.phoneEncrypted);
                const presence = formatMemberPresence(member.lastSeenMillis, clockNowMs);
                const memberTasks = tasks.filter(
                  (t) =>
                    t.status !== 'Готово' &&
                    (t.assigneeProfileId === member.profileId ||
                      (!t.assigneeProfileId && t.assigneeNickname && t.assigneeNickname === member.nickname))
                );
                const isSelf = member.profileId === profile.profileId;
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
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="text-sm font-extrabold text-white truncate">
                              {member.nickname}
                              {isSelf ? ' (Вы)' : ''}
                            </p>
                            <span
                              className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold shrink-0 ${
                                presence.kind === 'online'
                                  ? 'bg-[#01A824]/20 text-[#0BFF11]'
                                  : presence.kind === 'recent'
                                  ? 'bg-[#151D22] text-white'
                                  : 'bg-[#151D22] text-[#A7B5BC]'
                              }`}
                            >
                              {presence.kind === 'online' && (
                                <span className="w-1.5 h-1.5 rounded-full bg-[#0BFF11]" />
                              )}
                              <span>{presence.label}</span>
                            </span>
                          </div>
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
                            {deviceCount > 1 ? ` • ${deviceCount} устр.` : ''}
                            {member.isBlocked ? ' • Заблокирован' : ''}
                          </p>
                        </div>
                      </div>

                      {profile.role === 'ADMIN' && (
                        <button
                          type="button"
                          onClick={() => onOpenMemberTransferQr(member)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#232F36] bg-[#151D22] px-2.5 py-1.5 text-[11px] font-bold text-[#0BFF11] shrink-0 hover:border-[#01A824]"
                          title="Выдать QR-код для переноса этого аккаунта на новое устройство"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          <span>QR аккаунта</span>
                        </button>
                      )}
                    </div>

                    {/* Contacts: VK + Decrypted Clickable Phone */}
                    {(safeExternalUrl(member.vkUrl) || safePhoneUrl(decryptedPhone)) && (
                      <div className="flex flex-wrap gap-2">
                        {safeExternalUrl(member.vkUrl) && (
                          <a
                            href={safeExternalUrl(member.vkUrl)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-[#232F36] bg-[#151D22] px-2.5 py-1 text-xs font-bold text-[#0BFF11]"
                          >
                            <span>Профиль ВК</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                        {safePhoneUrl(decryptedPhone) && (
                          <a
                            href={safePhoneUrl(decryptedPhone)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#232F36] bg-[#151D22] px-2.5 py-1 text-xs font-bold text-white"
                          >
                            <Phone className="w-3 h-3 text-[#0BFF11]" />
                            <span>{decryptedPhone}</span>
                          </a>
                        )}
                      </div>
                    )}

                    {/* Clickable active tasks taken by this member */}
                    {memberTasks.length > 0 && (
                      <div className="space-y-1">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-[#A7B5BC]">
                          Взятые задачи ({memberTasks.length}):
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {memberTasks.map((mt) => (
                            <button
                              key={mt.id}
                              type="button"
                              onClick={() => {
                                setHighlightedTaskId(mt.id);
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

                    {/* Admin Role & Access Controls */}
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

      {/* New Task Modal */}
      {showNewTask && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateTask}
            className="w-full max-w-sm rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 space-y-3.5"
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
              className="w-full rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2.5 text-sm text-white outline-none focus:border-[#0BFF11]"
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
              placeholder="Дедлайн (например: 25.04 или до пятницы)"
              className="w-full rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-sm text-white outline-none focus:border-[#0BFF11]"
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-[#0BFF11] py-2.5 text-sm font-extrabold text-[#070B0D]"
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
              Боец <strong className="text-white">{confirmAdminTarget.nickname}</strong> получит полные права Админа пресс-центра (управление ролями, доступом и публикацией).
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
              Пользователь <strong className="text-white">{confirmDeleteUser.nickname}</strong> будет удалён из списка отряда в облаке и освободит свой эмодзи-аватар.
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
                onShowToast(`Позывной «${presetNickTaken.nickname}» уже занят — выдайте QR прямо с его карточки в Штабе`);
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

            <p className="text-[11px] text-[#A7B5BC] leading-relaxed">
              Если боец уже есть в списке выше — нажмите <strong className="text-white">«QR аккаунта»</strong> на его карточке. Здесь можно создать новый именной аккаунт и сразу передать по QR.
            </p>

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
              {presetNickTaken && (
                <p className="text-[11px] text-[#FF009D] mt-1">
                  Такой позывной уже есть в Штабе — выдайте ему QR с его карточки.
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-[#A7B5BC] mb-1">Роль в иерархии</label>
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
