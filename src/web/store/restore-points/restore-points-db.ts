import {
  MAX_RESTORE_POINTS,
  RestorePoint,
  pointsToDrop,
} from "@store/restore-points/restore-points";

/**
 * Restore points live in this browser, in a database of their own, so they never touch the CV
 * data itself (the `data/` folder or the main browser database). "Delete all my data" removes it.
 */
const DB_NAME = "squeezy-cv-restore-points";
const STORE = "points";

function done<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE, { keyPath: "id" });
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => Promise<T>
): Promise<T> {
  const database = await open();
  try {
    return await run(database.transaction(STORE, mode).objectStore(STORE));
  } finally {
    database.close();
  }
}

/** Every restore point, newest first */
export async function loadRestorePoints(): Promise<RestorePoint[]> {
  const points = await withStore("readonly", (store) =>
    done(store.getAll() as IDBRequest<RestorePoint[]>)
  );
  return points.sort((a, b) => b.at - a.at);
}

/** Keeps `point` and throws away the oldest automatic ones when there are too many */
export async function addRestorePoint(point: RestorePoint): Promise<void> {
  await withStore("readwrite", (store) => done(store.put(point)));
  const all = await loadRestorePoints();
  if (all.length > MAX_RESTORE_POINTS) {
    const drop = pointsToDrop(all);
    await withStore("readwrite", async (store) => {
      for (const old of drop) {
        await done(store.delete(old.id));
      }
    });
  }
}

/** Deletes the restore points with these ids */
export async function removeRestorePoints(ids: string[]): Promise<void> {
  await withStore("readwrite", async (store) => {
    for (const id of ids) {
      await done(store.delete(id));
    }
  });
}

/** Removes the whole database (used by "Delete all my data") */
export function deleteRestorePoints(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      resolve();
      return;
    }
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    // another tab holds it open: it closes itself on `versionchange`, so wait for that
  });
}
