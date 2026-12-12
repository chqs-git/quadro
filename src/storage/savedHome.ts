export type SavedHome = FileSystemDirectoryHandle | 'browser';

const DATABASE = 'quadro';
const HANDLES = 'handles';
const SHARES = 'shares';
const KEY = 'root';

export interface ShareKeys {
  id: string;
  token: string;
  locked?: boolean;
  // The last rev this browser sent or took in: a newer one on the share is someone else's edit.
  rev?: string;
  // The local file's rev at that same moment.
  boardRev?: string;
  // The owner's edit link token, kept to show the link again.
  edit?: string;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 2);

    request.onupgradeneeded = () => {
      for (const store of [HANDLES, SHARES]) {
        if (!request.result.objectStoreNames.contains(store)) request.result.createObjectStore(store);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function inStore<T>(name: string, mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest): Promise<T> {
  const database = await openDatabase();
  const request = run(database.transaction(name, mode).objectStore(name));

  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result as T);
    request.onerror = () => reject(request.error);
  });
}

export const readSavedHome = async (): Promise<SavedHome | null> =>
  (await inStore<SavedHome | undefined>(HANDLES, 'readonly', (store) => store.get(KEY))) ?? null;

export async function saveHome(home: SavedHome): Promise<void> {
  await inStore(HANDLES, 'readwrite', (store) => store.put(home, KEY));
}

export async function forgetHome(): Promise<void> {
  await inStore(HANDLES, 'readwrite', (store) => store.delete(KEY));
}

export const readShareKeys = async (board: string): Promise<ShareKeys | null> =>
  (await inStore<ShareKeys | undefined>(SHARES, 'readonly', (store) => store.get(board))) ?? null;

export async function saveShareKeys(board: string, keys: ShareKeys): Promise<void> {
  await inStore(SHARES, 'readwrite', (store) => store.put(keys, board));
}

export async function forgetShareKeys(board: string): Promise<void> {
  await inStore(SHARES, 'readwrite', (store) => store.delete(board));
}
