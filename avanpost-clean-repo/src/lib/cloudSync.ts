import {
  CollageTemplate,
  IdeaItem,
  PressGuide,
  RosterMember,
  SquadAnnouncement,
  SquadPoll,
  SquadSong,
  SquadTask,
  UserProfile,
  UserRole,
  VideoGuideItem,
} from '../types';
import {
  computeEventsForYear,
  DEFAULT_CLOUD_REPO_SLUG,
  DEFAULT_ROSTER_URL,
} from '../data/avanpostData';
import { encryptPhoneForCloud } from './crypto';

export function getEffectiveGasUrl(profile?: Pick<UserProfile, 'gasUrl'> | null): string {
  const fromProfile = (profile?.gasUrl || '').trim();
  if (fromProfile) return fromProfile;
  const fromEnv = (import.meta.env?.VITE_ROSTER_URL || '').trim();
  if (fromEnv) return fromEnv;
  return DEFAULT_ROSTER_URL;
}

export interface CloudManifest {
  schemaVersion?: number;
  versionCode?: number;
  versionName?: string;
  bridgeWebhookUrl?: string;
  announcements?: Array<{
    id: string;
    title: string;
    body: string;
    actionUrl?: string;
    createdAtMillis?: number;
  }>;
}

// Fetch via GitHub Contents API with Accept: raw + cache: no-store so we bypass the 5-minute raw.githubusercontent.com CDN cache!
async function fetchGitHubFileNoCache<T>(repoSlug: string, path: string): Promise<T | null> {
  const cleanRepo = (repoSlug || DEFAULT_CLOUD_REPO_SLUG).trim();
  if (!cleanRepo) return null;
  try {
    const apiUrl = `https://api.github.com/repos/${cleanRepo}/contents/${path}?ref=main&_t=${Date.now()}`;
    const resp = await fetch(apiUrl, {
      cache: 'no-store',
      headers: {
        Accept: 'application/vnd.github.raw+json',
      },
    });
    if (resp.ok) {
      return (await resp.json()) as T;
    }
  } catch {
    // Fallback below
  }
  try {
    const rawUrl = `https://raw.githubusercontent.com/${cleanRepo}/main/${path}?_t=${Date.now()}`;
    const resp = await fetch(rawUrl, { cache: 'no-store' });
    if (resp.ok) return (await resp.json()) as T;
  } catch {
    // Offline or private repo without GAS
  }
  return null;
}

function normalizeDeletedIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const set = new Set<string>();
  for (const item of raw) {
    if (typeof item === 'string' && item.trim()) {
      set.add(item.trim());
    } else if (item && typeof item === 'object') {
      const obj = item as Record<string, unknown>;
      if (typeof obj.profileId === 'string' && obj.profileId.trim()) set.add(obj.profileId.trim());
      if (typeof obj.deviceId === 'string' && obj.deviceId.trim()) set.add(obj.deviceId.trim());
    }
  }
  return Array.from(set);
}

export function isMemberInDeletedIds(
  member: Pick<RosterMember | UserProfile, 'profileId' | 'deviceId' | 'linkedDeviceIds'>,
  deletedIds: Set<string>
): boolean {
  if (deletedIds.size === 0) return false;
  if (member.profileId && deletedIds.has(member.profileId)) return true;
  if (member.deviceId && deletedIds.has(member.deviceId)) return true;
  if (Array.isArray(member.linkedDeviceIds)) {
    for (const id of member.linkedDeviceIds) {
      if (id && deletedIds.has(id)) return true;
    }
  }
  return false;
}

