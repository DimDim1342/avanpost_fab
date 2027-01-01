export type UserRole = 'MEMBER' | 'TRUSTED' | 'ADMIN';

// Stage 01: Explicit session lifecycle
export type SessionStatus =
  | 'LOADING'
  | 'AUTHENTICATED'
  | 'OFFLINE_ALLOWED'
  | 'EXPIRED'
  | 'SIGNED_OUT';

// Stage 03: Primary 4-tab navigation (legacy TEMPLATES/AI mapped cleanly into CREATE)
export type BottomTabId = 'HOME' | 'CREATE' | 'TASKS' | 'MATERIALS';
export type LegacyTabId = BottomTabId | 'TEMPLATES' | 'AI';
export type CreateSubViewId = 'HUB' | 'TEMPLATES' | 'PROJECTS' | 'AI' | 'TOOLS';
export type TasksSubTabId = 'FEED' | 'CALENDAR' | 'STAFF';
export type MaterialsSubTabId = 'GUIDES' | 'RESOURCES' | 'NOTES';
export type TemplateFilterId = 'ALL' | 'OFFICIAL' | 'MINE' | 'COLLAGES' | 'CAROUSEL' | 'PROJECTS';
export type TaskFilterId = 'MY' | 'FREE' | 'ALL' | 'IN_PROGRESS' | 'REVIEW' | 'DONE';
export type TaskStatus = 'Свободна' | 'Взял' | 'В работе' | 'Готово';
export type TaskReviewStatus = 'NONE' | 'PENDING_REVIEW' | 'CHANGES_REQUESTED' | 'APPROVED';
export type TaskOrigin = 'CALENDAR' | 'STAFF' | 'IDEA';

export interface LastProfileHint {
  profileId: string;
  nickname: string;
  avatarEmoji: string;
  avatarPhotoDataUrl?: string;
  role: UserRole;
  gasUrl?: string;
  repoSlug?: string;
}

export interface UserProfile {
  profileId: string;
  deviceId: string;
  linkedDeviceIds: string[];
  nickname: string;
  role: UserRole;
  avatarEmoji: string;
  avatarPhotoDataUrl?: string;
  vkUrl?: string;
  phone?: string;
  phoneEncrypted?: string;
  pinHash: string;
  gasUrl: string;
  repoSlug: string;
  session?: string;
  unlocked: boolean;
  isBlocked?: boolean;
  updatedAt: number;
}

export interface RosterMember {
  profileId: string;
  deviceId: string;
  linkedDeviceIds: string[];
  nickname: string;
  role: UserRole;
  avatarEmoji: string;
  avatarPhotoDataUrl?: string;
  vkUrl?: string;
  phoneEncrypted?: string;
  isBlocked?: boolean;
  lastSeenMillis: number;
}

export interface CollageSlot {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  cornerRadiusDp?: number;
  borderWidthDp?: number;
  borderColorHex?: string;
}

export interface TextOverlay {
  id: string;
  text: string;
  xFraction: number;
  yFraction: number;
  fontSizeSp: number;
  colorHex: string;
  fontOption: string;
  backdropStyle: string;
  rotationDegrees: number;
  isBold: boolean;
}

export interface InversionStroke {
  id: string;
  toolType: 'FREEHAND' | 'RECTANGLE' | 'OVAL';
  colorHex: string;
  strokeWidthFrac: number;
  points: Array<{ x: number; y: number }>;
}

export interface CollageTemplate {
  id: string;
  name: string;
  subtitle: string;
  mode: 'POST_COLLAGE' | 'VK_CAROUSEL';
  aspectRatio: string;
  slideCount: number;
  slideWidthPx: number;
  slideHeightPx: number;
  backgroundColorHex: string;
  accentColorHex: string;
  decorStyle: 'CLEAN_MINIMAL' | 'BOTTOM_STRIPE' | 'AVANGARD_RIBBON' | 'AVANGARD_BADGE';
  badgeTitle?: string;
  badgeSubtitle?: string;
  overlayUrl?: string;
  isOfficialTemplate?: boolean;
  isUserCustomTemplate?: boolean;
  slots: CollageSlot[];
  defaultTexts: TextOverlay[];
  savedInversionStrokes?: InversionStroke[];
}

