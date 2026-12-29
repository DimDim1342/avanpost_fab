import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bell, BookOpen, CheckSquare, Home, Layers, Plus, ShieldAlert } from 'lucide-react';
const AiChatScreen = React.lazy(() => import('./components/AiChatScreen').then(module => ({ default: module.AiChatScreen })));
import { AuthGateScreen } from './components/AuthGateScreen';
const CollageEditor = React.lazy(() => import('./components/CollageEditor').then(module => ({ default: module.CollageEditor })));
const CollageWizardModal = React.lazy(() => import('./components/CollageWizardModal').then(module => ({ default: module.CollageWizardModal })));
const CreateHubScreen = React.lazy(() => import('./components/CreateHubScreen').then(module => ({ default: module.CreateHubScreen })));
import { GuideEngine } from './components/GuideEngine';
import { HomeScreen } from './components/HomeScreen';
const MaterialsScreen = React.lazy(() => import('./components/MaterialsScreen').then(module => ({ default: module.MaterialsScreen })));
import { AccessAndBridgeModal, NotificationsModal, ProfileModal } from './components/Modals';
import { DecodedQrPayload, QrCodeDisplayModal } from './components/QrModal';
const StoryGuideModal = React.lazy(() => import('./components/StoryGuideModal').then(module => ({ default: module.StoryGuideModal })));
const TasksHubScreen = React.lazy(() => import('./components/TasksHubScreen').then(module => ({ default: module.TasksHubScreen })));
const VideoGuideModal = React.lazy(() => import('./components/VideoGuideModal').then(module => ({ default: module.VideoGuideModal })));
import {
  BUILTIN_TEMPLATES,
  DEFAULT_GUIDES,
  DEFAULT_SONGS,
  DEFAULT_TRAINING_CONTEXT,

} from './data/avanpostData';
import { DEFAULT_VIDEO_GUIDES } from './data/videoGuideData';
import {
  DAILY_TIPS,
  LESSONS_CATALOG,
  LessonCatalogItem,
  WHATS_NEW_RELEASES,
} from './data/lessonsData';
import {
  OfflineBanner,
  UpdateReadyBanner,
  VkBrowserBanner,
  dispatchPushTaskEvent,
  getPushClientState,
  subscribeDeviceToPush,
  setPushSession,
  syncTrackedTasksForPush,
  useOnlineStatus,
  useSWUpdate,
} from './hooks/usePWA';
import { useViewportMode } from './hooks/useViewportMode';
import { CoverAoDOverlay, type CoverCameraCorner } from './components/CoverAoDOverlay';
import { createInitialEditorState } from './lib/canvasEditor';
import {
  buildSystemAndDeadlineAlerts,
  fetchAllCloudData,
  ROSTER_URL,
  generateUpcomingCalendarTasks,

  postGasAction,
  pushUserPresence,
} from './lib/cloudSync';
import {
  bootstrapProfile,
  createDefaultProfile,
  deleteProject,
  enqueueSyncItem,
  kvGet,
  kvSet,
  listProjects,
  listSyncQueue,
  lsGet,
  lsSet,
  migrateLegacyUserDataOnce,
  persistProfile,
  removeSyncItem,
  saveProject,
  scopedKey,
} from './lib/storage';
import {
  AiChatMessage,
  AppSettings,
  BottomTabId,
  CollageTemplate,
  CreateSubViewId,
  EditorState,
  IdeaItem,
  LegacyTabId,
  LessonProgressRecord,
  MaterialsSubTabId,
  PersonalNote,
  PressGuide,
  RosterMember,
  SavedProject,
  SessionStatus,
  SquadAnnouncement,
  SquadCalendarEvent,
  SquadPoll,
  SquadSong,
  SquadTask,
  SyncQueueItem,
  TasksSubTabId,
  TipAndWhatsNewState,
  UserProfile,
  VideoGuideItem,
} from './types';

const DEFAULT_SETTINGS: AppSettings = {
  isLiteMode: false,
  alwaysShowAllTools: false,
  tipsEnabled: true,
  defaultExportFormat: 'JPEG_PHOTO',
  aiProvider: 'auto',
  geminiModel: 'gemini-4-hydrogen',
  topicGuardEnabled: true,
  customTrainingContext: DEFAULT_TRAINING_CONTEXT,
  notificationsEnabled: true,
  pushCategories: {
    assigned: true,
    deadlineChanged: true,
    due24h: true,
    due2h: false,
    reviewUpdates: true,
    freeTasks: false,
    officialTemplates: false,
  },
  pushPromptDismissedCount: 0,
  pushPromptSnoozeUntilMs: 0,
  appBuildCode: 105,
  appVersionName: '3.0',
};

function normalizeInitialTab(raw: unknown): { tab: BottomTabId; createSub: CreateSubViewId } {
  const s = String(raw || '').toUpperCase() as LegacyTabId;
  if (s === 'TEMPLATES') return { tab: 'CREATE', createSub: 'TEMPLATES' };
  if (s === 'AI') return { tab: 'CREATE', createSub: 'AI' };
  if (s === 'CREATE' || s === 'TASKS' || s === 'MATERIALS' || s === 'HOME') {
    return { tab: s, createSub: 'HUB' };
  }
  return { tab: 'HOME', createSub: 'HUB' };
}

function getTodayDateKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function App() {
  const appContainerRef = useRef<HTMLDivElement | null>(null);
  const viewport = useViewportMode(appContainerRef);

  const isOnline = useOnlineStatus();

  const [sessionStatus, setSessionStatus] = useState<SessionStatus>('LOADING');
  const [bootstrapped, setBootstrapped] = useState(false);
  const [profile, setProfile] = useState<UserProfile>(createDefaultProfile);

  // Navigation states (Stage 03)
  const initialNav = useMemo(() => normalizeInitialTab(lsGet('ui_tab', 'HOME')), []);
  const [activeTab, setActiveTab] = useState<BottomTabId>(initialNav.tab);
  const [createSubView, setCreateSubView] = useState<CreateSubViewId>(() =>
    initialNav.createSub !== 'HUB' ? initialNav.createSub : lsGet<CreateSubViewId>('ui_create_sub', 'HUB')
  );
  const [tasksSubTab, setTasksSubTab] = useState<TasksSubTabId>(() => lsGet('ui_tasks_sub', 'FEED'));
  const [materialsSubTab, setMaterialsSubTab] = useState<MaterialsSubTabId>(() =>
    lsGet('ui_mat_sub', 'GUIDES')
  );
  const [settings, setSettings] = useState<AppSettings>(() => ({
    ...DEFAULT_SETTINGS,
    ...lsGet<Partial<AppSettings>>('app_settings', {}),
    pushCategories: {
      ...DEFAULT_SETTINGS.pushCategories,
      ...(lsGet<Partial<AppSettings>>('app_settings', {}).pushCategories || {}),
    },
  }));

  // Data collections
  const [customTemplates, setCustomTemplates] = useState<CollageTemplate[]>([]);
  const [cloudOfficialTemplates, setCloudOfficialTemplates] = useState<CollageTemplate[]>([]);
  const [savedProjects, setSavedProjects] = useState<SavedProject[]>([]);
  const [tasks, setTasks] = useState<SquadTask[]>([]);
  const [roster, setRoster] = useState<RosterMember[]>([]);
  const [songs, setSongs] = useState<SquadSong[]>(DEFAULT_SONGS);
  const [guides, setGuides] = useState<PressGuide[]>(DEFAULT_GUIDES);
  const [videoGuides, setVideoGuides] = useState<VideoGuideItem[]>(DEFAULT_VIDEO_GUIDES);
  const [ideas, setIdeas] = useState<IdeaItem[]>([]);
  const [polls, setPolls] = useState<SquadPoll[]>([]);
  const [notes, setNotes] = useState<PersonalNote[]>([]);
  const [customDates, setCustomDates] = useState<SquadCalendarEvent[]>([]);
  const [announcements, setAnnouncements] = useState<SquadAnnouncement[]>([]);
  const [aiMessages, setAiMessages] = useState<AiChatMessage[]>([]);
  const [syncQueue, setSyncQueue] = useState<SyncQueueItem[]>([]);
  const [missingTemplateIds, setMissingTemplateIds] = useState<string[]>([]);
  const [publishingId, setPublishingId] = useState<string | null>(null);

  // Guides, tips, and onboarding state (Stages 16-18)
  const [lessonProgress, setLessonProgress] = useState<Record<string, LessonProgressRecord>>({});
  const [tipState, setTipState] = useState<TipAndWhatsNewState>({ seenWhatsNewVersions: {} });
  const [activeStoryLesson, setActiveStoryLesson] = useState<LessonCatalogItem | null>(null);
  const [activeTourLesson, setActiveTourLesson] = useState<LessonCatalogItem | null>(null);
  const [activeVideoModal, setActiveVideoModal] = useState<{
    guide: VideoGuideItem;
    initialSec?: number;
  } | null>(null);

  // Active editor / wizard / deep link state
  const [editorState, setEditorState] = useState<EditorState | null>(null);
  const [wizardRequest, setWizardRequest] = useState<{
    mode: 'POST_COLLAGE' | 'VK_CAROUSEL';
    template?: CollageTemplate | null;
  } | null>(null);
  const [linkedTask, setLinkedTask] = useState<SquadTask | null>(null);
  const [pendingAiImage, setPendingAiImage] = useState<string | null>(null);
  const [focusedTaskId, setFocusedTaskId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('taskId');
  });
  const [showSoftPushPrompt, setShowSoftPushPrompt] = useState(false);

  // Modals & UI feedback
  const [syncingCloud, setSyncingCloud] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [coverAodOpen, setCoverAodOpen] = useState(false);
  const [showNotifModal, setShowNotifModal] = useState(false);
  const [showAccessModal, setShowAccessModal] = useState(false);

  const [qrDisplayPayload, setQrDisplayPayload] = useState<{
    title: string;
    subtitle: string;
    payload: DecodedQrPayload;
  } | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(null), 3200);
    return () => clearTimeout(t);
  }, [toastMsg]);

  // Persist navigation & settings
  useEffect(() => {
    lsSet('ui_tab', activeTab);
  }, [activeTab]);
  useEffect(() => {
    lsSet('ui_create_sub', createSubView);
  }, [createSubView]);
  useEffect(() => {
    lsSet('ui_tasks_sub', tasksSubTab);
  }, [tasksSubTab]);
  useEffect(() => {
    lsSet('ui_mat_sub', materialsSubTab);
  }, [materialsSubTab]);
  useEffect(() => {
    lsSet('app_settings', settings);
  }, [settings]);

  // Load profile-scoped user data whenever profileId changes while unlocked
  const loadScopedUserState = useCallback(async (pid: string) => {
    const [projs, queue, draft, chat, userNotes, lessons, tips] = await Promise.all([
      listProjects(pid),
      listSyncQueue(pid),
      kvGet<EditorState | null>(scopedKey(pid, 'active_editor_draft'), null),
      kvGet<AiChatMessage[]>(scopedKey(pid, 'ai_messages'), []),
      kvGet<PersonalNote[]>(scopedKey(pid, 'personal_notes'), []),
      kvGet<Record<string, LessonProgressRecord>>(scopedKey(pid, 'lesson_progress'), {}),
      kvGet<TipAndWhatsNewState>(scopedKey(pid, 'tips_whats_new'), { seenWhatsNewVersions: {} }),
    ]);
    setSavedProjects(projs);
    setSyncQueue(queue.filter(item => item.kind !== 'users_replace'));
    setEditorState(draft);
    setAiMessages(chat);
    setNotes(userNotes);
    setLessonProgress(lessons);
    setTipState(tips);
  }, []);

  // Persist active editor draft (debounced + immediate flush on pagehide/visibilitychange/SW update)
  const flushActiveDraftNow = useCallback(async () => {
    if (!profile.unlocked || !profile.profileId) return;
    await kvSet(scopedKey(profile.profileId, 'active_editor_draft'), editorState);
  }, [editorState, profile.profileId, profile.unlocked]);

  useEffect(() => {
    if (!bootstrapped || !profile.unlocked || !profile.profileId) return;
    const t = setTimeout(() => {
      kvSet(scopedKey(profile.profileId, 'active_editor_draft'), editorState);
    }, 300);
    return () => clearTimeout(t);
  }, [bootstrapped, editorState, profile.profileId, profile.unlocked]);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') {
        flushActiveDraftNow();
      }
    };
    const onPageHide = () => {
      flushActiveDraftNow();
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [flushActiveDraftNow]);

  const { updateReady, applyUpdate, dismissUpdate } = useSWUpdate(flushActiveDraftNow);

  // Listen to Service Worker push notification clicks (?taskId= / AVANPOST_OPEN_TASK)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === 'AVANPOST_OPEN_TASK' && event.data?.taskId) {
        setFocusedTaskId(String(event.data.taskId));
        setActiveTab('TASKS');
        setTasksSubTab('FEED');
      }
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, []);

  // Once unlocked with ?taskId= in URL, route straight to task detail
  useEffect(() => {
    if (bootstrapped && profile.unlocked && focusedTaskId) {
      setActiveTab('TASKS');
      setTasksSubTab('FEED');
    }
  }, [bootstrapped, profile.unlocked, focusedTaskId]);

  useEffect(() => {
    setPushSession(profile.profileId, profile.unlocked ? profile.session : undefined);
  }, [profile.profileId, profile.session, profile.unlocked]);

  useEffect(() => {
    if (!isOnline || !profile.unlocked || !profile.session || typeof Notification === 'undefined') return;
    if (Notification.permission !== 'granted' || localStorage.getItem('avanpost_push_owner') !== profile.profileId) return;
    void subscribeDeviceToPush({
      profileId: profile.profileId,
      deviceLabel: profile.nickname,
      categories: settings.pushCategories,
    }).then(result => {
      if (!result.ok) showToast('Проверьте подписку в разделе «Уведомления»');
    }).catch(() => showToast('Проверьте подписку в разделе «Уведомления»'));
  }, [isOnline, profile.unlocked, profile.session, profile.profileId]);

  // Initial bootstrap
  useEffect(() => {
    let active = true;
    (async () => {
      const boot = await bootstrapProfile();
      boot.profile.gasUrl = ROSTER_URL;
      if (!boot.profile.session && boot.profile.unlocked) {
        const previousId = boot.profile.profileId;
        boot.profile = { ...createDefaultProfile(), nickname: previousId, gasUrl: ROSTER_URL };
      }
      await migrateLegacyUserDataOnce(
        boot.profile,
        Boolean(boot.hadExistingWebProfile && boot.profile.unlocked)
      );

      const [
        storedTpls,
        storedOfficialCloudTpls,
        storedTasks,
        storedRoster,
        storedSongs,
        storedGuides,
        storedVideoGuides,
        storedIdeas,
        storedPolls,
        storedDates,
        storedAlerts,
      ] = await Promise.all([
        kvGet<CollageTemplate[]>('custom_templates', []),
        kvGet<CollageTemplate[]>('official_templates', []),
        kvGet<SquadTask[]>('squad_tasks', []),
        kvGet<RosterMember[]>('squad_roster', []),
        kvGet<SquadSong[]>('squad_songs', DEFAULT_SONGS),
        kvGet<PressGuide[]>('squad_guides', DEFAULT_GUIDES),
        kvGet<VideoGuideItem[]>('video_guides', DEFAULT_VIDEO_GUIDES),
        kvGet<IdeaItem[]>('squad_ideas', []),
        kvGet<SquadPoll[]>('squad_polls', []),
        kvGet<SquadCalendarEvent[]>('custom_dates', []),
        kvGet<SquadAnnouncement[]>('announcements', []),
      ]);

      if (!active) return;


      setProfile(boot.profile);

      setSessionStatus(
        boot.profile.unlocked
          ? navigator.onLine
            ? 'AUTHENTICATED'
            : 'OFFLINE_ALLOWED'
          : 'SIGNED_OUT'
      );

      setCustomTemplates(storedTpls);
      const safeOfficialTpls = Array.isArray(storedOfficialCloudTpls) ? storedOfficialCloudTpls : [];
      setCloudOfficialTemplates(safeOfficialTpls);
      setSongs(storedSongs.length ? storedSongs : DEFAULT_SONGS);
      setGuides(storedGuides.length ? storedGuides : DEFAULT_GUIDES);
      const safeVideoGuides =
        Array.isArray(storedVideoGuides) && storedVideoGuides.length > 0
          ? storedVideoGuides
          : DEFAULT_VIDEO_GUIDES;
      setVideoGuides(safeVideoGuides);
      setIdeas(storedIdeas);
      setPolls(storedPolls);
      setCustomDates(storedDates);
      setRoster(storedRoster);

      const autoCal = generateUpcomingCalendarTasks(storedTasks, storedDates);
      const mergedTasks = autoCal.length ? [...autoCal, ...storedTasks] : storedTasks;
      setTasks(mergedTasks);
      if (autoCal.length) kvSet('squad_tasks', mergedTasks);

      const nextAlerts = buildSystemAndDeadlineAlerts(
        mergedTasks,
        storedAlerts,
        boot.profile.nickname
      );
      setAnnouncements(nextAlerts);
      kvSet('announcements', nextAlerts);

      if (boot.profile.unlocked && boot.profile.profileId) {
        await loadScopedUserState(boot.profile.profileId);
      }

      if (active) setBootstrapped(true);
    })();
    return () => {
      active = false;
    };
  }, [loadScopedUserState]);
  const revision = React.useRef(0);
  const lastPresencePingRef = React.useRef({ profileId: '', at: 0 });
  const pingIfDue = useCallback(async (target: UserProfile) => {
    const now = Date.now();
    const last = lastPresencePingRef.current;
    if (last.profileId === target.profileId && now - last.at < 180_000) return;
    lastPresencePingRef.current = { profileId: target.profileId, at: now };
    await pushUserPresence(target, true);
  }, []);
  const resetSession = useCallback(async () => {
    revision.current++;
    const fresh = createDefaultProfile();
    setProfile(fresh);
    setSessionStatus('SIGNED_OUT');
    setEditorState(null);
    setSavedProjects([]);
    setAiMessages([]);
    setNotes([]);
    setSyncQueue([]);
    setShowNotifModal(false);
    setRoster([]);
    setQrDisplayPayload(null);
    setShowAccessModal(false);
    setShowProfileModal(false);
    await persistProfile(fresh);
    await kvSet('squad_roster', []);
    await kvSet('last_login', null);
  }, []);

  const syncWithCloud = useCallback(
    async (targetProfile: UserProfile, silent = false) => {
      if (!targetProfile.unlocked) return;
      setSyncingCloud(true);
      try {
        const current = ++revision.current;
        const res = await fetchAllCloudData(targetProfile);
        if (current !== revision.current) return;
        if (res.expired) {
          await resetSession();
          return;
        }
        let updatedProf = targetProfile;
        if (res.ok && res.templateIds) {
          const known = new Set(cloudOfficialTemplates.map(t => t.id));
          setMissingTemplateIds(res.templateIds.filter(id => !known.has(id)));
        }
        if (res.users) {
          setRoster(res.users);
          await kvSet('squad_roster', res.users);
          const meInCloud = res.users.find(
            (u) =>
              u.profileId === updatedProf.profileId
          );
          if (meInCloud && (meInCloud.role !== updatedProf.role || meInCloud.isBlocked !== updatedProf.isBlocked)) {
            updatedProf = await persistProfile({
              ...updatedProf,
              role: meInCloud.role,
              isBlocked: meInCloud.isBlocked,
            });
            setProfile(updatedProf);
          }
        }

        if (res.songs && res.songs.length) {
          setSongs(res.songs);
          await kvSet('squad_songs', res.songs);
        }
        if (res.guides && res.guides.length) {
          setGuides(res.guides);
          await kvSet('squad_guides', res.guides);
        }
        if (res.videoGuides) {
          setVideoGuides(res.videoGuides);
          await kvSet('video_guides', res.videoGuides);
        }
        if (res.ideas) {
          setIdeas(res.ideas);
          await kvSet('squad_ideas', res.ideas);
        }
        if (res.polls) {
          setPolls(res.polls);
          await kvSet('squad_polls', res.polls);
        }

        let mergedAlertsList: SquadAnnouncement[] = [...announcements];
        if (Array.isArray(res.manifest?.announcements)) {
          const byId = new Map(mergedAlertsList.map((a) => [a.id, a]));
          for (const remoteAnn of res.manifest.announcements) {
            if (!remoteAnn?.id) continue;
            const prev = byId.get(remoteAnn.id);
            byId.set(remoteAnn.id, {
              id: remoteAnn.id,
              kind: 'PRESS',
              title: remoteAnn.title || 'Объявление Штаба',
              body: remoteAnn.body || '',
              actionUrl: remoteAnn.actionUrl,
              createdAtMs: Number(remoteAnn.createdAtMillis) || prev?.createdAtMs || Date.now(),
              readByMe: prev?.readByMe ?? false,
            });
          }
          mergedAlertsList = Array.from(byId.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
        }

        if (res.tasks) {
          const autoCal = generateUpcomingCalendarTasks(res.tasks, customDates);
          const merged = [...autoCal, ...res.tasks];
          setTasks(merged);
          await kvSet('squad_tasks', merged);
          if (autoCal.length && updatedProf.gasUrl) {
            for (const calTask of autoCal) {
              postGasAction(updatedProf, { action: 'task_update', task: calTask });
            }
          }
          const nextAlerts = buildSystemAndDeadlineAlerts(
            merged,
            mergedAlertsList,
            updatedProf.nickname
          );
          setAnnouncements(nextAlerts);
          await kvSet('announcements', nextAlerts);
        } else if (mergedAlertsList.length !== announcements.length) {
          setAnnouncements(mergedAlertsList);
          await kvSet('announcements', mergedAlertsList);
        }

        // Push user presence so freshly registered users show up right away
        if (current === revision.current && res.ok && updatedProf.nickname) {
          await pingIfDue(updatedProf);
        }

        if (!silent) {
          showToast(res.ok ? 'Данные Штаба обновлены' : 'Работаем из офлайн-кэша');
        }
      } finally {
        setSyncingCloud(false);
      }
    },
    [announcements, customDates, showToast, resetSession, pingIfDue, cloudOfficialTemplates]
  );

  // Run initial cloud sync once unlocked & bootstrapped
  useEffect(() => {
    if (!bootstrapped || !profile.unlocked || !isOnline) return;
    const refresh = () => {
      if (document.visibilityState === 'visible') void syncWithCloud(profile, true);
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bootstrapped, profile.unlocked, profile.session, isOnline]);

  // Sync exact-deadline tasks to Web Push scheduler whenever tasks change while online
  useEffect(() => {
    if (bootstrapped && profile.unlocked && isOnline && ['ADMIN', 'TRUSTED'].includes(profile.role)) {
      syncTrackedTasksForPush(tasks);
    }
  }, [bootstrapped, profile.unlocked, profile.role, isOnline, tasks]);

  const sending = React.useRef(false);
  const sendCloudMutation = useCallback(
    async (kind: string, label: string, body: Record<string, unknown>) => {
      if (!profile.unlocked || !profile.session) return false;
      const result = isOnline ? await postGasAction(profile, body) : { ok: false, retry: true };
      if (result.ok) return true;
      if (result.retry) {
        const entry = await enqueueSyncItem({ kind, label, payload: body }, profile.profileId);
        setSyncQueue(prev => [...prev, entry]);
        showToast('Изменения сохранены в очереди');
      } else {
        showToast(result.error || 'Сервер отклонил изменение');
        if (result.expired) await resetSession();
      }
      return false;
    },
    [isOnline, profile, showToast, resetSession]
  );

  const flushSyncQueue = useCallback(async () => {
    if (sending.current || !profile.session || !profile.unlocked || !isOnline) return;
    sending.current = true;
    try {
      for (const item of syncQueue) {
        const result = await postGasAction(profile, item.payload as Record<string, unknown>);
        if (!result.ok) {
          if (result.expired) await resetSession();
          else showToast(result.error || 'Очередь сохранена на устройстве');
          return;
        }
        await removeSyncItem(item.id);
        setSyncQueue(prev => prev.filter(x => x.id !== item.id));
      }
    } finally {
      sending.current = false;
    }
  }, [isOnline, profile, showToast, syncQueue, resetSession]);

  useEffect(() => {
    if (isOnline && profile.unlocked) void flushSyncQueue();
  }, [isOnline, profile.unlocked]);
  const handleSaveProfile = useCallback(
    async (next: UserProfile) => {
      revision.current++;
      const prevProfileId = profile.profileId;
      const saved = await persistProfile({ ...next, gasUrl: ROSTER_URL });
      setProfile(saved);
      if (saved.unlocked) {
        setSessionStatus(isOnline ? 'AUTHENTICATED' : 'OFFLINE_ALLOWED');
        if (saved.profileId !== prevProfileId || !profile.unlocked) {
          await loadScopedUserState(saved.profileId);
        }
      }

      setRoster((prev) => {
        const idx = prev.findIndex((m) => m.profileId === saved.profileId);
        const entry: RosterMember = {
          profileId: saved.profileId,
          deviceId: saved.deviceId,
          linkedDeviceIds: saved.linkedDeviceIds,
          nickname: saved.nickname,
          role: saved.role,
          avatarEmoji: saved.avatarEmoji,
          avatarPhotoDataUrl: saved.avatarPhotoDataUrl,
          vkUrl: saved.vkUrl,
          phoneEncrypted: saved.phoneEncrypted,
          isBlocked: saved.isBlocked,
          lastSeenMillis: Date.now(),
        };
        const updated = idx >= 0 ? prev.map((m, i) => (i === idx ? entry : m)) : [entry, ...prev];
        kvSet('squad_roster', updated);
        return updated;
      });

      if (profile.unlocked && saved.unlocked) {
        const confirmed = isOnline && await pushUserPresence(saved);
        showToast(confirmed ? 'Профиль обновлён' : 'Изменения профиля сохранены только на устройстве');
      }
    }, [profile, isOnline, showToast, loadScopedUserState]
  );

  const openMemberQr = async (member: RosterMember, create: boolean) => {
    const self = member.profileId === profile.profileId;
    let activation: string | undefined;
    if (!self) {
      const result = await postGasAction(profile, create
        ? { action: 'preset', user: member }
        : { action: 'issue_activation', profileId: member.profileId });
      if (!result.ok || !result.activation) {
        showToast(result.error || 'Сервер не подтвердил выдачу QR');
        return;
      }
      activation = result.activation;
      if (create) void syncWithCloud(profile, true);
    }
    setQrDisplayPayload({
      title: 'Передача профиля',
      subtitle: member.nickname,
      payload: {
        type: 'AVANPOST_PROFILE_V1', profileId: member.profileId, nickname: member.nickname,
        role: member.role, avatarEmoji: member.avatarEmoji, adminIssued: !self, activation,
        gasUrl: ROSTER_URL, repoSlug: profile.repoSlug, issuedBy: profile.nickname,
      },
    });
  };

  const addCloudOfficial = useCallback((template: CollageTemplate) => {
    setCloudOfficialTemplates(prev => prev.some(t => t.id === template.id) ? prev : [template, ...prev]);
  }, []);

  useEffect(() => {
    if (cloudOfficialTemplates.length) void kvSet('official_templates', cloudOfficialTemplates);
  }, [cloudOfficialTemplates]);

  // Only download new frames, without delaying the rest of the squad sync.
  useEffect(() => {
    if (!profile.unlocked || !profile.session || !isOnline || !missingTemplateIds.length) return;
    let active = true;
    const loadMissing = async () => {
      for (const id of missingTemplateIds) {
        if (!active) return;
        const result = await postGasAction(profile, { action: 'template_get', templateId: id });
        if (!active || result.expired) return;
        if (result.ok && result.template?.id === id) addCloudOfficial(result.template);
        else showToast(result.error || 'Не удалось загрузить шаблон');
      }
    };
    void loadMissing();
    return () => { active = false; };
  }, [missingTemplateIds, profile.session, profile.unlocked, isOnline, addCloudOfficial, showToast]);

  const publishTemplate = async (template: CollageTemplate) => {
    if (publishingId || profile.role !== 'ADMIN') return;
    if (!isOnline) return showToast('Для публикации нужен интернет');
    if (!window.confirm(`Сделать «${template.name}» официальным? Шаблон увидит весь отряд.`)) return;
    setPublishingId(template.id);
    try {
      const result = await postGasAction(profile, { action: 'template_publish', template });
      if (result.expired) return await resetSession();
      if (!result.ok || result.template?.id !== template.id) {
        showToast(result.error || 'Штаб не подтвердил публикацию');
        return;
      }
      addCloudOfficial(result.template);
      void dispatchPushTaskEvent({ taskId: template.id, eventType: 'OFFICIAL_TEMPLATE', recipientProfileIds: roster.map(m => m.profileId), title: 'Новый шаблон Штаба', body: template.name, version: template.id });
      showToast('Шаблон опубликован для всего отряда');
    } finally {
      setPublishingId(null);
    }
  };
  const officialTemplates = useMemo(
    () => [...cloudOfficialTemplates, ...BUILTIN_TEMPLATES],
    [cloudOfficialTemplates]
  );
  const allTemplates = useMemo(
    () => [...customTemplates, ...officialTemplates],
    [customTemplates, officialTemplates]
  );

  const unreadCount = useMemo(
    () => announcements.filter((a) => !a.readByMe).length,
    [announcements]
  );

  const completedLessonIds = useMemo(
    () =>
      Object.values(lessonProgress)
        .filter((l) => l.completed)
        .map((l) => l.lessonId),
    [lessonProgress]
  );

  const markLessonComplete = useCallback(
    (lessonId: string) => {
      if (!profile.profileId) return;
      const meta = LESSONS_CATALOG.find((l) => l.id === lessonId);
      setLessonProgress((prev) => {
        const next: Record<string, LessonProgressRecord> = {
          ...prev,
          [lessonId]: {
            lessonId,
            version: meta?.version || 1,
            completed: true,
            skipped: false,
            currentStep: meta?.steps.length || 1,
            updatedAtMs: Date.now(),
          },
        };
        kvSet(scopedKey(profile.profileId, 'lesson_progress'), next);
        return next;
      });
    },
    [profile.profileId]
  );

  // Stage 18: Daily tip (1 per calendar day) + What's New
  const todayKey = getTodayDateKey();
  const activeTip = useMemo(() => {
    if (settings.tipsEnabled === false) return null;
    if (tipState.dismissedTipDateKey === todayKey) return null;
    if (tipState.lastTipDateKey === todayKey && tipState.lastTipId) {
      return DAILY_TIPS.find((t) => t.id === tipState.lastTipId) || DAILY_TIPS[0];
    }
    const dayNumber = Math.floor(Date.now() / (24 * 60 * 60 * 1000));
    return DAILY_TIPS[dayNumber % DAILY_TIPS.length];
  }, [settings.tipsEnabled, tipState.dismissedTipDateKey, tipState.lastTipDateKey, tipState.lastTipId, todayKey]);

  const activeWhatsNew = useMemo(() => {
    return (
      WHATS_NEW_RELEASES.find(
        (rel) => tipState.seenWhatsNewVersions?.[rel.featureKey] !== rel.version
      ) || null
    );
  }, [tipState.seenWhatsNewVersions]);

  const showFirstRunGuideCard =
    !tipState.onboardingDismissed && !completedLessonIds.includes('first_collage');

  // Stage 14: Soft Push Opt-in prompt after claiming/taking a task
  const maybePromptPushAfterAction = useCallback(async () => {
    if (settings.pushPromptNeverAsk) return;
    if ((settings.pushPromptDismissedCount || 0) >= 2) return;
    if (settings.pushPromptSnoozeUntilMs && Date.now() < settings.pushPromptSnoozeUntilMs) return;
    const state = await getPushClientState(profile.profileId);
    if (state.status === 'default' || state.status === 'unsubscribed') {
      setShowSoftPushPrompt(true);
    }
  }, [
    profile.profileId,
    settings.pushPromptDismissedCount,
    settings.pushPromptNeverAsk,
    settings.pushPromptSnoozeUntilMs,
  ]);

  // Stage 09: Atomic task claim with conflict handling
  const handleClaimTask = useCallback(
    async (task: SquadTask) => {
      const updatedTask: SquadTask = {
        ...task,
        status: 'Взял',
        assigneeNickname: profile.nickname,
        assigneeProfileId: profile.profileId,
        updatedAtMs: Date.now(),
      };


      if (!isOnline) return showToast('Чтобы взять задачу, подключитесь к интернету');
      let result = await postGasAction(profile, { action: 'task_claim', taskId: task.id, task: updatedTask });
      if (result.error === 'Неизвестная операция' && profile.role === 'MEMBER') {
        result = await postGasAction(profile, { action: 'task_update', task: updatedTask });
      }
      if (!result.ok) {
        showToast(result.error || 'Штаб не подтвердил назначение');
        await syncWithCloud(profile, true);
        return;
      }
      setTasks((prev) => {
        const next = prev.map((t) => (t.id === task.id ? updatedTask : t));
        kvSet('squad_tasks', next);
        return next;
      });
      showToast('Задача закреплена за вами');
      maybePromptPushAfterAction();
    },
    [isOnline, maybePromptPushAfterAction, profile, showToast, syncWithCloud]
  );

  // Stage 11: Task review / submission workflow
  const handleReviewTask = useCallback(
    async (
      task: SquadTask,
      decision: 'SUBMIT' | 'APPROVE' | 'CHANGES_REQUESTED',
      comment?: string,
      vkUrl?: string
    ) => {
      const nextTask: SquadTask = { ...task, updatedAtMs: Date.now() };
      if (decision === 'SUBMIT') {
        nextTask.status = 'В работе';
        nextTask.reviewStatus = 'PENDING_REVIEW';
        nextTask.submissionVersion = (task.submissionVersion || 0) + 1;
        nextTask.submissionComment = comment || undefined;
        nextTask.submittedByProfileId = profile.profileId;
        nextTask.submittedAtMs = Date.now();
        if (vkUrl) nextTask.vkPostUrl = vkUrl;
      } else if (decision === 'APPROVE') {
        nextTask.status = 'Готово';
        nextTask.reviewStatus = 'APPROVED';
        nextTask.reviewedByNickname = profile.nickname;
        nextTask.reviewedAtMs = Date.now();
        if (comment) nextTask.reviewerComment = comment;
      } else {
        nextTask.status = 'В работе';
        nextTask.reviewStatus = 'CHANGES_REQUESTED';
        nextTask.reviewerComment = comment || 'Нужны небольшие правки';
        nextTask.reviewedByNickname = profile.nickname;
        nextTask.reviewedAtMs = Date.now();
      }

      if (!isOnline) return showToast('Для сдачи и проверки нужен интернет');
      const result = await postGasAction(profile, { action: 'task_review_update', task: nextTask });
      if (!result.ok) {
        showToast(result.error || 'Штаб не подтвердил изменение');
        await syncWithCloud(profile, true);
        return;
      }
      setTasks((prev) => {
        const next = prev.map((t) => (t.id === task.id ? nextTask : t));
        kvSet('squad_tasks', next);
        return next;
      });
      if (decision === 'SUBMIT') {
        const staffIds = roster
          .filter((m) => m.role === 'ADMIN' || m.role === 'TRUSTED')
          .map((m) => m.profileId);
        dispatchPushTaskEvent({
          taskId: nextTask.id,
          eventType: 'SUBMITTED_FOR_REVIEW',
          recipientProfileIds: staffIds,
          title: 'Работа отправлена на проверку',
          body: `${profile.nickname}: ${nextTask.title}`,
          version: nextTask.submissionVersion || nextTask.updatedAtMs,
        });
        showToast('Работа отправлена на проверку');
        maybePromptPushAfterAction();
      } else if (decision === 'APPROVE' && nextTask.assigneeProfileId) {
        dispatchPushTaskEvent({
          taskId: nextTask.id,
          eventType: 'APPROVED',
          recipientProfileIds: [nextTask.assigneeProfileId],
          title: 'Задача принята',
          body: `${nextTask.title} · Принял: ${profile.nickname}`,
          version: nextTask.updatedAtMs,
        });
        showToast('Работа принята ✓');
      } else if (decision === 'CHANGES_REQUESTED' && nextTask.assigneeProfileId) {
        dispatchPushTaskEvent({
          taskId: nextTask.id,
          eventType: 'CHANGES_REQUESTED',
          recipientProfileIds: [nextTask.assigneeProfileId],
          title: 'Нужны правки по задаче',
          body: `${nextTask.title}: ${nextTask.reviewerComment}`,
          version: nextTask.updatedAtMs,
        });
        showToast('Возвращено на доработку');
      }
    },
    [isOnline, maybePromptPushAfterAction, profile, roster, syncWithCloud, showToast]
  );

  // Stage 08: Insert AI-generated post into existing collage or create a new one
  const handleApplyAiTextToCollage = useCallback(
    (postText: string, target: 'CURRENT' | 'NEW') => {
      const headline = postText
        .split('\n')
        .map((s) => s.trim())
        .find(Boolean)
        ?.slice(0, 80) || 'ССО «Авангард»';

      const newOverlay = {
        id: `txt_ai_${Date.now()}`,
        text: headline,
        xFraction: 0.5,
        yFraction: 0.82,
        fontSizeSp: 28,
        colorHex: '#FFFFFF',
        fontOption: 'Dela Gothic One',
        backdropStyle: 'NONE',
        rotationDegrees: 0,
        isBold: true,
      };

      if (target === 'CURRENT' && savedProjects[0]) {
        const proj = savedProjects[0];
        const st = createInitialEditorState(proj.template, proj, false, proj.linkedTaskId || null);
        setEditorState({
          ...st,
          textOverlays: [...st.textOverlays, newOverlay],
          postCaptionText: postText,
          hasUserEdits: true,
        });
        showToast('Заголовок и подпись добавлены в проект');
        return;
      }

      const defaultTpl =
        officialTemplates.find((t) => t.mode === 'POST_COLLAGE') || BUILTIN_TEMPLATES[0];
      const st = createInitialEditorState(defaultTpl, null, true, linkedTask?.id || null);
      setEditorState({
        ...st,
        textOverlays: [...st.textOverlays, newOverlay],
        postCaptionText: postText,
        hasUserEdits: true,
      });
      showToast('Создан новый коллаж с текстом поста');
    },
    [linkedTask?.id, officialTemplates, savedProjects, showToast]
  );

  const handlePrepareGuideStep = useCallback((lesson: LessonCatalogItem, stepIndex: number) => {
    setEditorState(null);
    setShowProfileModal(false);
    setShowNotifModal(false);
    setShowAccessModal(false);
    if (lesson.id === 'first_collage' || lesson.category === 'CREATE') {
      setActiveTab('CREATE');
      setCreateSubView('HUB');
      return;
    }
    if (lesson.id === 'resume_project') {
      if (stepIndex === 1) {
        setActiveTab('HOME');
      } else {
        setActiveTab('CREATE');
        setCreateSubView('HUB');
      }
      return;
    }
    if (lesson.category === 'AI') {
      setActiveTab('CREATE');
      setCreateSubView('AI');
    } else if (lesson.category === 'TASKS') {
      setActiveTab('TASKS');
      setTasksSubTab('FEED');
    } else if (lesson.category === 'PWA' || lesson.category === 'AUTH') {
      setActiveTab('HOME');
    }
  }, []);

  const navItems = [
    { id: 'HOME' as const, label: 'Главная', icon: Home, guide: 'nav-home' },
    { id: 'CREATE' as const, label: 'Создать', icon: Layers, guide: 'nav-create' },
    { id: 'TASKS' as const, label: 'Задачи', icon: CheckSquare, guide: 'nav-tasks' },
    { id: 'MATERIALS' as const, label: 'Материалы', icon: BookOpen, guide: 'nav-materials' },
  ];

  const desktopSidebar = viewport.width >= 1200 && navigator.maxTouchPoints === 0;
  const coverDock = viewport.isCoverScreen && !desktopSidebar;
  const tabletDock = !viewport.isPhone && !coverDock && !desktopSidebar;
  const coverCameraCorner: CoverCameraCorner = settings.coverCameraCorner
    ? settings.coverCameraCorner
    : viewport.isCoverFull
      ? 'bottom-right'
      : 'none';
  const coverDockSide: 'left' | 'right' = settings.coverDockSide
    ? settings.coverDockSide
    : coverCameraCorner === 'bottom-right'
      ? 'left'
      : 'right';
  const dockSide = coverDock
    ? coverDockSide
    : settings.tabletDockSide === 'left'
      ? 'left'
      : 'right';
  const nextCoverTask = useMemo(() => {
    const active = tasks.filter((t) => t.status !== 'Готово' && t.assigneeProfileId === profile.profileId);
    return active[0] || tasks.find((t) => t.status === 'Свободна') || null;
  }, [tasks, profile.profileId]);

  useEffect(() => {
    if (!coverDock || !settings.coverAodEnabled || coverAodOpen || !profile.unlocked || editorState) return;
    let timer = window.setTimeout(() => setCoverAodOpen(true), 60_000);
    const reset = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setCoverAodOpen(true), 60_000);
    };
    window.addEventListener('pointerdown', reset, { passive: true });
    window.addEventListener('keydown', reset, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', reset);
      window.removeEventListener('keydown', reset);
    };
  }, [coverDock, settings.coverAodEnabled, coverAodOpen, profile.unlocked, editorState]);
  const badgeCount = unreadCount + syncQueue.length;

  return (
    <div ref={appContainerRef} className="@container min-h-dvh bg-[#070B0D] text-white">
      {!bootstrapped || sessionStatus === 'LOADING' ? (
        <div className="min-h-dvh bg-[#070B0D] flex items-center justify-center text-xs text-[#A7B5BC]">
          Загрузка Аванпоста...
        </div>
      ) : !profile.unlocked || sessionStatus === 'SIGNED_OUT' || sessionStatus === 'EXPIRED' ? (
        <div className={coverDock ? 'cover-auth-shell' : undefined} data-cam-corner={coverDock ? coverCameraCorner : undefined}>
          <AuthGateScreen profile={profile} onUnlock={handleSaveProfile} />
        </div>
      ) : profile.isBlocked && profile.role !== 'ADMIN' ? (
        <div className="min-h-dvh bg-[#070B0D] text-white flex flex-col items-center justify-center p-6 text-center space-y-4">
          <ShieldAlert className="w-12 h-12 text-[#FF009D]" />
          <h1 className="text-lg font-extrabold">Доступ ограничен</h1>
          <p className="text-xs text-[#A7B5BC] max-w-xs">
            Администратор пресс-центра временно приостановил доступ для этого профиля.
          </p>
          <button
            type="button"
            onClick={() => syncWithCloud(profile, false)}
            className="rounded-xl bg-[#0BFF11] px-4 py-2.5 text-xs font-extrabold text-[#070B0D]"
          >
            Проверить статус ↻
          </button>
        </div>
      ) : editorState ? (
        <div className={coverDock ? 'cover-editor-shell' : undefined} data-cam-corner={coverDock ? coverCameraCorner : undefined}>
          <CollageEditor
            editorState={editorState}
            isLiteMode={settings.isLiteMode}
            alwaysShowAllTools={settings.alwaysShowAllTools}
            defaultExportFormat={settings.defaultExportFormat}
            profile={profile}
            availableTemplates={allTemplates}
            onToggleAllTools={(next) =>
              setSettings((prev) => ({
                ...prev,
                alwaysShowAllTools: next,
                isLiteMode: !next,
              }))
            }
            onChangeState={setEditorState}
            onSaveProject={async (st) => {
              const proj: SavedProject = {
                ownerProfileId: profile.profileId,
                projectId: st.projectId,
                projectName: st.projectName,
                template: st.template,
                slotStates: st.slotStates,
                textOverlays: st.textOverlays,
                inversionStrokes: st.inversionStrokes,
                customOverlayUrl: st.customOverlayUrl,
                customBackgroundHex: st.customBackgroundHex,
                badgeTitleOverride: st.badgeTitleOverride,
                postCaptionText: st.postCaptionText,
                linkedTaskId: st.linkedTaskId,
                updatedAt: Date.now(),
              };
              const saveRes = await saveProject(proj, profile.profileId);
              if (saveRes.ok) {
                const list = await listProjects(profile.profileId);
                setSavedProjects(list);
              }
              return saveRes;
            }}
            onBack={() => setEditorState(null)}
            onReturnToTask={(taskId) => {
              setEditorState(null);
              setFocusedTaskId(taskId);
              setActiveTab('TASKS');
              setTasksSubTab('FEED');
            }}
            onSendToAiWithPhoto={(imgUrl, hint) => {
              setEditorState(null);
              setPendingAiImage(imgUrl);
              if (!linkedTask) {
                setLinkedTask({
                  id: `photo_${Date.now()}`,
                  title: editorState.projectName,
                  description: hint,
                  origin: 'STAFF',
                  linkedPrompt: hint,
                  status: 'Свободна',
                  createdBy: profile.nickname,
                  createdAtMs: Date.now(),
                  updatedAtMs: Date.now(),
                });
              }
              setActiveTab('CREATE');
              setCreateSubView('AI');
            }}
            onShowToast={showToast}
          />
          {toastMsg && (
            <div
              className={`fixed left-1/2 -translate-x-1/2 z-50 rounded-xl border border-[#0BFF11] bg-[#0E1417] px-4 py-2 text-xs font-bold text-white shadow-2xl ${
                coverDock && coverCameraCorner === 'bottom-right' ? 'bottom-[142px]' : 'bottom-5'
              }`}
            >
              {toastMsg}
            </div>
          )}
        </div>
      ) : (
        <div
          data-side={coverDock || tabletDock ? dockSide : undefined}
          data-cam-corner={coverDock ? coverCameraCorner : undefined}
          className={coverDock
            ? 'cover-shell min-h-dvh flex flex-col'
            : viewport.isPhone
              ? 'min-h-dvh flex flex-col [--dock-gap:calc(86px+env(safe-area-inset-bottom))]'
              : tabletDock ? 'tablet-shell min-h-dvh flex' : 'min-h-dvh flex'}
        >
          {desktopSidebar && (
            <aside className="w-[228px] shrink-0 sticky top-0 h-dvh border-r border-[#232F36] bg-[#0E1417] flex flex-col justify-between p-3 z-30">
              <div className="space-y-4">
                <button
                  type="button"
                  onClick={() => setActiveTab('HOME')}
                  className="w-full flex items-center gap-2.5 text-left"
                >
                  <img
                    src="/assets/img_avanpost_logo.png"
                    alt="Аванпост"
                    className="w-9 h-9 rounded-xl object-contain bg-[#070B0D] p-1 border border-[#232F36] shrink-0"
                  />
                  <div className="min-w-0">
                    <h1 className="font-['Dela_Gothic_One'] text-sm tracking-wide text-white leading-tight truncate">
                      АВАНПОСТ
                    </h1>
                    <p className="text-[11px] font-bold text-[#0BFF11] truncate">ССО «Авангард»</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setWizardRequest({ mode: 'POST_COLLAGE', template: null })}
                  className="w-full min-h-[42px] rounded-xl bg-[#0BFF11] text-[#070B0D] px-3 py-2 text-xs font-extrabold flex items-center justify-center gap-1.5 hover:brightness-105"
                >
                  <Plus className="w-4 h-4" />
                  <span>Новый коллаж</span>
                </button>

                <nav className="space-y-1">
                  {navItems.map((item) => {
                    const Icon = item.icon;
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        data-guide={item.guide}
                        onClick={() => setActiveTab(item.id)}
                        className={`w-full min-h-[42px] rounded-xl px-3 py-2 flex items-center gap-2.5 text-xs font-extrabold transition ${
                          active
                            ? 'bg-[#0BFF11]/12 text-[#0BFF11] border border-[#0BFF11]/40'
                            : 'text-[#A7B5BC] hover:text-white border border-transparent hover:bg-[#151D22]'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </nav>
              </div>

              <div className="space-y-2 border-t border-[#232F36] pt-3">
                <button
                  type="button"
                  onClick={() => setShowNotifModal(true)}
                  className="w-full min-h-[40px] rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 flex items-center justify-between text-xs font-bold text-white hover:border-[#01A824]"
                >
                  <span className="flex items-center gap-2">
                    <Bell className="w-4 h-4 text-[#0BFF11]" />
                    <span>Уведомления</span>
                  </span>
                  {badgeCount > 0 && (
                    <span className="min-w-5 h-5 px-1.5 rounded-full bg-[#FF009D] text-[10px] font-extrabold text-white flex items-center justify-center">
                      {badgeCount}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  data-guide="header-profile"
                  onClick={() => setShowProfileModal(true)}
                  className="w-full rounded-xl border border-[#232F36] bg-[#151D22] p-2 flex items-center gap-2.5 text-left hover:border-[#01A824]"
                >
                  <div className="w-9 h-9 rounded-lg border border-[#232F36] bg-[#070B0D] overflow-hidden flex items-center justify-center text-base shrink-0">
                    {profile.avatarPhotoDataUrl ? (
                      <img
                        src={profile.avatarPhotoDataUrl}
                        alt={profile.nickname}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span>{profile.avatarEmoji || '⚡'}</span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-white truncate">
                      {profile.nickname || 'Боец'}
                    </p>
                    <p className="text-[10px] font-bold text-[#0BFF11]">
                      {profile.role === 'ADMIN'
                        ? 'Админ'
                        : profile.role === 'TRUSTED'
                        ? 'Доверенный'
                        : 'Боец'}
                    </p>
                  </div>
                </button>
              </div>
            </aside>
          )}

          {/* Шапка, уведомления и рабочая область */}
          <div className="flex-1 min-w-0 flex flex-col min-h-dvh">
            {!desktopSidebar && (
              <header className="sticky top-0 z-30 border-b border-[#232F36] bg-[#0E1417]/95 backdrop-blur px-3 py-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src="/assets/img_avanpost_logo.png"
                    alt="Аванпост"
                    className="w-8 h-8 rounded-lg object-contain bg-[#070B0D] p-0.5 border border-[#232F36]"
                  />
                  <div className="min-w-0">
                    <h1 className="font-['Dela_Gothic_One'] text-sm tracking-wide text-white leading-tight truncate">
                      АВАНПОСТ
                    </h1>
                    <p className="text-[11px] font-bold text-[#0BFF11] truncate">ССО «Авангард»</p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {tabletDock && (
                    <button type="button" className="action-alt !min-h-10 !w-auto !rounded-full"
                      onClick={() => setWizardRequest({ mode: 'POST_COLLAGE', template: null })}>
                      <Plus size={17} className="text-[#0BFF11]" /> Новый коллаж
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowNotifModal(true)}
                    className="relative min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl border border-[#232F36] bg-[#151D22] text-white"
                    aria-label="Уведомления"
                  >
                    <Bell className="w-4 h-4" />
                    {badgeCount > 0 && (
                      <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-[#FF009D] text-[10px] font-extrabold text-white flex items-center justify-center">
                        {badgeCount}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    data-guide="header-profile"
                    onClick={() => setShowProfileModal(true)}
                    className="w-10 h-10 rounded-xl border border-[#232F36] bg-[#151D22] overflow-hidden flex items-center justify-center text-base"
                    aria-label="Мой профиль"
                  >
                    {profile.avatarPhotoDataUrl ? (
                      <img
                        src={profile.avatarPhotoDataUrl}
                        alt={profile.nickname}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span>{profile.avatarEmoji || '⚡'}</span>
                    )}
                  </button>
                </div>
              </header>
            )}

            <VkBrowserBanner onShowToast={showToast} />
            <OfflineBanner queueCount={syncQueue.length} />
            <UpdateReadyBanner
              visible={updateReady}
              onApply={applyUpdate}
              onDismiss={dismissUpdate}
            />

            {/* Soft Push Opt-In Prompt (Stage 14) */}
            {showSoftPushPrompt && (
              <div className="mx-3 mt-2 rounded-2xl border border-[#01A824] bg-[#0E1417] p-3.5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-extrabold text-white">Напоминать о дедлайнах и правках?</p>
                    <p className="text-[11px] text-[#A7B5BC]">
                      Пришлём push, когда останется 24 часа или Штаб проверит ваш пост.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      setShowSoftPushPrompt(false);
                      const res = await subscribeDeviceToPush({
                        profileId: profile.profileId,
                        deviceLabel: profile.nickname || 'Телефон',
                        categories: settings.pushCategories,
                      });
                      if (res.ok) {
                        showToast('Уведомления о задачах включены!');
                      } else {
                        showToast(res.error || 'Откройте Профиль → Уведомления');
                      }
                    }}
                    className="rounded-xl bg-[#0BFF11] px-3 py-1.5 text-xs font-extrabold text-[#070B0D]"
                  >
                    Включить уведомления
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowSoftPushPrompt(false);
                      const count = (settings.pushPromptDismissedCount || 0) + 1;
                      setSettings((prev) => ({
                        ...prev,
                        pushPromptDismissedCount: count,
                        pushPromptSnoozeUntilMs: Date.now() + 7 * 24 * 60 * 60 * 1000,
                        pushPromptNeverAsk: count >= 2,
                      }));
                    }}
                    className="rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-1.5 text-xs font-bold text-[#A7B5BC]"
                  >
                    Не сейчас
                  </button>
                </div>
              </div>
            )}

            {/* Main Content */}
            <main
              className={`flex-1 ${
                viewport.isPhone ? 'pb-[calc(6.25rem+env(safe-area-inset-bottom))]' : 'pb-6'
              }`}
            >
        {activeTab === 'HOME' && (
          <HomeScreen
            profile={profile}
            tasks={tasks}
            savedProjects={savedProjects}
            officialTemplates={officialTemplates}
            activeDraftProjectId={null}
            activeTip={activeTip}
            activeWhatsNew={activeWhatsNew}
            showFirstRunGuideCard={showFirstRunGuideCard}
            onOpenTask={(task) => {
              setFocusedTaskId(task.id);
              setActiveTab('TASKS');
              setTasksSubTab('FEED');
            }}
            onClaimFreeTask={handleClaimTask}
            onGoToMyTasks={() => {
              setActiveTab('TASKS');
              setTasksSubTab('FEED');
            }}
            onGoToFreeTasks={() => {
              setActiveTab('TASKS');
              setTasksSubTab('FEED');
            }}
            onGoToReviewTasks={() => {
              setActiveTab('TASKS');
              setTasksSubTab('FEED');
            }}
            onGoToCalendar={() => {
              setActiveTab('TASKS');
              setTasksSubTab('CALENDAR');
            }}
            onStartCollageWizard={() => setWizardRequest({ mode: 'POST_COLLAGE', template: null })}
            onStartAiPost={() => {
              setActiveTab('CREATE');
              setCreateSubView('AI');
            }}
            onOpenProject={(proj) =>
              setEditorState(
                createInitialEditorState(proj.template, proj, false, proj.linkedTaskId || null)
              )
            }
            onGoToAllProjects={() => {
              setActiveTab('CREATE');
              setCreateSubView('PROJECTS');
            }}
            onPickTemplateForWizard={(tpl) =>
              setWizardRequest({ mode: tpl.mode, template: tpl })
            }
            onGoToAllTemplates={() => {
              setActiveTab('CREATE');
              setCreateSubView('TEMPLATES');
            }}
            onOpenLessonStory={(lessonId) => {
              const found = LESSONS_CATALOG.find((l) => l.id === lessonId);
              if (found) setActiveStoryLesson(found);
            }}
            onOpenInteractiveTour={(lessonId) => {
              const found = LESSONS_CATALOG.find((l) => l.id === lessonId);
              if (found) setActiveTourLesson(found);
            }}
            onDismissFirstRunGuide={() => {
              setTipState((prev) => {
                const next = { ...prev, onboardingDismissed: true };
                kvSet(scopedKey(profile.profileId, 'tips_whats_new'), next);
                return next;
              });
            }}
            onDismissTip={() => {
              setTipState((prev) => {
                const next = { ...prev, dismissedTipDateKey: todayKey, lastTipDateKey: todayKey };
                kvSet(scopedKey(profile.profileId, 'tips_whats_new'), next);
                return next;
              });
            }}
            onDismissWhatsNew={() => {
              if (!activeWhatsNew) return;
              setTipState((prev) => {
                const next: TipAndWhatsNewState = {
                  ...prev,
                  seenWhatsNewVersions: {
                    ...(prev.seenWhatsNewVersions || {}),
                    [activeWhatsNew.featureKey]: activeWhatsNew.version,
                  },
                };
                kvSet(scopedKey(profile.profileId, 'tips_whats_new'), next);
                return next;
              });
            }}
          />
        )}

        {activeTab === 'CREATE' && (
          <CreateHubScreen
            profile={profile}
            subView={createSubView}
            onChangeSubView={setCreateSubView}
            templates={allTemplates}
            savedProjects={savedProjects}
            linkedTask={linkedTask}
            onClearLinkedTask={() => setLinkedTask(null)}
            onStartWizard={(mode, tpl) => setWizardRequest({ mode, template: tpl || null })}
            onOpenTemplateDirect={(tpl) =>
              setEditorState(createInitialEditorState(tpl, null, true, linkedTask?.id || null))
            }
            onOpenProject={(proj) =>
              setEditorState(
                createInitialEditorState(proj.template, proj, false, proj.linkedTaskId || null)
              )
            }
            onDeleteProject={async (projectId) => {
              await deleteProject(projectId, profile.profileId);
              setSavedProjects(await listProjects(profile.profileId));
              showToast('Проект удалён');
            }}
            onAddCustomTemplate={async (tpl) => {
              const next = [tpl, ...customTemplates];
              setCustomTemplates(next);
              await kvSet('custom_templates', next);
            }}
            onDeleteCustomTemplate={async (tplId) => {
              const next = customTemplates.filter((t) => t.id !== tplId);
              setCustomTemplates(next);
              await kvSet('custom_templates', next);
              showToast('Шаблон удалён');
            }}
            onPublishOfficialTemplate={publishTemplate}
            onShowToast={showToast}
            renderAiScreen={() => (
              <AiChatScreen onBack={() => setCreateSubView('HUB')}
                profile={profile}
                settings={settings}
                messages={aiMessages}
                songs={songs}
                isLiteMode={settings.isLiteMode}
                linkedTaskTitle={linkedTask?.title}
                linkedTaskPrompt={linkedTask?.linkedPrompt || linkedTask?.description}
                pendingImageDataUrl={pendingAiImage}
                hasActiveDraft={savedProjects.length > 0}
                onClearLinkedTask={() => setLinkedTask(null)}
                onClearPendingImage={() => setPendingAiImage(null)}
                onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
                onAddMessage={(msg) => {
                  setAiMessages((prev) => {
                    const next = [...prev, msg].slice(-40);
                    kvSet(scopedKey(profile.profileId, 'ai_messages'), next);
                    return next;
                  });
                }}
                onClearMessages={() => {
                  setAiMessages([]);
                  kvSet(scopedKey(profile.profileId, 'ai_messages'), []);
                }}
                onUpdateSongs={(nextSongs) => {
                  setSongs(nextSongs);
                  kvSet('squad_songs', nextSongs);
                  if (profile.role === 'ADMIN' || profile.role === 'TRUSTED') {
                    sendCloudMutation('songs_replace', 'Обновление базы песен', {
                      action: 'songs_replace',
                      songs: nextSongs,
                    });
                  }
                }}
                onApplyTextToCollage={handleApplyAiTextToCollage}
                syncingCloud={syncingCloud}
                onRefreshCloud={() => syncWithCloud(profile, false)}
                onShowToast={showToast}
              />
            )}
          />
        )}

        {activeTab === 'TASKS' && (
          <TasksHubScreen
            profile={profile}
            subTab={tasksSubTab}
            onChangeSubTab={setTasksSubTab}
            tasks={tasks}
            roster={roster}
            customDates={customDates}
            allTemplates={allTemplates}
            focusedTaskId={focusedTaskId}
            onClearFocusedTask={() => setFocusedTaskId(null)}
            isOnline={isOnline}
            syncingCloud={syncingCloud}
            onRefreshCloud={() => syncWithCloud(profile, false)}
            onSaveTask={(task) => {
              setTasks((prev) => {
                const exists = prev.some((t) => t.id === task.id);
                const next = exists ? prev.map((t) => (t.id === task.id ? task : t)) : [task, ...prev];
                kvSet('squad_tasks', next);
                return next;
              });
              sendCloudMutation('task_update', `Задача: ${task.title}`, {
                action: 'task_update',
                task,
              });
            }}
            onClaimTask={handleClaimTask}
            onReviewTask={handleReviewTask}
            onDeleteTask={(taskId) => {
              const next = tasks.filter((t) => t.id !== taskId);
              setTasks(next);
              kvSet('squad_tasks', next);
              sendCloudMutation('task_delete', 'Удаление задачи', {
                action: 'task_delete',
                taskId,
              });
            }}
            onOpenTaskInTemplate={(task) => {
              setLinkedTask(task);
              if (task.linkedTemplateId) {
                const tpl = allTemplates.find((t) => t.id === task.linkedTemplateId);
                if (tpl) {
                  setWizardRequest({ mode: tpl.mode, template: tpl });
                  return;
                }
              }
              setActiveTab('CREATE');
              setCreateSubView('TEMPLATES');
              showToast('Выберите шаблон — задача привязана');
            }}
            onOpenTaskInAi={(task) => {
              setLinkedTask(task);
              setActiveTab('CREATE');
              setCreateSubView('AI');
            }}
            onAddCustomDate={(ev) => {
              const next = [ev, ...customDates];
              setCustomDates(next);
              kvSet('custom_dates', next);
            }}
            onUpdateRosterMember={async (memberProfileId, patch) => {
              const result = await postGasAction(profile, { action: 'user_update', profileId: memberProfileId, patch });
              if (!result.ok || !result.user) {
                showToast(result.error || 'Сервер не подтвердил изменение');
                return;
              }
              showToast('Права участника обновлены');
              await syncWithCloud(profile, true);
            }}
            onDeleteRosterMember={async (memberProfileId) => {
              const result = await postGasAction(profile, { action: 'user_delete', profileId: memberProfileId });
              if (!result.ok || result.deletedId !== memberProfileId) {
                showToast(result.error || 'Сервер не подтвердил удаление');
                return;
              }
              const next = roster.filter(m => m.profileId !== memberProfileId);
              setRoster(next);
              await kvSet('squad_roster', next);
              showToast('Боец удалён из списка Штаба');
            }}
            onOpenMemberTransferQr={member => openMemberQr(member, false)}
            onCreatePresetMemberQr={member => openMemberQr(member, true)}
            onOpenInviteQr={async () => {
              const result = await postGasAction(profile, { action: 'invite' });
              if (!result.ok || !result.activation) {
                showToast(result.error || 'Приглашение не создано');
                return;
              }
              setQrDisplayPayload({
                title: 'Приглашение в Штаб',
                subtitle: 'Одноразовый QR действует 15 минут. Новый код заменяет предыдущий.',
                payload: {
                  type: 'AVANPOST_INVITE_V1', activation: result.activation,
                  repoSlug: profile.repoSlug, gasUrl: ROSTER_URL, role: 'MEMBER', issuedBy: profile.nickname,
                },
              });
            }}
            onShowToast={showToast}
          />
        )}

        {activeTab === 'MATERIALS' && (
          <MaterialsScreen
            profile={profile}
            subTab={materialsSubTab}
            onChangeSubTab={setMaterialsSubTab}
            guides={guides}
            videoGuides={videoGuides}
            ideas={ideas}
            polls={polls}
            notes={notes}
            completedLessonIds={completedLessonIds}
            onOpenLessonStory={(lesson) => setActiveStoryLesson(lesson)}
            onStartLessonTour={(lesson) => setActiveTourLesson(lesson)}
            onOpenVideoGuide={(vg, initialSec) =>
              setActiveVideoModal({ guide: vg, initialSec })
            }
            onSaveVideoGuide={(vg) => {
              const exists = videoGuides.some((item) => item.id === vg.id);
              const next = exists
                ? videoGuides.map((item) => (item.id === vg.id ? vg : item))
                : [vg, ...videoGuides];
              setVideoGuides(next);
              kvSet('video_guides', next);
              sendCloudMutation('video_guides_replace', `Видеогайд: ${vg.title}`, {
                action: 'video_guides_replace',
                videoGuides: next,
              });
            }}
            onDeleteVideoGuide={(vgId) => {
              const next = videoGuides.filter((item) => item.id !== vgId);
              const safeNext = next.length > 0 ? next : DEFAULT_VIDEO_GUIDES;
              setVideoGuides(safeNext);
              kvSet('video_guides', safeNext);
              sendCloudMutation('video_guides_replace', 'Удаление видеогайда', {
                action: 'video_guides_replace',
                videoGuides: safeNext,
              });
              showToast('Видеогайд удалён');
            }}
            onOpenCalendar={() => {
              setActiveTab('TASKS');
              setTasksSubTab('CALENDAR');
            }}
            onToggleGuideRead={(guideId) => {
              const next = guides.map((g) => {
                if (g.id !== guideId) return g;
                const has = g.readByNicknames.includes(profile.nickname);
                return {
                  ...g,
                  readByNicknames: has
                    ? g.readByNicknames.filter((n) => n !== profile.nickname)
                    : [...g.readByNicknames, profile.nickname],
                };
              });
              setGuides(next);
              kvSet('squad_guides', next);
              sendCloudMutation('guides_replace', 'Отметка прочтения гайда', {
                action: 'guides_replace',
                guides: next,
              });
            }}
            onToggleGuideLike={(guideId) => {
              const next = guides.map((g) => {
                if (g.id !== guideId) return g;
                const has = g.likedByNicknames.includes(profile.nickname);
                return {
                  ...g,
                  likedByNicknames: has
                    ? g.likedByNicknames.filter((n) => n !== profile.nickname)
                    : [...g.likedByNicknames, profile.nickname],
                };
              });
              setGuides(next);
              kvSet('squad_guides', next);
              sendCloudMutation('guides_replace', 'Оценка гайда', {
                action: 'guides_replace',
                guides: next,
              });
            }}
            onSaveGuide={(guide) => {
              const next = [guide, ...guides];
              setGuides(next);
              kvSet('squad_guides', next);
              sendCloudMutation('guides_replace', 'Новый гайд', {
                action: 'guides_replace',
                guides: next,
              });
            }}
            onDeleteGuide={(guideId) => {
              const next = guides.filter((g) => g.id !== guideId);
              setGuides(next);
              kvSet('squad_guides', next);
              sendCloudMutation('guides_replace', 'Удаление гайда', {
                action: 'guides_replace',
                guides: next,
              });
            }}
            onAddIdea={(text) => {
              const next: IdeaItem[] = [
                {
                  id: `idea_${Date.now()}`,
                  text,
                  author: profile.nickname,
                  createdAtMs: Date.now(),
                },
                ...ideas,
              ];
              setIdeas(next);
              kvSet('squad_ideas', next);
              sendCloudMutation('ideas_replace', 'Новая идея поста', {
                action: 'ideas_replace',
                ideas: next,
              });
            }}
            onConvertIdeaToTask={(idea) => {
              const newTask: SquadTask = {
                id: `task_idea_${Date.now()}`,
                title: idea.text.slice(0, 64),
                description: `Предложил боец ${idea.author}: ${idea.text}`,
                origin: 'IDEA',
                linkedPrompt: idea.text,
                status: 'Свободна',
                createdBy: profile.nickname,
                createdAtMs: Date.now(),
                updatedAtMs: Date.now(),
              };
              const nextTasks = [newTask, ...tasks];
              setTasks(nextTasks);
              kvSet('squad_tasks', nextTasks);
              sendCloudMutation('task_update', `Задача из идеи: ${newTask.title}`, {
                action: 'task_update',
                task: newTask,
              });

              const nextIdeas = ideas.map((i) =>
                i.id === idea.id ? { ...i, convertedTaskId: newTask.id } : i
              );
              setIdeas(nextIdeas);
              kvSet('squad_ideas', nextIdeas);
              sendCloudMutation('ideas_replace', 'Конвертация идеи в задачу', {
                action: 'ideas_replace',
                ideas: nextIdeas,
              });
              showToast('Идея перенесена в ленту задач!');
            }}
            onDeleteIdea={(ideaId) => {
              const next = ideas.filter((i) => i.id !== ideaId);
              setIdeas(next);
              kvSet('squad_ideas', next);
              sendCloudMutation('ideas_replace', 'Удаление идеи', {
                action: 'ideas_replace',
                ideas: next,
              });
            }}
            onCreatePoll={(question, options) => {
              const poll: SquadPoll = {
                id: `poll_${Date.now()}`,
                question,
                options: options.map((text, i) => ({
                  id: `opt_${i}`,
                  text,
                  votesBy: [],
                })),
                createdBy: profile.nickname,
                createdAtMs: Date.now(),
              };
              const next = [poll, ...polls];
              setPolls(next);
              kvSet('squad_polls', next);
              sendCloudMutation('polls_replace', 'Новый опрос', {
                action: 'polls_replace',
                polls: next,
              });
            }}
            onVotePoll={(pollId, optionId) => {
              const next = polls.map((p) => {
                if (p.id !== pollId) return p;
                return {
                  ...p,
                  options: p.options.map((o) => {
                    const filtered = o.votesBy.filter((n) => n !== profile.nickname);
                    return o.id === optionId
                      ? { ...o, votesBy: [...filtered, profile.nickname] }
                      : { ...o, votesBy: filtered };
                  }),
                };
              });
              setPolls(next);
              kvSet('squad_polls', next);
              sendCloudMutation('polls_replace', 'Голос в опросе', {
                action: 'polls_replace',
                polls: next,
              });
            }}
            onDeletePoll={(pollId) => {
              const next = polls.filter((p) => p.id !== pollId);
              setPolls(next);
              kvSet('squad_polls', next);
              sendCloudMutation('polls_replace', 'Удаление опроса', {
                action: 'polls_replace',
                polls: next,
              });
            }}
            onAddNote={(title, body, url) => {
              const next: PersonalNote[] = [
                {
                  id: `note_${Date.now()}`,
                  ownerProfileId: profile.profileId,
                  title,
                  body,
                  url,
                  createdAtMs: Date.now(),
                },
                ...notes,
              ];
              setNotes(next);
              kvSet(scopedKey(profile.profileId, 'personal_notes'), next);
            }}
            onDeleteNote={(noteId) => {
              const next = notes.filter((n) => n.id !== noteId);
              setNotes(next);
              kvSet(scopedKey(profile.profileId, 'personal_notes'), next);
            }}
            onOpenAccessModal={() => setShowAccessModal(true)}
            syncingCloud={syncingCloud}
            onRefreshCloud={() => syncWithCloud(profile, false)}
            onShowToast={showToast}
          />
        )}
            </main>

            {/* Bottom 4-tab Navigation (Phone only — Tablets use Navigation Rail / Sidebar) */}
            {!desktopSidebar && (
              <nav className="mobile-dock" aria-label="Основное меню">
                <div className="mobile-dock-track" style={{ '--dock-offset': navItems.findIndex(item => item.id === activeTab) * 100 + '%' } as React.CSSProperties}>
                  {navItems.map(({ id, icon: Icon, label, guide }) => (
                    <button key={id} type="button" data-guide={guide}
                      aria-label={label} title={label} aria-current={activeTab === id ? 'page' : undefined}
                      onClick={() => setActiveTab(id)}>
                      <Icon size={22} strokeWidth={2} aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              </nav>
            )}
          </div>
        </div>
      )}

      {/* 3-Step Collage / Carousel Wizard (Stage 06) */}
      {wizardRequest && (
        <CollageWizardModal
          mode={wizardRequest.mode}
          initialTemplate={wizardRequest.template}
          templates={allTemplates}
          linkedTaskId={linkedTask?.id || null}
          defaultExportFormat={settings.defaultExportFormat}
          onOpenInEditor={(state) => {
            setWizardRequest(null);
            setEditorState({ ...state, ownerProfileId: profile.profileId });
          }}
          onClose={() => setWizardRequest(null)}
          onShowToast={showToast}
        />
      )}

      {showProfileModal && (
        <ProfileModal
          dockSide={coverDock || tabletDock ? dockSide : undefined}
          onDockSideChange={(side) =>
            setSettings((prev) =>
              coverDock ? { ...prev, coverDockSide: side } : { ...prev, tabletDockSide: side }
            )
          }
          coverMode={coverDock}
          coverCameraCorner={coverCameraCorner}
          onCoverCameraCornerChange={(corner) =>
            setSettings((prev) => ({ ...prev, coverCameraCorner: corner }))
          }
          coverAodEnabled={settings.coverAodEnabled}
          onCoverAodEnabledChange={(next) =>
            setSettings((prev) => ({ ...prev, coverAodEnabled: next }))
          }
          onOpenCoverAod={() => setCoverAodOpen(true)}
          profile={profile}
          roster={roster}
          syncingCloud={syncingCloud}
          onSaveProfile={handleSaveProfile}
          onOpenAccess={() => {
            setShowProfileModal(false);
            setShowAccessModal(true);
          }}
          onOpenTransferQr={() => openMemberQr({ ...profile, lastSeenMillis: Date.now() }, false)}
          onSyncNow={() => syncWithCloud(profile, false)}
          onClose={() => setShowProfileModal(false)}
          onShowToast={showToast}
        />
      )}

      {/* Notifications & Push Settings Modal */}
      {showNotifModal && (
        <NotificationsModal
          profile={profile}
          settings={settings}
          announcements={announcements}
          syncQueue={syncQueue}
          syncingCloud={syncingCloud}
          onRefreshCloud={() => syncWithCloud(profile, false)}
          onPublishAnnouncement={(title, body, actionUrl) => {
            const newAnn: SquadAnnouncement = {
              id: `press_${Date.now()}`,
              kind: 'PRESS',
              title,
              body,
              actionUrl,
              createdAtMs: Date.now(),
              readByMe: true,
            };
            const next = [newAnn, ...announcements];
            setAnnouncements(next);
            kvSet('announcements', next);
            sendCloudMutation('announcement_push', `Объявление: ${title}`, {
              action: 'announcement_push',
              announcement: {
                id: newAnn.id,
                title: newAnn.title,
                body: newAnn.body,
                actionUrl: newAnn.actionUrl,
                createdAtMillis: newAnn.createdAtMs,
              },
            });
            showToast('Объявление отправлено всему отряду');
          }}
          onMarkAllRead={() => {
            const next = announcements.map((a) => ({ ...a, readByMe: true }));
            setAnnouncements(next);
            kvSet('announcements', next);
          }}
          onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
          onOpenTask={(taskId) => {
            setFocusedTaskId(taskId);
            setActiveTab('TASKS');
            setTasksSubTab('FEED');
          }}
          onOpenRecoverPushLesson={() => {
            const found = LESSONS_CATALOG.find((l) => l.id === 'recover_push');
            if (found) setActiveStoryLesson(found);
          }}
          onRetrySyncQueue={flushSyncQueue}
          onClearSyncQueue={async () => {
            for (const q of syncQueue) await removeSyncItem(q.id);
            setSyncQueue([]);
          }}
          onClose={() => setShowNotifModal(false)}
          onShowToast={showToast}
        />
      )}

      {/* Access & Bridge Modal */}
      {showAccessModal && (
        <AccessAndBridgeModal
          profile={profile}
          settings={settings}
          syncingCloud={syncingCloud}
          onRefreshCloud={() => syncWithCloud(profile, false)}
          onPushAllToCloud={async () => {
            if (!profile.gasUrl) {
              showToast('Сначала укажите URL Google Apps Script');
              return;
            }
            setSyncingCloud(true);
            try {
              const successful = await Promise.all([
                sendCloudMutation('songs_replace', 'Выгрузка базы песен', {
                  action: 'songs_replace',
                  songs,
                }),
                sendCloudMutation('guides_replace', 'Выгрузка гайдов', {
                  action: 'guides_replace',
                  guides,
                }),
              ]);
              if (successful.every(Boolean)) showToast('Песни и гайды отправлены в облако');
            } finally {
              setSyncingCloud(false);
            }
          }}
          onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
          onResetSession={resetSession}
          onClose={() => setShowAccessModal(false)}
          onShowToast={showToast}
        />
      )}

      {qrDisplayPayload && (
        <QrCodeDisplayModal
          title={qrDisplayPayload.title}
          subtitle={qrDisplayPayload.subtitle}
          payload={qrDisplayPayload.payload}
          onClose={() => setQrDisplayPayload(null)}
        />
      )}

      {/* Interactive Live Tour & Story Guide Modals (Stages 16 & 17) */}
      <GuideEngine
        lesson={activeTourLesson}
        onClose={() => setActiveTourLesson(null)}
        onComplete={markLessonComplete}
        onPrepareStep={handlePrepareGuideStep}
      />

      {activeStoryLesson && <StoryGuideModal
        lesson={activeStoryLesson}
        onClose={() => setActiveStoryLesson(null)}
        onComplete={markLessonComplete}
        onTryLive={(lesson) => setActiveTourLesson(lesson)}
        onShowToast={showToast}
      />}

      {/* Dynamic VK Video Guide Theater Modal */}
      {activeVideoModal && (
        <VideoGuideModal
          videoGuide={activeVideoModal.guide}
          initialChapterSec={activeVideoModal.initialSec}
          onClose={() => setActiveVideoModal(null)}
          onOpenLinkedLesson={(lessonId: string) => {
            setActiveVideoModal(null);
            const found = LESSONS_CATALOG.find((l) => l.id === lessonId);
            if (found) setActiveTourLesson(found);
          }}
          onShowToast={showToast}
        />
      )}

      <CoverAoDOverlay
        open={coverDock && coverAodOpen}
        cameraCorner={coverCameraCorner}
        nextTaskTitle={nextCoverTask?.title}
        nextTaskDue={nextCoverTask?.dueDateLabel}
        unreadCount={badgeCount}
        onWake={() => setCoverAodOpen(false)}
        onOpenTasks={() => {
          setCoverAodOpen(false);
          setActiveTab('TASKS');
        }}
      />
      {toastMsg && !editorState && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 z-50 rounded-xl border border-[#0BFF11] bg-[#0E1417] px-4 py-2 text-xs font-bold text-white shadow-2xl whitespace-nowrap max-w-[90vw] truncate ${
            coverDock && coverCameraCorner === 'bottom-right'
              ? 'bottom-[142px]'
              : viewport.isPhone
                ? 'bottom-[calc(90px+env(safe-area-inset-bottom))]'
                : 'bottom-5'
          }`}
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}

export default App;