function extractFetchAllResult(data: Record<string, unknown>, effectiveGasUrl: string) {
  const deletedUsers = normalizeDeletedIds(data['deleted_users.json']);
  const deletedSet = new Set(deletedUsers);
  const rawNormalized = normalizeUsersList(data['users.json']);
  const manifest = (data['manifest.json'] as CloudManifest) || null;
  const rawTemplateIds = Array.isArray(data['templateIds'])
    ? data['templateIds'].map((x) => String(x || '').trim()).filter(Boolean)
    : [];

  return {
    ok: true,
    manifest,
    users: rawNormalized ? rawNormalized.filter((u) => !isMemberInDeletedIds(u, deletedSet)) : null,
    deletedUsers,
    tasks: normalizeTasksList(data['tasks.json']),
    songs: Array.isArray(data['songs.json']) ? (data['songs.json'] as SquadSong[]) : null,
    guides: Array.isArray(data['guides.json']) ? (data['guides.json'] as PressGuide[]) : null,
    videoGuides: Array.isArray(data['video_guides.json'])
      ? (data['video_guides.json'] as VideoGuideItem[])
      : null,
    ideas: Array.isArray(data['ideas.json']) ? (data['ideas.json'] as IdeaItem[]) : null,
    polls: Array.isArray(data['polls.json']) ? (data['polls.json'] as SquadPoll[]) : null,
    templateIds: rawTemplateIds,
    discoveredGasUrl: manifest?.bridgeWebhookUrl || effectiveGasUrl || undefined,
  };
}

export async function fetchAllCloudData(profile: UserProfile): Promise<{
  ok: boolean;
  manifest: CloudManifest | null;
  users: RosterMember[] | null;
  deletedUsers: string[];
  tasks: SquadTask[] | null;
  songs: SquadSong[] | null;
  guides: PressGuide[] | null;
  videoGuides: VideoGuideItem[] | null;
  ideas: IdeaItem[] | null;
  polls: SquadPoll[] | null;
  templateIds: string[];
  discoveredGasUrl?: string;
}> {
  const gasUrl = getEffectiveGasUrl(profile);
  if (gasUrl) {
    // 1. Try POST fetch_all (avanpost_fab roster/session parity)
    try {
      const resp = await fetch(gasUrl, {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'fetch_all',
          actorId: profile.profileId,
          session: profile.session || '',
        }),
      });
      if (resp.ok) {
        const data = (await resp.json().catch(() => null)) as Record<string, unknown> | null;
        if (data && data.ok && (data['users.json'] || data['tasks.json'] || data['manifest.json'])) {
          return extractFetchAllResult(data, gasUrl);
        }
      }
    } catch {
      // Fallback to GET fetch_all below
    }

    // 2. Fallback to GET ?action=fetch_all (compatible with original GAS doGet)
    try {
      const sep = gasUrl.includes('?') ? '&' : '?';
      const resp = await fetch(`${gasUrl}${sep}action=fetch_all&_t=${Date.now()}`, {
        cache: 'no-store',
      });
      if (resp.ok) {
        const data = (await resp.json().catch(() => null)) as Record<string, unknown> | null;
        if (data && data.ok) {
          return extractFetchAllResult(data, gasUrl);
        }
      }
    } catch {
      // Fallback to direct GitHub Contents API below
    }
  }

  const slug = profile.repoSlug || DEFAULT_CLOUD_REPO_SLUG;
  const [manifest, rawUsers, rawDeletedUsers, rawTasks, songs, guides, videoGuides, ideas, polls] =
    await Promise.all([
      fetchGitHubFileNoCache<CloudManifest>(slug, 'manifest.json'),
      fetchGitHubFileNoCache<unknown[]>(slug, 'users.json'),
      fetchGitHubFileNoCache<unknown[]>(slug, 'deleted_users.json'),
      fetchGitHubFileNoCache<unknown[]>(slug, 'tasks.json'),
      fetchGitHubFileNoCache<SquadSong[]>(slug, 'songs.json'),
      fetchGitHubFileNoCache<PressGuide[]>(slug, 'guides.json'),
      fetchGitHubFileNoCache<VideoGuideItem[]>(slug, 'video_guides.json'),
      fetchGitHubFileNoCache<IdeaItem[]>(slug, 'ideas.json'),
      fetchGitHubFileNoCache<SquadPoll[]>(slug, 'polls.json'),
    ]);

  const deletedUsers = normalizeDeletedIds(rawDeletedUsers);
  const deletedSet = new Set(deletedUsers);
  const normalizedUsers = normalizeUsersList(rawUsers);

  return {
    ok: Boolean(manifest || rawUsers || rawTasks),
    manifest,
    users: normalizedUsers ? normalizedUsers.filter((u) => !isMemberInDeletedIds(u, deletedSet)) : null,
    deletedUsers,
    tasks: normalizeTasksList(rawTasks),
    songs: Array.isArray(songs) ? songs : null,
    guides: Array.isArray(guides) ? guides : null,
    videoGuides: Array.isArray(videoGuides) ? videoGuides : null,
    ideas: Array.isArray(ideas) ? ideas : null,
    polls: Array.isArray(polls) ? polls : null,
    templateIds: [],
    discoveredGasUrl: manifest?.bridgeWebhookUrl || undefined,
  };
}

