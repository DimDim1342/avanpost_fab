import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bell, BookOpen, CheckSquare, Home, Layers, Plus, ShieldAlert } from 'lucide-react';
import { AiChatScreen } from './components/AiChatScreen';
import { AuthGateScreen } from './components/AuthGateScreen';
import { CollageEditor } from './components/CollageEditor';
import { CollageWizardModal } from './components/CollageWizardModal';
import { CreateHubScreen } from './components/CreateHubScreen';
import { GuideEngine } from './components/GuideEngine';
import { HomeScreen } from './components/HomeScreen';
import { MaterialsScreen } from './components/MaterialsScreen';
import { AccessAndBridgeModal, NotificationsModal, ProfileModal } from './components/Modals';
import { DecodedQrPayload, QrCodeDisplayModal } from './components/QrModal';
import { StoryGuideModal } from './components/StoryGuideModal';
import { TasksHubScreen } from './components/TasksHubScreen';
import { VideoGuideModal } from './components/VideoGuideModal';
import {
  BUILTIN_TEMPLATES,
  DEFAULT_GUIDES,
  DEFAULT_SONGS,
  DEFAULT_TRAINING_CONTEXT,
  verifyAccessPhrase,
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
  syncTrackedTasksForPush,
  useOnlineStatus,
  useSWUpdate,
} from './hooks/usePWA';
import { useViewportMode } from './hooks/useViewportMode';
import { createInitialEditorState } from './lib/canvasEditor';
import {
  buildSystemAndDeadlineAlerts,
  fetchAllCloudData,
  fetchOfficialTemplateById,
  generateUpcomingCalendarTasks,
  getEffectiveGasUrl,
  isMemberInDeletedIds,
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
  LastProfileHint,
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
  StudioBridgeAction,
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

  const realOnline = useOnlineStatus();
  const [simulatedOffline, setSimulatedOffline] = useState(false);
  const isOnline = realOnline && !simulatedOffline;

  const [sessionStatus, setSessionStatus] = useState<SessionStatus>('LOADING');
  const [bootstrapped, setBootstrapped] = useState(false);
  const [profile, setProfile] = useState<UserProfile>(createDefaultProfile);
  const [lastHint, setLastHint] = useState<LastProfileHint | null>(null);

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
  const cloudOfficialTemplatesRef = useRef<CollageTemplate[]>([]);
  const [savedProjects, setSavedProjects] = useState<SavedProject[]>([]);
  const [tasks, setTasks] = useState<SquadTask[]>([]);
  const [roster, setRoster] = useState<RosterMember[]>([]);
  const [, setDeletedRosterIds] = useState<string[]>([]);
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
  const [showNotifModal, setShowNotifModal] = useState(false);
  const [showAccessModal, setShowAccessModal] = useState(false);
  const deletedRosterIdsRef = useRef<string[]>([]);
  const lastRosterMutationAtRef = useRef<number>(0);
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
    setSyncQueue(queue);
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

  // Initial bootstrap
  useEffect(() => {
    let active = true;
    (async () => {
      const boot = await bootstrapProfile();
      await migrateLegacyUserDataOnce(
        boot.profile,
        Boolean(boot.hadExistingWebProfile && boot.profile.unlocked)
      );

      const [
        storedTpls,
        storedOfficialCloudTpls,
        storedTasks,
        storedRoster,
        storedDeletedRosterIds,
        storedSongs,
        storedGuides,
        storedVideoGuides,
        storedIdeas,
        storedPolls,
        storedDates,
        storedAlerts,
      ] = await Promise.all([
        kvGet<CollageTemplate[]>('custom_templates', []),
        kvGet<CollageTemplate[]>('cloud_official_templates', []),
        kvGet<SquadTask[]>('squad_tasks', []),
        kvGet<RosterMember[]>('squad_roster', []),
        kvGet<string[]>('deleted_roster_ids', []),
        kvGet<SquadSong[]>('squad_songs', DEFAULT_SONGS),
        kvGet<PressGuide[]>('squad_guides', DEFAULT_GUIDES),
        kvGet<VideoGuideItem[]>('video_guides', DEFAULT_VIDEO_GUIDES),
        kvGet<IdeaItem[]>('squad_ideas', []),
        kvGet<SquadPoll[]>('squad_polls', []),
        kvGet<SquadCalendarEvent[]>('custom_dates', []),
        kvGet<SquadAnnouncement[]>('announcements', []),
      ]);

      if (!active) return;

      const cleanDeletedIds = Array.isArray(storedDeletedRosterIds) ? storedDeletedRosterIds : [];
      const deletedSet = new Set(cleanDeletedIds);
      deletedRosterIdsRef.current = cleanDeletedIds;
      setDeletedRosterIds(cleanDeletedIds);

      setProfile(boot.profile);
      setLastHint(boot.lastHint);
      setSessionStatus(
        boot.profile.unlocked
          ? navigator.onLine
            ? 'AUTHENTICATED'
            : 'OFFLINE_ALLOWED'
          : 'SIGNED_OUT'
      );

      setCustomTemplates(storedTpls);
      const safeOfficialTpls = Array.isArray(storedOfficialCloudTpls) ? storedOfficialCloudTpls : [];
      cloudOfficialTemplatesRef.current = safeOfficialTpls;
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
      setRoster(storedRoster.filter((m) => !isMemberInDeletedIds(m, deletedSet)));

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

  const forceLogoutDeletedAccount = useCallback(async () => {
    const current = profile;
    const reset = {
      ...createDefaultProfile(),
      gasUrl: current.gasUrl,
      repoSlug: current.repoSlug,
    };
    await persistProfile(reset);
    await kvSet('squad_roster', []);
    setProfile(reset);
    setSessionStatus('EXPIRED');
    setRoster([]);
    setEditorState(null);
    setSavedProjects([]);
    setAiMessages([]);
    setNotes([]);
    setShowProfileModal(false);
    setShowAccessModal(false);
    setShowNotifModal(false);
    showToast('Ваш аккаунт был удалён администратором');
  }, [profile, showToast]);

  const syncWithCloud = useCallback(
    async (targetProfile: UserProfile, silent = false) => {
      if (!targetProfile.unlocked) return;
      if (!isOnline) {
        setSessionStatus('OFFLINE_ALLOWED');
        if (!silent) showToast('Нет сети — работаем с данными на телефоне');
        return;
      }
      setSyncingCloud(true);
      try {
        const res = await fetchAllCloudData(targetProfile);
        let updatedProf = targetProfile;
        if (res.discoveredGasUrl && !targetProfile.gasUrl) {
          updatedProf = await persistProfile({
            ...targetProfile,
            gasUrl: res.discoveredGasUrl,
          });
          setProfile(updatedProf);
        }

        const cloudDeletedSet = new Set(res.deletedUsers || []);
        if (isMemberInDeletedIds(updatedProf, cloudDeletedSet)) {
          await forceLogoutDeletedAccount();
          return;
        }

        const mergedDeletedIds = Array.from(
          new Set([...deletedRosterIdsRef.current, ...(res.deletedUsers || [])])
        ).slice(-500);
        if (mergedDeletedIds.length !== deletedRosterIdsRef.current.length) {
          deletedRosterIdsRef.current = mergedDeletedIds;
          setDeletedRosterIds(mergedDeletedIds);
          await kvSet('deleted_roster_ids', mergedDeletedIds);
        }

        if (res.users) {
          const allDeletedSet = new Set(mergedDeletedIds);
          const filteredCloudUsers = res.users.filter((u) => !isMemberInDeletedIds(u, allDeletedSet));
          const recentlyMutatedRoster = Date.now() - lastRosterMutationAtRef.current < 15000;
          if (!recentlyMutatedRoster) {
            setRoster(filteredCloudUsers);
            await kvSet('squad_roster', filteredCloudUsers);
          }

          const meInCloud = filteredCloudUsers.find(
            (u) =>
              u.profileId === updatedProf.profileId ||
              u.deviceId === updatedProf.deviceId ||
              (Array.isArray(u.linkedDeviceIds) && u.linkedDeviceIds.includes(updatedProf.deviceId))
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
        if (res.videoGuides && res.videoGuides.length) {
          const mergedMap = new Map<string, VideoGuideItem>();
          for (const vg of res.videoGuides) {
            if (vg?.id) mergedMap.set(vg.id, vg);
          }
          for (const defVg of DEFAULT_VIDEO_GUIDES) {
            if (!mergedMap.has(defVg.id)) mergedMap.set(defVg.id, defVg);
          }
          const nextVg = Array.from(mergedMap.values());
          setVideoGuides(nextVg);
          await kvSet('video_guides', nextVg);
        }
        if (res.ideas) {
          setIdeas(res.ideas);
          await kvSet('squad_ideas', res.ideas);
        }
        if (res.polls) {
          setPolls(res.polls);
          await kvSet('squad_polls', res.polls);
        }
        if (res.templateIds && res.templateIds.length > 0) {
          const currentMap = new Map(cloudOfficialTemplatesRef.current.map((t) => [t.id, t]));
          const missingIds = res.templateIds.filter((id) => !currentMap.has(id));
          if (missingIds.length > 0) {
            const fetched = await Promise.all(
              missingIds.slice(0, 20).map((id) => fetchOfficialTemplateById(updatedProf, id))
            );
            let added = false;
            for (const tpl of fetched) {
              if (tpl?.id) {
                currentMap.set(tpl.id, tpl);
                added = true;
              }
            }
            if (added) {
              const mergedOfficial = Array.from(currentMap.values());
              cloudOfficialTemplatesRef.current = mergedOfficial;
              setCloudOfficialTemplates(mergedOfficial);
              await kvSet('cloud_official_templates', mergedOfficial);
            }
          }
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
          syncTrackedTasksForPush(merged);
          if (autoCal.length && updatedProf.gasUrl) {
            for (const calTask of autoCal) {
              postGasAction(updatedProf.gasUrl, { action: 'task_update', task: calTask });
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

        if (updatedProf.gasUrl && updatedProf.nickname) {
          const presenceRes = await pushUserPresence(updatedProf);
          if (presenceRes.deleted) {
            await forceLogoutDeletedAccount();
            return;
          }
        }

        setSessionStatus('AUTHENTICATED');
        if (!silent) {
          showToast(res.ok ? 'Данные Штаба обновлены' : 'Работаем из офлайн-кэша');
        }
      } finally {
        setSyncingCloud(false);
      }
    },
    [announcements, customDates, forceLogoutDeletedAccount, isOnline, showToast]
  );

  // Sync when unlocked + online
  useEffect(() => {
    if (bootstrapped && profile.unlocked && isOnline) {
      syncWithCloud(profile, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bootstrapped, profile.unlocked]);

  // Sync exact-deadline tasks to Web Push scheduler whenever tasks change while online
  useEffect(() => {
    if (bootstrapped && profile.unlocked && isOnline && tasks.length > 0) {
      syncTrackedTasksForPush(tasks);
    }
  }, [bootstrapped, profile.unlocked, isOnline, tasks]);

  const sendCloudMutation = useCallback(
    async (kind: string, label: string, body: Record<string, unknown>) => {
      const targetGasUrl = getEffectiveGasUrl(profile);
      if (!targetGasUrl || !isOnline) {
        if (targetGasUrl) {
          const entry = await enqueueSyncItem({ kind, label, payload: body }, profile.profileId);
          setSyncQueue((prev) => [...prev, entry]);
        }
        return { ok: false, queued: Boolean(targetGasUrl) };
      }
      const res = await postGasAction(targetGasUrl, {
        ...body,
        actorId: profile.profileId,
        session: profile.session || '',
      });
      if (!res.ok) {
        const entry = await enqueueSyncItem({ kind, label, payload: body }, profile.profileId);
        setSyncQueue((prev) => [...prev, entry]);
      }
      return res;
    },
    [isOnline, profile]
  );

  const flushSyncQueue = useCallback(async () => {
    const targetGasUrl = getEffectiveGasUrl(profile);
    if (!targetGasUrl || !isOnline || syncQueue.length === 0) return;
    for (const item of syncQueue) {
      const res = await postGasAction(targetGasUrl, item.payload as Record<string, unknown>);
      if (res.ok) {
        await removeSyncItem(item.id);
        setSyncQueue((prev) => prev.filter((x) => x.id !== item.id));
      }
    }
    showToast('Очередь синхронизации отправлена');
  }, [isOnline, profile, showToast, syncQueue]);

  useEffect(() => {
    const targetGasUrl = getEffectiveGasUrl(profile);
    if (isOnline && syncQueue.length > 0 && targetGasUrl) {
      flushSyncQueue();
    }
  }, [isOnline, syncQueue.length, profile, flushSyncQueue]);

  const handleSaveProfile = useCallback(
    async (next: UserProfile) => {
      const prevProfileId = profile.profileId;
      const saved = await persistProfile(next);
      setProfile(saved);
      if (saved.unlocked) {
        setSessionStatus(isOnline ? 'AUTHENTICATED' : 'OFFLINE_ALLOWED');
        setLastHint({
          profileId: saved.profileId,
          nickname: saved.nickname,
          avatarEmoji: saved.avatarEmoji || '⚡',
          avatarPhotoDataUrl: saved.avatarPhotoDataUrl,
          role: saved.role,
          gasUrl: saved.gasUrl,
          repoSlug: saved.repoSlug,
        });
        if (saved.profileId !== prevProfileId || savedProjects.length === 0) {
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

      if (saved.unlocked && isOnline) {
        if (saved.gasUrl) {
          const presenceRes = await pushUserPresence(saved);
          if (presenceRes.deleted) {
            await forceLogoutDeletedAccount();
            return;
          }
          syncWithCloud(saved, true);
        } else {
          syncWithCloud(saved, true);
        }
      }
    },
    [
      forceLogoutDeletedAccount,
      isOnline,
      loadScopedUserState,
      profile.profileId,
      savedProjects.length,
      syncWithCloud,
    ]
  );

  const handleResetSession = useCallback(async () => {
    const locked = await persistProfile({ ...profile, unlocked: false });
    setProfile(locked);
    setSessionStatus('SIGNED_OUT');
    setEditorState(null);
    setSavedProjects([]);
    setAiMessages([]);
    setNotes([]);
    setShowProfileModal(false);
    setShowAccessModal(false);
    setShowNotifModal(false);
  }, [profile]);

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

      setTasks((prev) => {
        const next = prev.map((t) => (t.id === task.id ? updatedTask : t));
        kvSet('squad_tasks', next);
        return next;
      });

      if (profile.gasUrl && isOnline) {
        const res = await postGasAction(profile.gasUrl, {
          action: 'task_claim',
          taskId: task.id,
          assigneeProfileId: profile.profileId,
          assigneeNickname: profile.nickname,
          task: updatedTask,
        });
        if (res.conflict) {
          showToast('Эту задачу уже забрал другой боец');
          await syncWithCloud(profile, true);
          return;
        }
        if (!res.ok) {
          const entry = await enqueueSyncItem(
            { kind: 'task_update', label: `Взять: ${task.title}`, payload: { action: 'task_update', task: updatedTask } },
            profile.profileId
          );
          setSyncQueue((prev) => [...prev, entry]);
        }
      } else if (profile.gasUrl) {
        const entry = await enqueueSyncItem(
          { kind: 'task_update', label: `Взять: ${task.title}`, payload: { action: 'task_update', task: updatedTask } },
          profile.profileId
        );
        setSyncQueue((prev) => [...prev, entry]);
      }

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

      setTasks((prev) => {
        const next = prev.map((t) => (t.id === task.id ? nextTask : t));
        kvSet('squad_tasks', next);
        return next;
      });

      if (profile.gasUrl && isOnline) {
        const res = await postGasAction(profile.gasUrl, {
          action: 'task_review_update',
          task: nextTask,
        });
        if (!res.ok) {
          await sendCloudMutation('task_update', `Проверка: ${task.title}`, {
            action: 'task_update',
            task: nextTask,
          });
        }
      } else {
        await sendCloudMutation('task_update', `Проверка: ${task.title}`, {
          action: 'task_update',
          task: nextTask,
        });
      }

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
    [isOnline, maybePromptPushAfterAction, profile.gasUrl, profile.nickname, profile.profileId, roster, sendCloudMutation, showToast]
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

  // Studio Workbench event bridge (zero imports from src/studio!)
  useEffect(() => {
    const onStudioAction = async (event: Event) => {
      const detail = (event as CustomEvent<StudioBridgeAction>).detail;
      if (!detail) return;
      if (detail.type === 'SET_OFFLINE_SIM') {
        const nextOffline = Boolean(detail.offline);
        setSimulatedOffline(nextOffline);
        setSessionStatus((prev) =>
          prev === 'SIGNED_OUT' || prev === 'EXPIRED'
            ? prev
            : nextOffline
            ? 'OFFLINE_ALLOWED'
            : 'AUTHENTICATED'
        );
        return;
      }
      if (detail.type === 'TRIGGER_EXPIRED') {
        setSessionStatus('EXPIRED');
        setProfile((prev) => ({ ...prev, unlocked: false }));
        return;
      }
      if (detail.type === 'SWITCH_ROLE' && detail.role) {
        if (detail.role === 'GUEST') {
          setProfile(createDefaultProfile());
          setLastHint(null);
          setSessionStatus('SIGNED_OUT');
          return;
        }
        if (detail.role === 'FAMILIAR_PIN') {
          const demoHint: LastProfileHint = lastHint || {
            profileId: profile.profileId || 'demo-fighter-01',
            nickname: profile.nickname || 'Комета',
            avatarEmoji: profile.avatarEmoji || '⚡',
            role: 'MEMBER',
          };
          setLastHint(demoHint);
          setSessionStatus('SIGNED_OUT');
          setProfile((prev) => ({ ...prev, unlocked: false }));
          return;
        }
        const roleNickMap = {
          MEMBER: 'Комета (Тест)',
          TRUSTED: 'Комиссар (Тест)',
          ADMIN: 'Командир Штаба',
        } as const;
        const simProfile: UserProfile = {
          ...profile,
          profileId: `studio_${detail.role.toLowerCase()}`,
          nickname: profile.nickname && !profile.nickname.includes('(Тест)')
            ? profile.nickname
            : roleNickMap[detail.role],
          role: detail.role,
          unlocked: true,
          isBlocked: false,
          updatedAt: Date.now(),
        };
        await handleSaveProfile(simProfile);
        setEditorState(null);
        return;
      }
      if (detail.type === 'NAVIGATE' && detail.tab) {
        setShowProfileModal(false);
        setShowNotifModal(false);
        setShowAccessModal(false);
        setWizardRequest(null);
        setActiveTourLesson(null);
        setActiveStoryLesson(null);
        setActiveVideoModal(null);
        setEditorState(null);
        setActiveTab(detail.tab);
        if (detail.createSubView) setCreateSubView(detail.createSubView);
        if (detail.tasksSubTab) setTasksSubTab(detail.tasksSubTab);
        if (detail.materialsSubTab) setMaterialsSubTab(detail.materialsSubTab);
        return;
      }
      if (detail.type === 'OPEN_WIZARD') {
        setShowProfileModal(false);
        setShowNotifModal(false);
        setShowAccessModal(false);
        setActiveVideoModal(null);
        setEditorState(null);
        setWizardRequest({ mode: 'POST_COLLAGE', template: null });
        return;
      }
      if (detail.type === 'OPEN_EDITOR') {
        setShowProfileModal(false);
        setShowNotifModal(false);
        setShowAccessModal(false);
        setActiveVideoModal(null);
        setWizardRequest(null);
        const tpl = officialTemplates[0] || BUILTIN_TEMPLATES[0];
        setEditorState(createInitialEditorState(tpl, null, false, linkedTask?.id || null));
        return;
      }
      if (detail.type === 'OPEN_GUIDE' && detail.lessonId) {
        setShowProfileModal(false);
        setShowNotifModal(false);
        setShowAccessModal(false);
        setActiveVideoModal(null);
        const l = LESSONS_CATALOG.find((item) => item.id === detail.lessonId) || LESSONS_CATALOG[0];
        setActiveTourLesson(l);
        return;
      }
      if (detail.type === 'OPEN_STORY' && detail.lessonId) {
        setShowProfileModal(false);
        setShowNotifModal(false);
        setShowAccessModal(false);
        setActiveVideoModal(null);
        const l = LESSONS_CATALOG.find((item) => item.id === detail.lessonId) || LESSONS_CATALOG[0];
        setActiveStoryLesson(l);
        return;
      }
      if (detail.type === 'OPEN_VIDEO_GUIDE') {
        setShowProfileModal(false);
        setShowNotifModal(false);
        setShowAccessModal(false);
        setWizardRequest(null);
        setActiveTourLesson(null);
        setActiveStoryLesson(null);
        setEditorState(null);
        const found =
          (detail.videoGuideId && videoGuides.find((v) => v.id === detail.videoGuideId)) ||
          videoGuides[0] ||
          DEFAULT_VIDEO_GUIDES[0];
        setActiveVideoModal({ guide: found, initialSec: 0 });
        return;
      }
      if (detail.type === 'OPEN_PROFILE') {
        setShowNotifModal(false);
        setShowAccessModal(false);
        setShowProfileModal(true);
        return;
      }
      if (detail.type === 'OPEN_NOTIFICATIONS') {
        setShowProfileModal(false);
        setShowAccessModal(false);
        setShowNotifModal(true);
        return;
      }
      if (detail.type === 'OPEN_ACCESS') {
        setShowProfileModal(false);
        setShowNotifModal(false);
        setShowAccessModal(true);
      }
    };

    window.addEventListener('avanpost:studio-action', onStudioAction);
    return () => window.removeEventListener('avanpost:studio-action', onStudioAction);
  }, [handleSaveProfile, lastHint, linkedTask?.id, officialTemplates, profile, videoGuides]);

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

  const badgeCount = unreadCount + syncQueue.length;

  return (
    <div ref={appContainerRef} className="@container min-h-dvh bg-[#070B0D] text-white">
      {!bootstrapped || sessionStatus === 'LOADING' ? (
        <div className="min-h-dvh bg-[#070B0D] flex items-center justify-center text-xs text-[#A7B5BC]">
          Загрузка Аванпоста...
        </div>
      ) : !profile.unlocked || sessionStatus === 'SIGNED_OUT' || sessionStatus === 'EXPIRED' ? (
        <AuthGateScreen
          profile={profile}
          lastHint={lastHint}
          roster={roster}
          sessionExpired={sessionStatus === 'EXPIRED'}
          onUnlock={handleSaveProfile}
          onDismissHint={() => setLastHint(null)}
        />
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
        <>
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
            <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 rounded-xl border border-[#0BFF11] bg-[#0E1417] px-4 py-2 text-xs font-bold text-white shadow-2xl">
              {toastMsg}
            </div>
          )}
        </>
      ) : (
        <div className={`min-h-dvh flex ${viewport.isPhone ? 'flex-col' : 'flex-row'}`}>
          {/* TABLET PORTRAIT: Compact Navigation Rail (w-20, 640–959px) */}
          {viewport.isTabletPortrait && (
            <aside className="w-20 shrink-0 sticky top-0 h-dvh border-r border-[#232F36] bg-[#0E1417] flex flex-col items-center justify-between py-3 px-1.5 z-30">
              <button
                type="button"
                onClick={() => setActiveTab('HOME')}
                className="flex flex-col items-center gap-1"
                title="АВАНПОСТ"
              >
                <img
                  src="/assets/img_avanpost_logo.png"
                  alt="Аванпост"
                  className="w-10 h-10 rounded-xl object-contain bg-[#070B0D] p-1 border border-[#232F36]"
                />
                <span className="text-[9px] font-extrabold tracking-wider text-[#0BFF11]">
                  АВАНПОСТ
                </span>
              </button>

              <nav className="w-full space-y-1.5">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-guide={item.guide}
                      onClick={() => setActiveTab(item.id)}
                      className={`w-full py-2.5 px-1 rounded-xl flex flex-col items-center justify-center gap-1 transition ${
                        active
                          ? 'bg-[#0BFF11]/12 text-[#0BFF11] border border-[#0BFF11]/40'
                          : 'text-[#A7B5BC] hover:text-white border border-transparent'
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                      <span className="text-[10px] font-bold leading-none truncate max-w-full">
                        {item.label}
                      </span>
                    </button>
                  );
                })}
              </nav>

              <div className="flex flex-col items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowNotifModal(true)}
                  className="relative w-11 h-11 flex items-center justify-center rounded-xl border border-[#232F36] bg-[#151D22] text-white"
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
                  className="w-11 h-11 rounded-xl border border-[#232F36] bg-[#151D22] overflow-hidden flex items-center justify-center text-base"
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
            </aside>
          )}

          {/* TABLET LANDSCAPE / DESKTOP: Expanded Navigation Sidebar (w-[228px], >=960px) */}
          {viewport.isWide && (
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

          {/* Right Column: Top Header (Phone only) + Banners + Main Content */}
          <div className="flex-1 min-w-0 flex flex-col min-h-dvh">
            {viewport.isPhone && (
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
            <OfflineBanner queueCount={syncQueue.length} simulatedOffline={simulatedOffline} />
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
                viewport.isPhone ? 'pb-[calc(5.5rem+env(safe-area-inset-bottom))]' : 'pb-6'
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
            onPublishOfficialTemplate={async (tpl) => {
              const next = [
                tpl,
                ...cloudOfficialTemplates.filter((item) => item.id !== tpl.id),
              ];
              cloudOfficialTemplatesRef.current = next;
              setCloudOfficialTemplates(next);
              await kvSet('cloud_official_templates', next);

              const targetGasUrl = getEffectiveGasUrl(profile);
              if (targetGasUrl && isOnline) {
                const res = await postGasAction(targetGasUrl, {
                  action: 'template_publish',
                  template: tpl,
                  actorId: profile.profileId,
                  session: profile.session || '',
                });
                if (!res.ok) {
                  await enqueueSyncItem(
                    {
                      kind: 'template_publish',
                      label: `Офиц. шаблон: ${tpl.name}`,
                      payload: { action: 'template_publish', template: tpl },
                    },
                    profile.profileId
                  );
                  showToast(
                    res.error
                      ? `Шаблон сохранён локально (${res.error})`
                      : 'Шаблон сохранён и поставлен в очередь синхронизации'
                  );
                } else {
                  showToast('Официальный шаблон опубликован в облако отряда!');
                }
              } else if (targetGasUrl) {
                await enqueueSyncItem(
                  {
                    kind: 'template_publish',
                    label: `Офиц. шаблон: ${tpl.name}`,
                    payload: { action: 'template_publish', template: tpl },
                  },
                  profile.profileId
                );
                showToast('Офлайн: шаблон отправится в облако при появлении сети');
              }

              dispatchPushTaskEvent({
                taskId: `tpl_${tpl.id}`,
                eventType: 'OFFICIAL_TEMPLATE',
                recipientProfileIds: roster.map((r) => r.profileId),
                title: 'Новый официальный шаблон',
                body: tpl.name,
                version: tpl.id,
              });
            }}
            onShowToast={showToast}
            renderAiScreen={() => (
              <AiChatScreen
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
            onUpdateRosterMember={(memberProfileId, patch) => {
              lastRosterMutationAtRef.current = Date.now();
              const deletedSet = new Set(deletedRosterIdsRef.current);
              const next = roster
                .filter((m) => !isMemberInDeletedIds(m, deletedSet))
                .map((m) => (m.profileId === memberProfileId ? { ...m, ...patch } : m));
              setRoster(next);
              kvSet('squad_roster', next);
              sendCloudMutation('users_replace', 'Обновление ролей Штаба', {
                action: 'users_replace',
                users: next,
                deletedIds: deletedRosterIdsRef.current,
              });
            }}
            onDeleteRosterMember={async (memberProfileId) => {
              lastRosterMutationAtRef.current = Date.now();
              const target = roster.find((m) => m.profileId === memberProfileId);
              const idsToDelete = Array.from(
                new Set(
                  [
                    memberProfileId,
                    target?.profileId || '',
                    target?.deviceId || '',
                    ...(target?.linkedDeviceIds || []),
                  ].filter(Boolean)
                )
              );
              const mergedDeleted = Array.from(
                new Set([...deletedRosterIdsRef.current, ...idsToDelete])
              ).slice(-500);
              deletedRosterIdsRef.current = mergedDeleted;
              setDeletedRosterIds(mergedDeleted);
              await kvSet('deleted_roster_ids', mergedDeleted);

              const deletedSet = new Set(mergedDeleted);
              const next = roster.filter((m) => !isMemberInDeletedIds(m, deletedSet));
              setRoster(next);
              await kvSet('squad_roster', next);

              await sendCloudMutation('user_delete', `Удаление бойца: ${target?.nickname || memberProfileId}`, {
                action: 'user_delete',
                profileId: target?.profileId || memberProfileId,
                deviceId: target?.deviceId || '',
                linkedDeviceIds: target?.linkedDeviceIds || [],
                nickname: target?.nickname || '',
              });
              await sendCloudMutation('users_replace', 'Обновление списка Штаба после удаления', {
                action: 'users_replace',
                users: next,
                deletedIds: mergedDeleted,
              });
              showToast('Боец удалён из Штаба');
            }}
            onOpenMemberTransferQr={(member) => {
              const isSelfMember =
                member.profileId === profile.profileId ||
                member.nickname.trim().toLowerCase() === profile.nickname.trim().toLowerCase();
              setQrDisplayPayload({
                title: `Передача аккаунта: ${member.nickname}`,
                subtitle: `Роль: ${member.role === 'ADMIN' ? 'Админ' : member.role === 'TRUSTED' ? 'Доверенный' : 'Боец'} · Сканируйте на новом устройстве`,
                payload: {
                  type: 'AVANPOST_PROFILE_V1',
                  profileId: member.profileId,
                  nickname: member.nickname,
                  role: member.role,
                  avatarEmoji: member.avatarEmoji || '⚡',
                  vkUrl: member.vkUrl,
                  phoneEncrypted: member.phoneEncrypted,
                  pinHash: isSelfMember ? profile.pinHash : '',
                  adminIssued: !isSelfMember,
                  issuedBy: profile.nickname,
                  gasUrl: profile.gasUrl,
                  repoSlug: profile.repoSlug,
                },
              });
            }}
            onCreatePresetMemberQr={(newMember) => {
              lastRosterMutationAtRef.current = Date.now();
              const deletedSet = new Set(deletedRosterIdsRef.current);
              const next = [newMember, ...roster.filter((m) => !isMemberInDeletedIds(m, deletedSet))];
              setRoster(next);
              kvSet('squad_roster', next);
              sendCloudMutation('users_replace', `Выдан аккаунт: ${newMember.nickname}`, {
                action: 'users_replace',
                users: next,
                deletedIds: deletedRosterIdsRef.current,
              });
              setQrDisplayPayload({
                title: `Аккаунт для ${newMember.nickname}`,
                subtitle: `Роль: ${newMember.role === 'ADMIN' ? 'Админ' : newMember.role === 'TRUSTED' ? 'Доверенный' : 'Боец'}`,
                payload: {
                  type: 'AVANPOST_PROFILE_V1',
                  profileId: newMember.profileId,
                  nickname: newMember.nickname,
                  role: newMember.role,
                  avatarEmoji: newMember.avatarEmoji,
                  adminIssued: true,
                  issuedBy: profile.nickname,
                  gasUrl: profile.gasUrl,
                  repoSlug: profile.repoSlug,
                },
              });
            }}
            onOpenInviteQr={() =>
              setQrDisplayPayload({
                title: 'Приглашение в Штаб',
                subtitle: 'Покажите этот QR-код новому бойцу при регистрации',
                payload: {
                  type: 'AVANPOST_INVITE_V1',
                  repoSlug: profile.repoSlug,
                  gasUrl: profile.gasUrl,
                  role: 'MEMBER',
                  issuedBy: profile.nickname,
                },
              })
            }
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
            {viewport.isPhone && (
              <nav className="fixed bottom-0 inset-x-0 z-30 border-t border-[#232F36] bg-[#0E1417]/95 backdrop-blur pb-[env(safe-area-inset-bottom)]">
                <div className="grid grid-cols-4 h-16">
                  {navItems.map((item) => {
                    const Icon = item.icon;
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        data-guide={item.guide}
                        onClick={() => setActiveTab(item.id)}
                        className={`flex flex-col items-center justify-center gap-1 transition ${
                          active ? 'text-[#0BFF11]' : 'text-[#A7B5BC] hover:text-white'
                        }`}
                      >
                        <Icon className="w-5 h-5" />
                        <span className="text-[11px] font-bold leading-none">{item.label}</span>
                      </button>
                    );
                  })}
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

      {/* Profile Modal */}
      {showProfileModal && (
        <ProfileModal
          profile={profile}
          settings={settings}
          roster={roster}
          syncingCloud={syncingCloud}
          onSaveProfile={handleSaveProfile}
          onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
          onOpenTransferQr={() =>
            setQrDisplayPayload({
              title: 'Перенос профиля по QR',
              subtitle: `Профиль: ${profile.nickname}`,
              payload: {
                type: 'AVANPOST_PROFILE_V1',
                profileId: profile.profileId,
                nickname: profile.nickname,
                role: profile.role,
                avatarEmoji: profile.avatarEmoji,
                vkUrl: profile.vkUrl,
                phoneEncrypted: profile.phoneEncrypted,
                pinHash: profile.pinHash,
                gasUrl: profile.gasUrl,
                repoSlug: profile.repoSlug,
              },
            })
          }
          onOpenNotifications={() => setShowNotifModal(true)}
          onOpenHelpCenter={() => {
            setActiveTab('MATERIALS');
            setMaterialsSubTab('GUIDES');
          }}
          onOpenAccessModal={() => setShowAccessModal(true)}
          onResetSession={handleResetSession}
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
              const deletedSet = new Set(deletedRosterIdsRef.current);
              const cleanRoster = roster.filter((m) => !isMemberInDeletedIds(m, deletedSet));
              await Promise.all([
                sendCloudMutation('users_replace', 'Выгрузка состава Штаба', {
                  action: 'users_replace',
                  users: cleanRoster,
                  deletedIds: deletedRosterIdsRef.current,
                }),
                sendCloudMutation('songs_replace', 'Выгрузка базы песен', {
                  action: 'songs_replace',
                  songs,
                }),
                sendCloudMutation('guides_replace', 'Выгрузка гайдов', {
                  action: 'guides_replace',
                  guides,
                }),
              ]);
              showToast('Состав, песни и гайды отправлены в облако');
            } finally {
              setSyncingCloud(false);
            }
          }}
          onActivateAdminRole={async (phrase: string) => {
            if (verifyAccessPhrase(phrase) !== 'UNLOCK_ADMIN') {
              return false;
            }
            lastRosterMutationAtRef.current = Date.now();
            const promoted: UserProfile = {
              ...profile,
              role: 'ADMIN',
              isBlocked: false,
              updatedAt: Date.now(),
            };
            const saved = await persistProfile(promoted);
            setProfile(saved);
            const nextRoster = roster.map((m) =>
              m.profileId === saved.profileId || m.deviceId === saved.deviceId
                ? { ...m, role: 'ADMIN' as const, isBlocked: false, lastSeenMillis: Date.now() }
                : m
            );
            setRoster(nextRoster);
            await kvSet('squad_roster', nextRoster);
            if (saved.gasUrl && isOnline) {
              await pushUserPresence(saved);
              await sendCloudMutation('users_replace', 'Активация прав Админа', {
                action: 'users_replace',
                users: nextRoster,
                deletedIds: deletedRosterIdsRef.current,
              });
            }
            showToast('Права Админа активированы!');
            return true;
          }}
          onSaveProfile={handleSaveProfile}
          onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
          onResetSession={handleResetSession}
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

      <StoryGuideModal
        lesson={activeStoryLesson}
        onClose={() => setActiveStoryLesson(null)}
        onComplete={markLessonComplete}
        onTryLive={(lesson) => setActiveTourLesson(lesson)}
        onShowToast={showToast}
      />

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

      {toastMsg && !editorState && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 z-50 rounded-xl border border-[#0BFF11] bg-[#0E1417] px-4 py-2 text-xs font-bold text-white shadow-2xl whitespace-nowrap max-w-[90vw] truncate ${
            viewport.isPhone ? 'bottom-20' : 'bottom-5'
          }`}
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}

export default App;