export interface SlotPhotoState {
  slotId: string;
  src: string | null;
  scale: number;
  offsetX: number;
  offsetY: number;
  rotationDegrees: number;
  brightness: number;
  contrast: number;
  saturation: number;
  tonePreset: string;
}

export interface EditorState {
  ownerProfileId?: string;
  projectId: string;
  projectName: string;
  template: CollageTemplate;
  slotStates: Record<string, SlotPhotoState>;
  textOverlays: TextOverlay[];
  inversionStrokes: InversionStroke[];
  customOverlayUrl: string | null;
  customBackgroundHex: string | null;
  badgeTitleOverride: string | null;
  postCaptionText: string;
  linkedTaskId?: string | null;
  showGuides: boolean;
  showSafeZones: boolean;
  selectedSlotId: string | null;
  selectedTextId: string | null;
  activeSlideIndex: number;
  canvasZoom: number;
  activeToolTab: 'PHOTOS' | 'TEXT' | 'INVERSION' | 'LAYOUT';
  isDrawingInversion: boolean;
  inversionColor: string;
  inversionWidthFrac: number;
  inversionToolType: 'FREEHAND' | 'RECTANGLE' | 'OVAL';
  swapSourceSlotId: string | null;
  hasUserEdits: boolean;
}

export interface SavedProject {
  ownerProfileId?: string;
  projectId: string;
  projectName: string;
  template: CollageTemplate;
  slotStates: Record<string, SlotPhotoState>;
  textOverlays: TextOverlay[];
  inversionStrokes: InversionStroke[];
  customOverlayUrl: string | null;
  customBackgroundHex: string | null;
  badgeTitleOverride: string | null;
  postCaptionText: string;
  linkedTaskId?: string | null;
  updatedAt: number;
}