export async function fetchOfficialTemplateById(
  profile: UserProfile,
  templateId: string
): Promise<CollageTemplate | null> {
  const cleanId = String(templateId || '').trim();
  if (!cleanId) return null;
  const gasUrl = getEffectiveGasUrl(profile);
  if (gasUrl) {
    try {
      const resp = await fetch(gasUrl, {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'template_get',
          templateId: cleanId,
          actorId: profile.profileId,
          session: profile.session || '',
        }),
      });
      if (resp.ok) {
        const json = (await resp.json().catch(() => null)) as {
          ok?: boolean;
          template?: CollageTemplate;
        } | null;
        if (json?.ok && json.template && json.template.id) {
          return { ...json.template, isOfficialTemplate: true };
        }
      }
    } catch {
      // Fallback below
    }
  }
  const slug = profile.repoSlug || DEFAULT_CLOUD_REPO_SLUG;
  const direct = await fetchGitHubFileNoCache<CollageTemplate>(slug, `templates/${cleanId}.json`);
  return direct ? { ...direct, isOfficialTemplate: true } : null;
}

function mapRole(raw: unknown): UserRole {
  const s = String(raw || '').toUpperCase();
  if (s === 'ADMIN' || s === 'MASTER') return 'ADMIN';
  if (s === 'TRUSTED') return 'TRUSTED';
  return 'MEMBER';
}

function normalizeUsersList(raw: unknown): RosterMember[] | null {
  if (!Array.isArray(raw)) return null;
  const byProfileOrNick = new Map<string, RosterMember>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (obj.isDeleted) continue;
    const nickname = String(obj.nickname || '').trim();
    if (!nickname) continue;
    const profileId = String(obj.profileId || obj.deviceId || nickname.toLowerCase());
    const deviceId = String(obj.deviceId || profileId);
    const linked = Array.isArray(obj.linkedDeviceIds)
      ? obj.linkedDeviceIds.map((d) => String(d))
      : [deviceId];
    const dedupeKey = String(obj.profileId || obj.deviceId || nickname.toLowerCase());
    const existing = byProfileOrNick.get(dedupeKey);
    const nextEntry: RosterMember = {
      profileId,
      deviceId,
      linkedDeviceIds: existing
        ? Array.from(new Set([...existing.linkedDeviceIds, ...linked, deviceId]))
        : linked,
      nickname,
      role: mapRole(obj.role),
      avatarEmoji: String(obj.avatarEmoji || '⚡'),
      avatarPhotoDataUrl: typeof obj.avatarPhotoDataUrl === 'string' ? obj.avatarPhotoDataUrl : existing?.avatarPhotoDataUrl,
      vkUrl: typeof obj.vkUrl === 'string' ? obj.vkUrl : existing?.vkUrl,
      phoneEncrypted: typeof obj.phoneEncrypted === 'string'
        ? obj.phoneEncrypted
        : typeof obj.phone === 'string'
        ? encryptPhoneForCloud(obj.phone)
        : existing?.phoneEncrypted,
      isBlocked: Boolean(obj.isBlocked),
      lastSeenMillis: Math.max(Number(obj.lastSeenMillis) || 0, existing?.lastSeenMillis || 0),
    };
    byProfileOrNick.set(dedupeKey, nextEntry);
  }
  return Array.from(byProfileOrNick.values()).sort((a, b) => b.lastSeenMillis - a.lastSeenMillis);
}

