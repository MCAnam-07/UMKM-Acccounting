"use client";

export interface OfflineMutationItem {
  id: string;
  endpoint: string;
  method: "POST" | "PUT" | "PATCH";
  payload: Record<string, unknown>;
  label: string;
  createdAt: string;
}

const DB_NAME = "umkm_accounting_pwa_db";
const DB_VERSION = 1;
const OUTBOX_STORE = "sync_outbox";
const CACHE_STORE = "read_cache";

function openPwaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB tidak tersedia pada lingkungan ini."));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(OUTBOX_STORE)) {
        db.createObjectStore(OUTBOX_STORE, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(CACHE_STORE)) {
        db.createObjectStore(CACHE_STORE, { keyPath: "key" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function cacheLocalSnapshot(key: string, data: unknown): Promise<void> {
  try {
    const db = await openPwaDb();
    const tx = db.transaction(CACHE_STORE, "readwrite");
    tx.objectStore(CACHE_STORE).put({ key, data, updatedAt: new Date().toISOString() });
    db.close();
  } catch {
    // Ignore storage quota issues gracefully
  }
}

export async function readCachedSnapshot<T>(key: string): Promise<T | null> {
  try {
    const db = await openPwaDb();
    return await new Promise<T | null>((resolve) => {
      const tx = db.transaction(CACHE_STORE, "readonly");
      const req = tx.objectStore(CACHE_STORE).get(key);
      req.onsuccess = () => {
        db.close();
        resolve(req.result ? (req.result.data as T) : null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    });
  } catch {
    return null;
  }
}

export async function enqueueOfflineMutation(
  item: Omit<OfflineMutationItem, "id" | "createdAt">,
): Promise<OfflineMutationItem> {
  const db = await openPwaDb();
  const id = crypto.randomUUID();
  const record: OfflineMutationItem = {
    ...item,
    id,
    payload: {
      ...item.payload,
      idempotencyKey: item.payload.idempotencyKey ?? id,
    },
    createdAt: new Date().toISOString(),
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(OUTBOX_STORE, "readwrite");
    tx.objectStore(OUTBOX_STORE).put(record);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });

  window.dispatchEvent(new CustomEvent("umkm-outbox-changed"));
  return record;
}

export async function listOfflineOutbox(): Promise<OfflineMutationItem[]> {
  try {
    const db = await openPwaDb();
    return await new Promise<OfflineMutationItem[]>((resolve) => {
      const tx = db.transaction(OUTBOX_STORE, "readonly");
      const req = tx.objectStore(OUTBOX_STORE).getAll();
      req.onsuccess = () => {
        db.close();
        const items = (req.result as OfflineMutationItem[]) ?? [];
        items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        resolve(items);
      };
      req.onerror = () => {
        db.close();
        resolve([]);
      };
    });
  } catch {
    return [];
  }
}

export async function flushOfflineOutbox(): Promise<{ synced: number; failed: number }> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { synced: 0, failed: 0 };
  }

  const queue = await listOfflineOutbox();
  if (queue.length === 0) return { synced: 0, failed: 0 };

  let synced = 0;
  let failed = 0;

  for (const item of queue) {
    try {
      const res = await fetch(item.endpoint, {
        method: item.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(item.payload),
      });

      if (res.ok || res.status === 409) {
        const db = await openPwaDb();
        await new Promise<void>((resolve) => {
          const tx = db.transaction(OUTBOX_STORE, "readwrite");
          tx.objectStore(OUTBOX_STORE).delete(item.id);
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
        });
        synced += 1;
      } else {
        failed += 1;
      }
    } catch {
      failed += 1;
      break;
    }
  }

  window.dispatchEvent(new CustomEvent("umkm-outbox-changed"));
  return { synced, failed };
}
