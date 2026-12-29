import {
  EditorState,
  LastProfileHint,
  SavedProject,
  SyncQueueItem,
  UserProfile,
  UserRole,
} from '../types';
import { DEFAULT_CLOUD_REPO_SLUG } from '../data/avanpostData';
import { encryptPhoneForCloud } from './crypto';

const DB_NAME = 'avanpost_offline_db';
const DB_VERSION = 1;
const LS_PREFIX = 'avanpost_ls_';
const PROFILE_KEY = 'user_profile';
const LAST_HINT_KEY = 'last_profile_hint';

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('kv')) {
          db.createObjectStore('kv', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('projects')) {
          db.createObjectStore('projects', { keyPath: 'projectId' });
        }
        if (!db.objectStoreNames.contains('sync_queue')) {
          db.createObjectStore('sync_queue', { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

export function scopedKey(profileId: string, key: string): string {
  const cleanId = (profileId || 'anon').trim();
  return `u:${cleanId}:${key}`;
}

export function lsGet<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(LS_PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function lsSet(key: string, value: unknown): { ok: boolean; quotaExceeded?: boolean } {
  try {
    localStorage.setItem(LS_PREFIX + key, JSON.stringify(value));
    return { ok: true };
  } catch (err) {
    const isQuota =
      err instanceof DOMException &&
      (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED');
    return { ok: false, quotaExceeded: isQuota };
  }
}

export function lsRemove(key: string): void {
  try {
    localStorage.removeItem(LS_PREFIX + key);
  } catch {
    // ignore
  }
}

export async function kvGet<T>(key: string, fallback: T): Promise<T> {
  const db = await openDb();
  if (!db) return lsGet(key, fallback);
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('kv', 'readonly');
      const req = tx.objectStore('kv').get(key);
      req.onsuccess = () => {
        if (req.result && req.result.value !== undefined) {
          resolve(req.result.value as T);
        } else {
          resolve(lsGet(key, fallback));
        }
      };
      req.onerror = () => resolve(lsGet(key, fallback));
    } catch {
      resolve(lsGet(key, fallback));
    }
  });
}

export async function kvSet(
  key: string,
  value: unknown
): Promise<{ ok: boolean; quotaExceeded?: boolean; error?: string }> {
  const lsRes = lsSet(key, value);
  const db = await openDb();
  if (!db) {
    return lsRes.ok
      ? { ok: true }
      : { ok: false, quotaExceeded: lsRes.quotaExceeded, error: 'Недостаточно памяти на устройстве' };
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('kv', 'readwrite');
      tx.objectStore('kv').put({ key, value });
      tx.oncomplete = () => resolve({ ok: true });
      tx.onerror = () => {
        const isQuota = tx.error?.name === 'QuotaExceededError';
        resolve({
          ok: lsRes.ok,
          quotaExceeded: isQuota || lsRes.quotaExceeded,
          error: isQuota ? 'Недостаточно памяти на устройстве' : 'Ошибка сохранения в локальную базу',
        });
      };
    } catch {
      resolve({ ok: lsRes.ok, error: 'Ошибка локальной базы' });
    }
  });
}

// Stage 12: Persistent storage request & quota check
export async function requestPersistentStorage(): Promise<{
  persisted: boolean;
  supported: boolean;
  quotaMb?: number;
  usageMb?: number;
}> {
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return { persisted: false, supported: false };
  }
  try {
    let persisted = false;
    if (typeof navigator.storage.persisted === 'function') {
      persisted = await navigator.storage.persisted();
    }
    if (!persisted && typeof navigator.storage.persist === 'function') {
      persisted = await navigator.storage.persist();
    }
    let quotaMb: number | undefined;
    let usageMb: number | undefined;
    if (typeof navigator.storage.estimate === 'function') {
      const est = await navigator.storage.estimate();
      if (est.quota) quotaMb = Math.round(est.quota / (1024 * 1024));
      if (est.usage) usageMb = Math.round(est.usage / (1024 * 1024));
    }
    return { persisted, supported: true, quotaMb, usageMb };
  } catch {
    return { persisted: false, supported: true };
  }
}