export interface SquadTask {
  id: string;
  title: string;
  description: string;
  dueDateLabel?: string;
  dueTimestampMs?: number;
  hasExactTime?: boolean;
  origin: TaskOrigin;
  calendarEventId?: string;
  linkedTemplateId?: string;
  linkedPrompt?: string;
  status: TaskStatus;
  assigneeNickname?: string;
  assigneeProfileId?: string;
  createdBy: string;
  vkPostUrl?: string;
  // Stage 11: Optional review & rework contract fields (backwards compatible)
  reviewStatus?: TaskReviewStatus;
  submissionVersion?: number;
  submissionComment?: string;
  submittedByProfileId?: string;
  submittedAtMs?: number;
  reviewerComment?: string;
  reviewedByNickname?: string;
  reviewedAtMs?: number;
  deadlineVersion?: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface SquadCalendarEvent {
  id: string;
  month: number;
  day: number;
  title: string;
  subtitle: string;
  category: 'BIRTHDAY_FIGHTER' | 'BIRTHDAY_HONORED' | 'BIRTHDAY_ORG' | 'HOLIDAY_RSO' | 'TRADITION' | 'CUSTOM';
  sourceTag: string;
  isFloating?: boolean;
}

export interface SquadSong {
  id: string;
  artist: string;
  title: string;
  category: string;
  mood: string;
  tags: string[];
  lyricsHint: string;
  isSquadSong: boolean;
}

export interface PressGuide {
  id: string;
  title: string;
  category: string;
  videoUrl?: string;
  videoChapterId?: string;
  body: string;
  author: string;
  readByNicknames: string[];
  likedByNicknames: string[];
  updatedAtMs: number;
}

export interface VideoChapterItem {
  id: string;
  number: string;
  timeSec: number;
  timeLabel: string;
  title: string;
  group: 'start' | 'content' | 'hub' | 'bonus';
  summary?: string;
  points?: string[];
  rule?: string;
  legacyUiWarning?: boolean;
  linkedLessonId?: string;
}

export interface VideoGuideItem {
  id: string;
  title: string;
  subtitle: string;
  durationLabel: string;
  vkWatchUrl: string;
  vkEmbedUrl: string;
  rawTimecodesText?: string;
  chapters: VideoChapterItem[];
  hasChecklist?: boolean;
  isDefault?: boolean;
  author?: string;
  updatedAtMs: number;
}

export interface IdeaItem {
  id: string;
  text: string;
  author: string;
  createdAtMs: number;
  convertedTaskId?: string;
}

export interface SquadPoll {
  id: string;
  question: string;
  options: Array<{ id: string; text: string; votesBy: string[] }>;
  createdBy: string;
  createdAtMs: number;
}

export interface PersonalNote {
  id: string;
  ownerProfileId?: string;
  title: string;
  body: string;
  url?: string;
  createdAtMs: number;
}

export interface SquadAnnouncement {
  id: string;
  kind: 'SYSTEM' | 'PRESS' | 'DEADLINE' | 'TASK_EVENT';
  title: string;
  body: string;
  actionUrl?: string;
  taskId?: string;
  createdAtMs: number;
  readByMe?: boolean;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  postText: string;
  tracksText: string;
  rawText: string;
  imageDataUrl?: string;
  createdAtMs: number;
}

export interface SyncQueueItem {
  ownerId?: string;
  id: string;
  ownerProfileId?: string;
  kind: string;
  label: string;
  payload: unknown;
  status: 'Ждёт сети';
  createdAtMs: number;
}

export type AiProviderId = 'auto' | 'gemini' | 'groq' | 'openrouter' | 'mistral';

export interface PushCategoryPreferences {
  assigned: boolean;
  deadlineChanged: boolean;
  due24h: boolean;
  due2h: boolean;
  reviewUpdates: boolean;
  freeTasks: boolean;
  officialTemplates: boolean;
}

export type CoverCameraCorner = 'bottom-right' | 'top-left' | 'none';
export type CoverScreenMode = 'auto' | 'force' | 'off';

export interface AppSettings {
  tabletDockSide?: 'left' | 'right';
  coverDockSide?: 'left' | 'right';
  coverCameraCorner?: CoverCameraCorner;
  coverScreenMode?: CoverScreenMode;
  isLiteMode: boolean;
  isLiteModeExplicit?: boolean;
  alwaysShowAllTools?: boolean;
  tipsEnabled?: boolean;
  defaultExportFormat: 'JPEG_PHOTO' | 'PNG_FILE';
  aiProvider?: AiProviderId;
  geminiModel: 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite';
  topicGuardEnabled: boolean;
  customTrainingContext: string;
  notificationsEnabled: boolean;
  pushCategories: PushCategoryPreferences;
  pushPromptDismissedCount?: number;
  pushPromptSnoozeUntilMs?: number;
  pushPromptNeverAsk?: boolean;
  appBuildCode: number;
  appVersionName: string;
}

export interface LessonProgressRecord {
  lessonId: string;
  version: number;
  completed: boolean;
  skipped: boolean;
  currentStep: number;
  updatedAtMs: number;
}

export interface TipAndWhatsNewState {
  lastTipDateKey?: string;
  lastTipId?: string;
  dismissedTipDateKey?: string;
  seenWhatsNewVersions: Record<string, string>;
  onboardingDismissed?: boolean;
}

// Optional bridge events emitted only when Studio Workbench is mounted in AI Studio
export interface StudioBridgeAction {
  type:
    | 'SWITCH_ROLE'
    | 'SET_OFFLINE_SIM'
    | 'TRIGGER_EXPIRED'
    | 'NAVIGATE'
    | 'OPEN_GUIDE'
    | 'OPEN_STORY'
    | 'OPEN_PROFILE'
    | 'OPEN_NOTIFICATIONS'
    | 'OPEN_ACCESS'
    | 'OPEN_WIZARD'
    | 'OPEN_EDITOR'
    | 'OPEN_STAFF'
    | 'OPEN_VIDEO_GUIDE';
  role?: UserRole | 'GUEST' | 'FAMILIAR_PIN';
  offline?: boolean;
  tab?: BottomTabId;
  createSubView?: CreateSubViewId;
  tasksSubTab?: TasksSubTabId;
  materialsSubTab?: MaterialsSubTabId;
  lessonId?: string;
  videoGuideId?: string;
}