function normalizeTasksList(raw: unknown): SquadTask[] | null {
  if (!Array.isArray(raw)) return null;
  const list: SquadTask[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const rawStatus = String(obj.status || 'OPEN').toUpperCase();
    let status: SquadTask['status'] = 'Свободна';
    if (rawStatus === 'CLAIMED' || obj.status === 'Взял') status = 'Взял';
    else if (rawStatus === 'IN_PROGRESS' || obj.status === 'В работе') status = 'В работе';
    else if (rawStatus === 'RELEASED' || rawStatus === 'DONE' || obj.status === 'Выпущено' || obj.status === 'Готово') status = 'Готово';

    const rawReview = String(obj.reviewStatus || '').toUpperCase();
    let reviewStatus: SquadTask['reviewStatus'] = 'NONE';
    if (rawReview === 'PENDING_REVIEW') reviewStatus = 'PENDING_REVIEW';
    else if (rawReview === 'CHANGES_REQUESTED') reviewStatus = 'CHANGES_REQUESTED';
    else if (rawReview === 'APPROVED') reviewStatus = 'APPROVED';

    list.push({
      id: String(obj.id || `task_${Date.now()}`),
      title: String(obj.title || 'Задача'),
      description: String(obj.description || ''),
      dueDateLabel: String(obj.dueDateLabel || ''),
      dueTimestampMs: Number(obj.dueTimestampMs) || undefined,
      hasExactTime: Boolean(obj.hasExactTime),
      origin: obj.origin === 'CALENDAR' || obj.origin === 'IDEA' ? obj.origin : 'STAFF',
      calendarEventId: typeof obj.calendarEventId === 'string' ? obj.calendarEventId : undefined,
      linkedTemplateId: typeof obj.linkedTemplateId === 'string' ? obj.linkedTemplateId : undefined,
      linkedPrompt: typeof obj.linkedPrompt === 'string' ? obj.linkedPrompt : undefined,
      status,
      assigneeNickname: String(obj.assigneeNickname || obj.assignee || ''),
      assigneeProfileId: String(obj.assigneeProfileId || obj.assigneeDeviceId || ''),
      createdBy: String(obj.createdByNickname || obj.createdBy || 'Штаб'),
      vkPostUrl: typeof obj.vkPostUrl === 'string' ? obj.vkPostUrl : undefined,
      reviewStatus,
      submissionVersion: Number(obj.submissionVersion) || undefined,
      submissionComment: typeof obj.submissionComment === 'string' ? obj.submissionComment : undefined,
      submittedByProfileId: typeof obj.submittedByProfileId === 'string' ? obj.submittedByProfileId : undefined,
      submittedAtMs: Number(obj.submittedAtMs) || undefined,
      reviewerComment: typeof obj.reviewerComment === 'string' ? obj.reviewerComment : undefined,
      reviewedByNickname: typeof obj.reviewedByNickname === 'string' ? obj.reviewedByNickname : undefined,
      reviewedAtMs: Number(obj.reviewedAtMs) || undefined,
      deadlineVersion: Number(obj.deadlineVersion) || 1,
      createdAtMs: Number(obj.createdAtMs) || Number(obj.updatedAtMillis) || Date.now(),
      updatedAtMs: Number(obj.updatedAtMs) || Number(obj.updatedAtMillis) || Date.now(),
    });
  }
  return list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
}

export async function postGasAction(
  gasUrl: string,
  body: Record<string, unknown>
): Promise<{
  ok: boolean;
  error?: string;
  conflict?: boolean;
  latestTask?: SquadTask;
  postId?: number;
  deleted?: boolean;
}> {
  const cleanUrl = (gasUrl || '').trim();
  if (!cleanUrl) return { ok: false, error: 'URL Google Apps Script не указан' };
  try {
    const resp = await fetch(cleanUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
    });
    if (!resp.ok) {
      return { ok: false, error: `HTTP ${resp.status}` };
    }
    try {
      const json = await resp.json();
      return {
        ok: json.ok !== false,
        error: json.error,
        conflict: Boolean(json.conflict),
        latestTask: json.task ? (normalizeTasksList([json.task])?.[0] || undefined) : undefined,
        postId: json.postId,
        deleted: Boolean(json.deleted),
      };
    } catch {
      return { ok: true };
    }
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : 'Сетевая ошибка GAS' };
  }
}