export async function listProjects(profileId?: string): Promise<SavedProject[]> {
  const db = await openDb();
  let all: SavedProject[] = [];
  if (!db) {
    all = lsGet<SavedProject[]>('projects_backup', []);
  } else {
    all = await new Promise<SavedProject[]>((resolve) => {
      try {
        const tx = db.transaction('projects', 'readonly');
        const req = tx.objectStore('projects').getAll();
        req.onsuccess = () => resolve((req.result as SavedProject[]) || []);
        req.onerror = () => resolve(lsGet<SavedProject[]>('projects_backup', []));
      } catch {
        resolve(lsGet<SavedProject[]>('projects_backup', []));
      }
    });
  }

  const filtered = profileId
    ? all.filter((p) => p.ownerProfileId === profileId)
    : all;

  return filtered.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export async function saveProject(
  project: SavedProject,
  profileId?: string
): Promise<{ ok: boolean; quotaExceeded?: boolean; error?: string }> {
  const ownedProject: SavedProject = {
    ...project,
    ownerProfileId: project.ownerProfileId || profileId,
    updatedAt: project.updatedAt || Date.now(),
  };

  let idbOk = false;
  let quotaExceeded = false;
  const db = await openDb();
  if (db) {
    const res = await new Promise<{ ok: boolean; quotaExceeded?: boolean }>((resolve) => {
      try {
        const tx = db.transaction('projects', 'readwrite');
        tx.objectStore('projects').put(ownedProject);
        tx.oncomplete = () => resolve({ ok: true });
        tx.onerror = () =>
          resolve({ ok: false, quotaExceeded: tx.error?.name === 'QuotaExceededError' });
      } catch {
        resolve({ ok: false });
      }
    });
    idbOk = res.ok;
    quotaExceeded = Boolean(res.quotaExceeded);
  }

  const existing = lsGet<SavedProject[]>('projects_backup', []);
  const next = [ownedProject, ...existing.filter((p) => p.projectId !== ownedProject.projectId)].slice(0, 30);
  const lsRes = lsSet('projects_backup', next);

  // Stage 12: Ask for persistent storage when saving a project
  requestPersistentStorage().catch(() => {});

  if (idbOk || lsRes.ok) {
    return { ok: true };
  }
  return {
    ok: false,
    quotaExceeded: quotaExceeded || lsRes.quotaExceeded,
    error: quotaExceeded || lsRes.quotaExceeded
      ? 'Недостаточно памяти на устройстве для сохранения проекта. Экспортируйте готовые слайды или удалите старые проекты.'
      : 'Не удалось сохранить проект локально',
  };
}

export async function deleteProject(projectId: string, profileId?: string): Promise<void> {
  const db = await openDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction('projects', 'readwrite');
        const store = tx.objectStore('projects');
        if (profileId) {
          const getReq = store.get(projectId);
          getReq.onsuccess = () => {
            const rec = getReq.result as SavedProject | undefined;
            if (!rec || !rec.ownerProfileId || rec.ownerProfileId === profileId) {
              store.delete(projectId);
            }
          };
        } else {
          store.delete(projectId);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  const existing = lsGet<SavedProject[]>('projects_backup', []);
  lsSet(
    'projects_backup',
    existing.filter((p) => {
      if (p.projectId !== projectId) return true;
      if (profileId && p.ownerProfileId && p.ownerProfileId !== profileId) return true;
      return false;
    })
  );
}

export async function listSyncQueue(profileId?: string): Promise<SyncQueueItem[]> {
  const db = await openDb();
  let all: SyncQueueItem[] = [];
  if (!db) {
    all = lsGet<SyncQueueItem[]>('sync_queue_backup', []);
  } else {
    all = await new Promise<SyncQueueItem[]>((resolve) => {
      try {
        const tx = db.transaction('sync_queue', 'readonly');
        const req = tx.objectStore('sync_queue').getAll();
        req.onsuccess = () => resolve((req.result as SyncQueueItem[]) || []);
        req.onerror = () => resolve(lsGet<SyncQueueItem[]>('sync_queue_backup', []));
      } catch {
        resolve(lsGet<SyncQueueItem[]>('sync_queue_backup', []));
      }
    });
  }
  return profileId ? all.filter((item) => (item.ownerProfileId || item.ownerId) === profileId) : all;
}

export async function enqueueSyncItem(
  item: Omit<SyncQueueItem, 'id' | 'status' | 'createdAtMs'>,
  profileId?: string
): Promise<SyncQueueItem> {
  const entry: SyncQueueItem = {
    id: `sync_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    ownerProfileId: item.ownerProfileId || profileId,
    kind: item.kind,
    label: item.label,
    payload: item.payload,
    status: 'Ждёт сети',
    createdAtMs: Date.now(),
  };
  const db = await openDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction('sync_queue', 'readwrite');
        tx.objectStore('sync_queue').put(entry);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  const existing = lsGet<SyncQueueItem[]>('sync_queue_backup', []);
  lsSet('sync_queue_backup', [...existing, entry]);
  return entry;
}

export async function removeSyncItem(id: string): Promise<void> {
  const db = await openDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction('sync_queue', 'readwrite');
        tx.objectStore('sync_queue').delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  const existing = lsGet<SyncQueueItem[]>('sync_queue_backup', []);
  lsSet('sync_queue_backup', existing.filter((i) => i.id !== id));
}

// Stage 01: Safe one-time migration of legacy unowned draft/projects/chat/queue
export async function migrateLegacyUserDataOnce(
  profile: UserProfile,
  canClaimLegacyOwner: boolean
): Promise<void> {
  const alreadyDone = await kvGet<boolean>('migration_v2_done', false);
  if (alreadyDone) return;

  // 1. Legacy active_editor_draft
  const legacyDraft = await kvGet<EditorState | null>('active_editor_draft', null);
  if (legacyDraft && !legacyDraft.ownerProfileId) {
    if (canClaimLegacyOwner && profile.profileId) {
      const ownedDraft: EditorState = { ...legacyDraft, ownerProfileId: profile.profileId };
      const res = await kvSet(scopedKey(profile.profileId, 'active_editor_draft'), ownedDraft);
      if (res.ok) {
        await kvSet('active_editor_draft', null);
      }
    } else {
      // Unknown owner: quarantine separately, never expose to another profile
      const res = await kvSet('legacy_quarantine_draft', legacyDraft);
      if (res.ok) {
        await kvSet('active_editor_draft', null);
      }
    }
  }

  // 2. Legacy projects without ownerProfileId
  const allProjects = await listProjects();
  for (const proj of allProjects) {
    if (!proj.ownerProfileId) {
      if (canClaimLegacyOwner && profile.profileId) {
        await saveProject({ ...proj, ownerProfileId: profile.profileId }, profile.profileId);
      } else {
        await saveProject({ ...proj, ownerProfileId: '__legacy_quarantine__' });
      }
    }
  }

  // 3. Legacy AI chat & notes
  if (canClaimLegacyOwner && profile.profileId) {
    const legacyAi = await kvGet<unknown[]>('ai_messages', []);
    if (Array.isArray(legacyAi) && legacyAi.length > 0) {
      const existingScoped = await kvGet<unknown[]>(scopedKey(profile.profileId, 'ai_messages'), []);
      if (existingScoped.length === 0) {
        await kvSet(scopedKey(profile.profileId, 'ai_messages'), legacyAi);
      }
      await kvSet('ai_messages', []);
    }
    const legacyNotes = await kvGet<unknown[]>('personal_notes', []);
    if (Array.isArray(legacyNotes) && legacyNotes.length > 0) {
      const existingNotes = await kvGet<unknown[]>(scopedKey(profile.profileId, 'personal_notes'), []);
      if (existingNotes.length === 0) {
        await kvSet(scopedKey(profile.profileId, 'personal_notes'), legacyNotes);
      }
      await kvSet('personal_notes', []);
    }
  }

  await kvSet('migration_v2_done', true);
}

export function generateId(prefix = 'avp'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

// Android WebView native bridge support
interface NativeBridge {
  loadProfile?: () => string;
  saveProfile?: (json: string) => boolean;
}

function getNativeBridge(): NativeBridge | null {
  try {
    const w = window as unknown as { AvanpostAndroidBridge?: NativeBridge };
    if (w.AvanpostAndroidBridge && typeof w.AvanpostAndroidBridge.loadProfile === 'function') {
      return w.AvanpostAndroidBridge;
    }
  } catch {
    // Not inside Android container
  }
  return null;
}

export function isAndroidContainer(): boolean {
  return getNativeBridge() !== null;
}

function mapLegacyRole(roleRaw: unknown): UserRole {
  const s = String(roleRaw || '').toUpperCase();
  if (s === 'ADMIN' || s === 'MASTER') return 'ADMIN';
  if (s === 'TRUSTED') return 'TRUSTED';
  return 'MEMBER';
}

export function createDefaultProfile(): UserProfile {
  const devId = generateId('dev');
  return {
    profileId: generateId('prof'),
    deviceId: devId,
    linkedDeviceIds: [devId],
    nickname: '',
    role: 'MEMBER',
    avatarEmoji: '⚡',
    avatarPhotoDataUrl: '',
    vkUrl: '',
    phone: '',
    phoneEncrypted: '',
    pinHash: '',
    gasUrl: '',
    repoSlug: DEFAULT_CLOUD_REPO_SLUG,
    unlocked: false,
    updatedAt: 0,
  };
}

export async function getLastProfileHint(): Promise<LastProfileHint | null> {
  return kvGet<LastProfileHint | null>(LAST_HINT_KEY, null);
}

export async function setLastProfileHint(hint: LastProfileHint | null): Promise<void> {
  await kvSet(LAST_HINT_KEY, hint);
}

export async function saveRememberedProfileSnapshot(profile: UserProfile): Promise<void> {
  if (!profile.profileId || !profile.nickname) return;
  await kvSet(scopedKey(profile.profileId, 'profile_snapshot'), profile);
  await setLastProfileHint({
    profileId: profile.profileId,
    nickname: profile.nickname,
    avatarEmoji: profile.avatarEmoji || '⚡',
    avatarPhotoDataUrl: profile.avatarPhotoDataUrl,
    role: profile.role,
    gasUrl: profile.gasUrl,
    repoSlug: profile.repoSlug,
  });
}

export async function loadRememberedProfileSnapshot(profileId: string): Promise<UserProfile | null> {
  if (!profileId) return null;
  return kvGet<UserProfile | null>(scopedKey(profileId, 'profile_snapshot'), null);
}

export async function bootstrapProfile(): Promise<{
  profile: UserProfile;
  lastHint: LastProfileHint | null;
  inContainer: boolean;
  restoredFromNative: boolean;
  hadExistingWebProfile: boolean;
}> {
  const inContainer = isAndroidContainer();
  const webProfile = await kvGet<UserProfile | null>(PROFILE_KEY, null);
  const lastHint = await getLastProfileHint();

  let nativeProfile: Partial<UserProfile> | null = null;
  const bridge = getNativeBridge();
  if (bridge?.loadProfile) {
    try {
      const raw = bridge.loadProfile();
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          nativeProfile = {
            ...parsed,
            role: mapLegacyRole(parsed.role),
          };
        }
      }
    } catch {
      // Ignore native bridge parse error
    }
  }

  let profile = createDefaultProfile();
  let restoredFromNative = false;

  if (webProfile && nativeProfile) {
    if ((nativeProfile.updatedAt || 0) > (webProfile.updatedAt || 0) || (!webProfile.unlocked && nativeProfile.unlocked)) {
      profile = { ...profile, ...webProfile, ...nativeProfile, role: mapLegacyRole(nativeProfile.role) };
      restoredFromNative = true;
    } else {
      profile = { ...profile, ...nativeProfile, ...webProfile, role: mapLegacyRole(webProfile.role) };
    }
  } else if (nativeProfile && (nativeProfile.unlocked || nativeProfile.nickname || nativeProfile.gasUrl)) {
    profile = { ...profile, ...nativeProfile, role: mapLegacyRole(nativeProfile.role) };
    restoredFromNative = !webProfile;
  } else if (webProfile) {
    profile = { ...profile, ...webProfile, role: mapLegacyRole(webProfile.role) };
  }

  if (!profile.profileId) profile.profileId = generateId('prof');
  if (!profile.deviceId) profile.deviceId = generateId('dev');
  if (!Array.isArray(profile.linkedDeviceIds) || !profile.linkedDeviceIds.length) {
    profile.linkedDeviceIds = [profile.deviceId];
  }
  if (!profile.repoSlug) profile.repoSlug = DEFAULT_CLOUD_REPO_SLUG;

  const hadExistingWebProfile = Boolean(webProfile && webProfile.nickname);
  if (hadExistingWebProfile && profile.unlocked && !lastHint) {
    await saveRememberedProfileSnapshot(profile);
  }

  await persistProfile(profile);
  return {
    profile,
    lastHint: lastHint || (hadExistingWebProfile ? {
      profileId: profile.profileId,
      nickname: profile.nickname,
      avatarEmoji: profile.avatarEmoji || '⚡',
      avatarPhotoDataUrl: profile.avatarPhotoDataUrl,
      role: profile.role,
      gasUrl: profile.gasUrl,
      repoSlug: profile.repoSlug,
    } : null),
    inContainer,
    restoredFromNative,
    hadExistingWebProfile,
  };
}

export async function persistProfile(profile: UserProfile): Promise<UserProfile> {
  const clean: UserProfile = {
    ...profile,
    phoneEncrypted: profile.phone ? encryptPhoneForCloud(profile.phone) : profile.phoneEncrypted || '',
    updatedAt: Date.now(),
  };
  await kvSet(PROFILE_KEY, clean);

  if (clean.unlocked && clean.nickname) {
    await saveRememberedProfileSnapshot(clean);
  }

  const bridge = getNativeBridge();
  if (bridge?.saveProfile) {
    try {
      const nativeRole = clean.role === 'ADMIN' ? 'MASTER' : clean.role;
      bridge.saveProfile(
        JSON.stringify({
          nickname: clean.nickname,
          deviceId: clean.deviceId,
          role: nativeRole,
          pinHash: clean.pinHash,
          gasUrl: clean.gasUrl,
          unlocked: clean.unlocked,
          updatedAt: clean.updatedAt,
        })
      );
    } catch {
      // Ignore native bridge save error
    }
  }
  return clean;
}
