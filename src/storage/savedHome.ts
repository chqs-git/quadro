export type SavedHome = FileSystemDirectoryHandle | 'browser';

const DATABASE = 'quadro';
const STORE = 'handles';
const KEY = 'root';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);

    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function inStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest): Promise<T> {
  const database = await openDatabase();
  const request = run(database.transaction(STORE, mode).objectStore(STORE));

  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result as T);
    request.onerror = () => reject(request.error);
  });
}

export const readSavedHome = async (): Promise<SavedHome | null> =>
  (await inStore<SavedHome | undefined>('readonly', (store) => store.get(KEY))) ?? null;

export async function saveHome(home: SavedHome): Promise<void> {
  await inStore('readwrite', (store) => store.put(home, KEY));
}

export async function forgetHome(): Promise<void> {
  await inStore('readwrite', (store) => store.delete(KEY));
}
