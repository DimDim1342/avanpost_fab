import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Bell, BookOpen, CheckSquare, Layers, ShieldAlert, Sparkles } from 'lucide-react';
import { AuthGateScreen } from './components/AuthGateScreen';
import { AiChatScreen } from './components/AiChatScreen';
import { CollageEditor } from './components/CollageEditor';
import { MaterialsScreen } from './components/MaterialsScreen';
import { AccessAndBridgeModal, NotificationsModal, ProfileModal } from './components/Modals';
import { DecodedQrPayload, QrCodeDisplayModal } from './components/QrModal';
import { TasksHubScreen } from './components/TasksHubScreen';
import { TemplatesScreen } from './components/TemplatesScreen';
import {
  BUILTIN_TEMPLATES,
  DEFAULT_GUIDES,
  DEFAULT_SONGS,
  DEFAULT_TRAINING_CONTEXT,
} from './data/avanpostData';
import { OfflineBanner, useOnlineStatus } from './hooks/usePWA';
import { createInitialEditorState } from './lib/canvasEditor';
import {
  buildSystemAndDeadlineAlerts,
  fetchAllCloudData,
  generateUpcomingCalendarTasks,
  postGasAction,
  ROSTER_URL,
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
  persistProfile,
  removeSyncItem,
  saveProject,
} from './lib/storage';
import {
  AiChatMessage,
  AppSettings,
  BottomTabId,
  CollageTemplate,
  EditorState,
  IdeaItem,
  MaterialsSubTabId,
  PersonalNote,
  PressGuide,
  RosterMember,
  SavedProject,
  SquadAnnouncement,
  SquadCalendarEvent,
  SquadPoll,
  SquadSong,
  SquadTask,
  SyncQueueItem,
  TasksSubTabId,
  TemplateFilterId,
  UserProfile,
} from './types';

const DEFAULT_SETTINGS: AppSettings = {
  isLiteMode: false,
  defaultExportFormat: 'JPEG_PHOTO',
  aiProvider: 'auto',
  geminiModel: 'gemini-4-hydrogen',
  topicGuardEnabled: true,
  customTrainingContext: DEFAULT_TRAINING_CONTEXT,
  notificationsEnabled: true,
  appBuildCode: 100,
  appVersionName: '2.0',
};

