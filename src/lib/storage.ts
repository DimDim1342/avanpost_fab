import { SavedProject, SyncQueueItem, UserProfile, UserRole } from '../types';
import { DEFAULT_CLOUD_REPO_SLUG } from '../data/avanpostData';
import { encryptPhoneForCloud } from './crypto';

const DB_NAME = 'avanpost_offline_db';
const DB_VERSION = 1;
const LS_PREFIX = 'avanpost_ls_';
const PROFILE_KEY = 'user_profile';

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

export function lsGet<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(LS_PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function lsSet(key: string, value: unknown): void {
  try {
    localStorage.setItem(LS_PREFIX + key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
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

export async function kvSet(key: string, value: unknown): Promise<void> {
  lsSet(key, value);
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('kv', 'readwrite');
      tx.objectStore('kv').put({ key, value });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function listProjects(): Promise<SavedProject[]> {
  const db = await openDb();
  if (!db) return lsGet<SavedProject[]>('projects_backup', []);
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('projects', 'readonly');
      const req = tx.objectStore('projects').getAll();
      req.onsuccess = () => {
        const list = ((req.result as SavedProject[]) || []).sort(
          (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)
        );
        resolve(list);
      };
      req.onerror = () => resolve(lsGet<SavedProject[]>('projects_backup', []));
    } catch {
      resolve(lsGet<SavedProject[]>('projects_backup', []));
    }
  });
}

export async function saveProject(project: SavedProject): Promise<void> {
  const db = await openDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction('projects', 'readwrite');
        tx.objectStore('projects').put(project);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  const existing = lsGet<SavedProject[]>('projects_backup', []);
  const next = [project, ...existing.filter((p) => p.projectId !== project.projectId)].slice(0, 20);
  lsSet('projects_backup', next);
}

export async function deleteProject(projectId: string): Promise<void> {
  const db = await openDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction('projects', 'readwrite');
        tx.objectStore('projects').delete(projectId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  const existing = lsGet<SavedProject[]>('projects_backup', []);
  lsSet('projects_backup', existing.filter((p) => p.projectId !== projectId));
}

export async function listSyncQueue(): Promise<SyncQueueItem[]> {
  const db = await openDb();
  if (!db) return lsGet<SyncQueueItem[]>('sync_queue_backup', []);
  return new Promise((resolve) => {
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

export async function enqueueSyncItem(item: Omit<SyncQueueItem, 'id' | 'status' | 'createdAtMs'>): Promise<SyncQueueItem> {
  const entry: SyncQueueItem = {
    id: `sync_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    ownerId: item.ownerId,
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

export async function bootstrapProfile(): Promise<{
  profile: UserProfile;
  inContainer: boolean;
  restoredFromNative: boolean;
}> {
  const inContainer = isAndroidContainer();
  const webProfile = await kvGet<UserProfile | null>(PROFILE_KEY, null);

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

  if (!webProfile && nativeProfile?.deviceId && !nativeProfile.profileId) profile.profileId = nativeProfile.deviceId;
  if (!profile.profileId) profile.profileId = profile.deviceId || generateId('prof');
  if (!profile.deviceId) profile.deviceId = generateId('dev');
  if (!Array.isArray(profile.linkedDeviceIds) || !profile.linkedDeviceIds.length) {
    profile.linkedDeviceIds = [profile.deviceId];
  }
  if (!profile.repoSlug) profile.repoSlug = DEFAULT_CLOUD_REPO_SLUG;

  await persistProfile(profile);
  return { profile, inContainer, restoredFromNative };
}

export async function persistProfile(profile: UserProfile): Promise<UserProfile> {
  const clean: UserProfile = {
    ...profile,
    phoneEncrypted: profile.phone ? encryptPhoneForCloud(profile.phone) : profile.phoneEncrypted || '',
    updatedAt: Date.now(),
  };
  await kvSet(PROFILE_KEY, clean);

  const bridge = getNativeBridge();
  if (bridge?.saveProfile) {
    try {
      const nativeRole = clean.role === 'ADMIN' ? 'MASTER' : clean.role;
      bridge.saveProfile(
        JSON.stringify({
          profileId: clean.profileId,
          linkedDeviceIds: clean.linkedDeviceIds,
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
