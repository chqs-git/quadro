import { readSavedHome, saveHome, forgetHome } from './savedHome.ts';

export type HomeKind = 'folder' | 'browser';

export interface Home {
  kind: HomeKind;
  root: FileSystemDirectoryHandle;
}

export type Restored =
  | { state: 'open'; home: Home }
  | { state: 'reconnect'; folder: FileSystemDirectoryHandle }
  | { state: 'choose' };

const READ_WRITE = { mode: 'readwrite' } as const;

export const canPickFolder = (): boolean => typeof window.showDirectoryPicker === 'function';

export async function restoreHome(): Promise<Restored> {
  const saved = await readSavedHome().catch(() => null);

  if (saved === 'browser') return { state: 'open', home: await openBrowserStorage() };
  if (!saved) return { state: 'choose' };

  if ((await saved.queryPermission(READ_WRITE)) === 'granted') {
    return { state: 'open', home: { kind: 'folder', root: saved } };
  }

  return { state: 'reconnect', folder: saved };
}

export async function pickFolder(): Promise<Home> {
  if (!window.showDirectoryPicker) throw new Error('this browser cannot open a folder');

  const root = await window.showDirectoryPicker({ id: 'quadro', ...READ_WRITE });
  await saveHome(root);

  return { kind: 'folder', root };
}

export async function reconnectFolder(folder: FileSystemDirectoryHandle): Promise<Home> {
  if ((await folder.requestPermission(READ_WRITE)) !== 'granted') throw new Error('permission was not granted');

  return { kind: 'folder', root: folder };
}

export async function openBrowserStorage(): Promise<Home> {
  await navigator.storage.persist?.();
  const root = await navigator.storage.getDirectory();
  await saveHome('browser').catch(() => undefined);

  return { kind: 'browser', root };
}

export const leaveHome = (): Promise<void> => forgetHome();