export function App() {
  const isOnline = useOnlineStatus();
  const [bootstrapped, setBootstrapped] = useState(false);
  const [profile, setProfile] = useState<UserProfile>(createDefaultProfile);

  // Persistent navigation & UI states
  const [activeTab, setActiveTab] = useState<BottomTabId>(() => lsGet('ui_tab', 'TEMPLATES'));
  const [tasksSubTab, setTasksSubTab] = useState<TasksSubTabId>(() => lsGet('ui_tasks_sub', 'FEED'));
  const [materialsSubTab, setMaterialsSubTab] = useState<MaterialsSubTabId>(() =>
    lsGet('ui_mat_sub', 'GUIDES')
  );
  const [templateFilter, setTemplateFilter] = useState<TemplateFilterId>(() =>
    lsGet('ui_tpl_filter', 'ALL')
  );
  const [settings, setSettings] = useState<AppSettings>(() => ({
    ...DEFAULT_SETTINGS,
    ...lsGet<Partial<AppSettings>>('app_settings', {}),
  }));

  // Data collections
  const [customTemplates, setCustomTemplates] = useState<CollageTemplate[]>([]);
  const [officialTemplates, setOfficialTemplates] = useState<CollageTemplate[]>([]);
  const [missingTemplateIds, setMissingTemplateIds] = useState<string[]>([]);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [savedProjects, setSavedProjects] = useState<SavedProject[]>([]);
  const [tasks, setTasks] = useState<SquadTask[]>([]);
  const [roster, setRoster] = useState<RosterMember[]>([]);
  const [songs, setSongs] = useState<SquadSong[]>(DEFAULT_SONGS);
  const [guides, setGuides] = useState<PressGuide[]>(DEFAULT_GUIDES);
  const [ideas, setIdeas] = useState<IdeaItem[]>([]);
  const [polls, setPolls] = useState<SquadPoll[]>([]);
  const [notes, setNotes] = useState<PersonalNote[]>([]);
  const [customDates, setCustomDates] = useState<SquadCalendarEvent[]>([]);
  const [announcements, setAnnouncements] = useState<SquadAnnouncement[]>([]);
  const [aiMessages, setAiMessages] = useState<AiChatMessage[]>([]);
  const [queuedItems, setSyncQueue] = useState<SyncQueueItem[]>([]);
  const syncQueue = useMemo(() => queuedItems.filter(item =>
    item.ownerId === profile.profileId && item.kind !== 'users_replace'
  ), [queuedItems, profile.profileId]);

  // Active editor / cross-tab linking
  const [editorState, setEditorState] = useState<EditorState | null>(null);
  const [linkedTask, setLinkedTask] = useState<SquadTask | null>(null);
  const [pendingAiImage, setPendingAiImage] = useState<string | null>(null);

  // Modals & UI feedback
  const [syncingCloud, setSyncingCloud] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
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
  useEffect(() => lsSet('ui_tab', activeTab), [activeTab]);
  useEffect(() => lsSet('ui_tasks_sub', tasksSubTab), [tasksSubTab]);
  useEffect(() => lsSet('ui_mat_sub', materialsSubTab), [materialsSubTab]);
  useEffect(() => lsSet('ui_tpl_filter', templateFilter), [templateFilter]);
  useEffect(() => lsSet('app_settings', settings), [settings]);

  // Persist active editor draft across reloads / rotation
  useEffect(() => {
    if (!bootstrapped) return;
    const t = setTimeout(() => {
      kvSet('active_editor_draft', editorState);
    }, 350);
    return () => clearTimeout(t);
  }, [bootstrapped, editorState]);

  // Bootstrap local IndexedDB & Android bridge
  useEffect(() => {
    let active = true;
    (async () => {
      const [
        boot,
        storedTpls,
        storedOfficial,
        storedProjs,
        storedTasks,
        storedRoster,
        storedSongs,
        storedGuides,
        storedIdeas,
        storedPolls,
        storedNotes,
        storedDates,
        storedAlerts,
        storedChat,
        storedQueue,
        storedEditorDraft,
      ] = await Promise.all([
        bootstrapProfile(),
        kvGet<CollageTemplate[]>('custom_templates', []),
        kvGet<CollageTemplate[]>('official_templates', []),
        listProjects(),
        kvGet<SquadTask[]>('squad_tasks', []),
        kvGet<RosterMember[]>('squad_roster', []),
        kvGet<SquadSong[]>('squad_songs', DEFAULT_SONGS),
        kvGet<PressGuide[]>('squad_guides', DEFAULT_GUIDES),
        kvGet<IdeaItem[]>('squad_ideas', []),
        kvGet<SquadPoll[]>('squad_polls', []),
        kvGet<PersonalNote[]>('personal_notes', []),
        kvGet<SquadCalendarEvent[]>('custom_dates', []),
        kvGet<SquadAnnouncement[]>('announcements', []),
        kvGet<AiChatMessage[]>('ai_messages', []),
        listSyncQueue(),
        kvGet<EditorState | null>('active_editor_draft', null),
      ]);

      if (!active) return;

      const previousOwner = boot.profile.unlocked ? boot.profile.profileId : undefined;
      boot.profile.gasUrl = ROSTER_URL;
      if (!boot.profile.session && boot.profile.unlocked) {
        const previousId = boot.profile.profileId;
        boot.profile = { ...createDefaultProfile(), nickname: previousId, gasUrl: ROSTER_URL };
      }
      setProfile(boot.profile);
      setCustomTemplates(storedTpls);
      setOfficialTemplates(storedOfficial);
      setSavedProjects(storedProjs);
      if (storedEditorDraft) setEditorState(storedEditorDraft);
      setSongs(storedSongs.length ? storedSongs : DEFAULT_SONGS);
      setGuides(storedGuides.length ? storedGuides : DEFAULT_GUIDES);
      setIdeas(storedIdeas);
      setPolls(storedPolls);
      setNotes(storedNotes);
      setCustomDates(storedDates);
      setAiMessages(storedChat);
      setSyncQueue(storedQueue.map(item => ({
        ...item, ownerId: item.ownerId || previousOwner,
      })));
      setRoster(storedRoster);

      // Generate upcoming 7-day calendar tasks locally too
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

      setBootstrapped(true);
    })();
    return () => {
      active = false;
    };
  }, []);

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
          const known = new Set(officialTemplates.map(t => t.id));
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
    [announcements, customDates, showToast, resetSession, pingIfDue, officialTemplates]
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

  // Gentle presence heartbeat: at most once every 3 minutes while visible & online
  useEffect(() => {
    if (!bootstrapped || !profile.unlocked || !profile.session || !isOnline) return;
    const maybePing = () => {
      if (document.visibilityState !== 'visible') return;
      void pingIfDue(profile);
    };
    const timer = setInterval(maybePing, 60_000);
    document.addEventListener('visibilitychange', maybePing);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', maybePing);
    };
  }, [bootstrapped, profile, isOnline, pingIfDue]);

  const sending = React.useRef(false);
  const sendCloudMutation = useCallback(
    async (kind: string, label: string, body: Record<string, unknown>) => {
      if (!profile.unlocked || !profile.session) return false;
      const result = isOnline ? await postGasAction(profile, body) : { ok: false, retry: true };
      if (result.ok) return true;
      if (result.retry) {
        const entry = await enqueueSyncItem({ kind, label, payload: body, ownerId: profile.profileId });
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

  const handleSaveProfile = async (next: UserProfile) => {
    revision.current++;
    const saved = await persistProfile({ ...next, gasUrl: ROSTER_URL });
    setProfile(saved);
    // Update local roster entry immediately so Staff view never feels stale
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
  };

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

  const addOfficial = useCallback((template: CollageTemplate) => {
    setOfficialTemplates(prev => prev.some(t => t.id === template.id) ? prev : [template, ...prev]);
  }, []);

  useEffect(() => {
    if (officialTemplates.length) void kvSet('official_templates', officialTemplates);
  }, [officialTemplates]);

  // Only download new frames, without delaying the rest of the squad sync.
  useEffect(() => {
    if (!profile.unlocked || !profile.session || !isOnline || !missingTemplateIds.length) return;
    let active = true;
    const loadMissing = async () => {
      for (const id of missingTemplateIds) {
        if (!active) return;
        const result = await postGasAction(profile, { action: 'template_get', templateId: id });
        if (!active || result.expired) return;
        if (result.ok && result.template?.id === id) addOfficial(result.template);
        else showToast(result.error || 'Не удалось загрузить шаблон');
      }
    };
    void loadMissing();
    return () => { active = false; };
  }, [missingTemplateIds, profile.session, profile.unlocked, isOnline, addOfficial, showToast]);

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
      addOfficial(result.template);
      showToast('Шаблон опубликован для всего отряда');
    } finally {
      setPublishingId(null);
    }
  };

  const allTemplates = useMemo(() => {
    const published = new Set(officialTemplates.map(t => t.id));
    if (templateFilter === 'MINE') {
      return customTemplates.map(t => published.has(t.id) ? { ...t, isOfficialTemplate: true } : t);
    }
    const local = customTemplates.filter(t => !published.has(t.id));
    return [...officialTemplates, ...local, ...BUILTIN_TEMPLATES];
  }, [customTemplates, officialTemplates, templateFilter]);

  const unreadCount = useMemo(
    () => announcements.filter((a) => !a.readByMe).length,
    [announcements]
  );

  if (!bootstrapped) {
    return (
      <div className="min-h-dvh bg-[#070B0D] flex items-center justify-center text-xs text-[#A7B5BC]">
        Загрузка Аванпоста...
      </div>
    );
  }

  if (!profile.unlocked) {
    return <AuthGateScreen profile={profile} onUnlock={handleSaveProfile} />;
  }

  if (profile.isBlocked) {
    return (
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
    );
  }

  if (editorState) {
    return (
      <>
        <CollageEditor
          editorState={editorState}
          isLiteMode={settings.isLiteMode}
          defaultExportFormat={settings.defaultExportFormat}
          onChangeState={setEditorState}
          onSaveProject={async (st) => {
            const proj: SavedProject = {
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
            await saveProject(proj);
            const list = await listProjects();
            setSavedProjects(list);
          }}
          onBack={() => setEditorState(null)}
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
            setActiveTab('AI');
          }}
          onShowToast={showToast}
        />
        {toastMsg && (
          <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 rounded-xl border border-[#0BFF11] bg-[#0E1417] px-4 py-2 text-xs font-bold text-white shadow-2xl">
            {toastMsg}
          </div>
        )}
      </>
    );
  }

  return (
    <div className="min-h-dvh bg-[#070B0D] text-white flex flex-col">
      {/* Top App Bar */}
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
            <p className="text-[10px] font-bold text-[#0BFF11] truncate">ССО «Авангард»</p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Lite / Pro Mode Toggle */}
          <button
            type="button"
            onClick={() => {
              const nextLite = !settings.isLiteMode;
              setSettings((prev) => ({ ...prev, isLiteMode: nextLite }));
              showToast(nextLite ? 'Режим Лайт: только базовые инструменты' : 'Режим Про: все инструменты');
            }}
            className={`rounded-xl border px-2.5 py-1.5 text-[11px] font-extrabold transition ${
              settings.isLiteMode
                ? 'border-[#232F36] bg-[#151D22] text-[#A7B5BC]'
                : 'border-[#01A824] bg-[#151D22] text-[#0BFF11]'
            }`}
          >
            {settings.isLiteMode ? 'Лайт' : 'Про'}
          </button>

          {/* Bell Icon (Notifications + Sync Queue ONLY) */}
          <button
            type="button"
            onClick={() => setShowNotifModal(true)}
            className="relative p-2 rounded-xl border border-[#232F36] bg-[#151D22] text-white"
            aria-label="Уведомления"
          >
            <Bell className="w-4 h-4" />
            {(unreadCount > 0 || syncQueue.length > 0) && (
              <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-[#FF009D] text-[10px] font-extrabold text-white flex items-center justify-center">
                {unreadCount + syncQueue.length}
              </span>
            )}
          </button>

          {/* User Profile Avatar */}
          <button
            type="button"
            onClick={() => setShowProfileModal(true)}
            className="w-8 h-8 rounded-xl border border-[#232F36] bg-[#151D22] overflow-hidden flex items-center justify-center text-base"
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

      <OfflineBanner queueCount={syncQueue.length} />

      {/* Main Content */}
      <main className="flex-1 pb-20">
        {activeTab === 'TEMPLATES' && (
          <TemplatesScreen
            templates={allTemplates}
            onPublishTemplate={profile.role === 'ADMIN' ? publishTemplate : undefined}
            publishingId={publishingId}
            savedProjects={savedProjects}
            activeFilter={templateFilter}
            onChangeFilter={setTemplateFilter}
            linkedTaskTitle={linkedTask?.title}
            onClearLinkedTask={() => setLinkedTask(null)}
            onOpenTemplate={(tpl) =>
              setEditorState(createInitialEditorState(tpl, null, true, linkedTask?.id || null))
            }
            onOpenProject={(proj) =>
              setEditorState(createInitialEditorState(proj.template, proj, false, proj.linkedTaskId || null))
            }
            onDeleteProject={async (projectId) => {
              await deleteProject(projectId);
              setSavedProjects(await listProjects());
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
          />
        )}

        {activeTab === 'AI' && (
          <AiChatScreen
            profile={profile}
            settings={settings}
            messages={aiMessages}
            songs={songs}
            isLiteMode={settings.isLiteMode}
            linkedTaskTitle={linkedTask?.title}
            linkedTaskPrompt={linkedTask?.linkedPrompt || linkedTask?.description}
            pendingImageDataUrl={pendingAiImage}
            onClearLinkedTask={() => setLinkedTask(null)}
            onClearPendingImage={() => setPendingAiImage(null)}
            onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
            onAddMessage={(msg) => {
              setAiMessages((prev) => {
                const next = [...prev, msg].slice(-40);
                kvSet('ai_messages', next);
                return next;
              });
            }}
            onClearMessages={() => {
              setAiMessages([]);
              kvSet('ai_messages', []);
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
              syncingCloud={syncingCloud}
              onRefreshCloud={() => syncWithCloud(profile, false)}
              onShowToast={showToast}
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
              setActiveTab('TEMPLATES');
              showToast('Выберите шаблон — задача привязана');
            }}
            onOpenTaskInAi={(task) => {
              setLinkedTask(task);
              setActiveTab('AI');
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
            ideas={ideas}
            polls={polls}
            notes={notes}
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
                { id: `note_${Date.now()}`, title, body, url, createdAtMs: Date.now() },
                ...notes,
              ];
              setNotes(next);
              kvSet('personal_notes', next);
            }}
            onDeleteNote={(noteId) => {
              const next = notes.filter((n) => n.id !== noteId);
              setNotes(next);
              kvSet('personal_notes', next);
            }}
            onOpenAccessModal={() => setShowAccessModal(true)}
            syncingCloud={syncingCloud}
            onRefreshCloud={() => syncWithCloud(profile, false)}
            onShowToast={showToast}
          />
        )}
      </main>

      {/* Bottom 4-tab Navigation */}
      <nav className="fixed bottom-0 inset-x-0 z-30 border-t border-[#232F36] bg-[#0E1417]/95 backdrop-blur pb-safe">
        <div className="grid grid-cols-4 h-15">
          {[
            { id: 'TEMPLATES' as const, label: 'Шаблоны', icon: Layers },
            { id: 'AI' as const, label: 'ИИ', icon: Sparkles },
            { id: 'TASKS' as const, label: 'Задачи', icon: CheckSquare },
            { id: 'MATERIALS' as const, label: 'Материалы', icon: BookOpen },
          ].map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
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

      {/* Modals */}
      {showProfileModal && (
        <ProfileModal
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

      {showNotifModal && (
        <NotificationsModal
          profile={profile}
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
          onRetrySyncQueue={flushSyncQueue}
          onClearSyncQueue={async () => {
            for (const q of syncQueue) await removeSyncItem(q.id);
            setSyncQueue([]);
          }}
          onClose={() => setShowNotifModal(false)}
        />
      )}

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

      {toastMsg && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 rounded-xl border border-[#0BFF11] bg-[#0E1417] px-4 py-2 text-xs font-bold text-white shadow-2xl whitespace-nowrap max-w-[90vw] truncate">
          {toastMsg}
        </div>
      )}
    </div>
  );
}

export default App;