export async function pushUserPresence(profile: UserProfile): Promise<{ ok: boolean; deleted?: boolean }> {
  if (!profile.gasUrl || !profile.nickname) return { ok: false };
  const res = await postGasAction(profile.gasUrl, {
    action: 'ping_user',
    user: {
      profileId: profile.profileId,
      deviceId: profile.deviceId,
      linkedDeviceIds: profile.linkedDeviceIds,
      nickname: profile.nickname,
      role: profile.role,
      avatarEmoji: profile.avatarEmoji,
      avatarPhotoDataUrl: profile.avatarPhotoDataUrl || '',
      vkUrl: profile.vkUrl || '',
      phoneEncrypted: profile.phone ? encryptPhoneForCloud(profile.phone) : profile.phoneEncrypted || '',
      lastSeenMillis: Date.now(),
    },
  });
  return { ok: res.ok, deleted: res.deleted };
}

export function generateUpcomingCalendarTasks(
  existingTasks: SquadTask[],
  customDates: ReturnType<typeof computeEventsForYear>
): SquadTask[] {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const allEvents = [...computeEventsForYear(now.getFullYear()), ...customDates];
  const created: SquadTask[] = [];

  for (const ev of allEvents) {
    let target = new Date(now.getFullYear(), ev.month - 1, ev.day);
    if (target < today) {
      target = new Date(now.getFullYear() + 1, ev.month - 1, ev.day);
    }
    const diffDays = Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays < 0 || diffDays > 7) continue;

    const dateLabel = `${String(ev.day).padStart(2, '0')}.${String(ev.month).padStart(2, '0')}`;
    const alreadyExists = existingTasks.some(
      (t) => t.calendarEventId === ev.id && (t.dueDateLabel === dateLabel || Math.abs((t.createdAtMs || 0) - Date.now()) < 1000 * 60 * 60 * 24 * 60)
    );
    if (alreadyExists) continue;

    const isBday = ev.category.startsWith('BIRTHDAY');
    created.push({
      id: `cal_${ev.id}_${target.getFullYear()}`,
      title: `${isBday ? 'Пост к ДР' : 'Пост к дате'}: ${ev.title}`,
      description: ev.subtitle || `Подготовить текст и визуал ко дню ${dateLabel}`,
      dueDateLabel: dateLabel,
      dueTimestampMs: target.getTime(),
      origin: 'CALENDAR',
      calendarEventId: ev.id,
      linkedPrompt: isBday
        ? `Напиши поздравительный пост к дню рождения (${dateLabel}) для: ${ev.title} (${ev.subtitle}).`
        : `Напиши тематический пост к дате ${dateLabel}: ${ev.title} (${ev.subtitle}).`,
      status: 'Свободна',
      createdBy: 'Календарь',
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    });
  }
  return created;
}

export function buildSystemAndDeadlineAlerts(
  tasks: SquadTask[],
  existingAnnouncements: SquadAnnouncement[],
  myNickname: string
): SquadAnnouncement[] {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const next: SquadAnnouncement[] = [...existingAnnouncements];

  // Deadline alerts: 1 day remaining for active tasks
  for (const t of tasks) {
    if (t.status === 'Готово') continue;
    if (!t.dueTimestampMs) continue;
    const diffDays = Math.round((t.dueTimestampMs - today.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays === 1 || diffDays === 0) {
      const alertId = `deadline_${t.id}_${diffDays}`;
      if (!next.some((a) => a.id === alertId)) {
        next.unshift({
          id: alertId,
          kind: 'DEADLINE',
          title: diffDays === 0 ? `Сегодня выкладка: ${t.title}` : `Дедлайн завтра: ${t.title}`,
          body: t.assigneeNickname
            ? `Ответственный: ${t.assigneeNickname}. Проверьте готовность поста и макета.`
            : 'Задача ещё свободна! Заберите её во вкладке «Задачи».',
          createdAtMs: Date.now(),
        });
      }
    }
  }

  // Open new tasks alert
  const openCount = tasks.filter((t) => t.status === 'Свободна').length;
  if (openCount > 0) {
    const dayKey = `sys_open_${today.toISOString().slice(0, 10)}`;
    if (!next.some((a) => a.id === dayKey)) {
      next.unshift({
        id: dayKey,
        kind: 'SYSTEM',
        title: `Свободных задач в ленте: ${openCount}`,
        body: myNickname
          ? `${myNickname}, загляни во вкладку «Задачи», чтобы взять свежий пост.`
          : 'Откройте вкладку «Задачи», чтобы выбрать задачу.',
        createdAtMs: Date.now(),
      });
    }
  }

  return next.slice(0, 40);
}
