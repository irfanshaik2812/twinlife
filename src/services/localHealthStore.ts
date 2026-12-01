import type {
  ExperimentRecord,
  ImportReport,
  NormalizedHealthRecord,
} from '../types/health';

export interface UserLocalDataset {
  userId: string;
  records: NormalizedHealthRecord[];
  importHistory: ImportReport[];
  experiments: ExperimentRecord[];
  updatedAt: string;
}

const DB_NAME = 'lifetwin_health_local_v1';
const STORE_NAME = 'user_datasets';
const DB_VERSION = 1;

const memoryFallback = new Map<string, UserLocalDataset>();

function openLocalDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'userId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadUserLocalDataset(userId: string): Promise<UserLocalDataset> {
  const empty: UserLocalDataset = {
    userId,
    records: [],
    importHistory: [],
    experiments: [],
    updatedAt: new Date().toISOString(),
  };

  const db = await openLocalDb();
  if (!db) {
    return memoryFallback.get(userId) || empty;
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(userId);
      req.onsuccess = () => {
        const result = req.result as UserLocalDataset | undefined;
        resolve(
          result
            ? {
                userId,
                records: Array.isArray(result.records) ? result.records : [],
                importHistory: Array.isArray(result.importHistory) ? result.importHistory : [],
                experiments: Array.isArray(result.experiments) ? result.experiments : [],
                updatedAt: result.updatedAt || new Date().toISOString(),
              }
            : empty,
        );
      };
      req.onerror = () => resolve(memoryFallback.get(userId) || empty);
    } catch {
      resolve(memoryFallback.get(userId) || empty);
    }
  });
}

export async function saveUserLocalDataset(dataset: UserLocalDataset): Promise<void> {
  const payload: UserLocalDataset = {
    ...dataset,
    updatedAt: new Date().toISOString(),
  };
  memoryFallback.set(dataset.userId, payload);

  const db = await openLocalDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(payload);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearUserLocalDataset(userId: string): Promise<void> {
  memoryFallback.delete(userId);
  const db = await openLocalDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(userId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function deduplicateHealthRecords(
  existing: NormalizedHealthRecord[],
  incoming: NormalizedHealthRecord[],
): {
  merged: NormalizedHealthRecord[];
  addedCount: number;
  duplicateCount: number;
} {
  const seen = new Set<string>();
  for (const r of existing) {
    seen.add(r.recordHash || `${r.metric}|${r.recordedAt}|${r.value}`);
  }

  const additions: NormalizedHealthRecord[] = [];
  let duplicateCount = 0;

  for (const r of incoming) {
    const key = r.recordHash || `${r.metric}|${r.recordedAt}|${r.value}`;
    if (seen.has(key)) {
      duplicateCount++;
      continue;
    }
    seen.add(key);
    additions.push(r);
  }

  const merged = [...existing, ...additions].sort((a, b) =>
    b.recordedAt.localeCompare(a.recordedAt),
  );

  return {
    merged,
    addedCount: additions.length,
    duplicateCount,
  };
}
