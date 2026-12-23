import { readSavedHome, saveHome } from './savedHome.ts';
import { copyTree } from './files.ts';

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

  // A first visit starts on a board in the browser; the board offers a folder from there.
  if (saved === 'browser' || !saved) return { state: 'open', home: await openBrowserStorage() };
  if (saved === 'unchosen') return { state: 'choose' };

  if ((await saved.queryPermission(READ_WRITE)) === 'granted') {
    return { state: 'open', home: { kind: 'folder', root: saved } };
  }

  return { state: 'reconnect', folder: saved };
}

async function chooseFolder(): Promise<Home> {
  if (!window.showDirectoryPicker) throw new Error('this browser cannot open a folder');

  return { kind: 'folder', root: await window.showDirectoryPicker({ id: 'quadro', ...READ_WRITE }) };
}

export async function pickFolder(): Promise<Home> {
  const home = await chooseFolder();
  await saveHome(home.root);

  return home;
}

// A folder the browser's boards were copied into becomes home only once the user switches to it.
export const adoptFolder = (home: Home): Promise<void> => saveHome(home.root);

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

export const leaveHome = (): Promise<void> => saveHome('unchosen');

// The browser's boards and files copied into a folder the user picks, which becomes home. The browser keeps its copy.
export async function moveToFolder(from: Home): Promise<{ home: Home; kept: string[] }> {
  const home = await chooseFolder();

  return { home, kept: await copyTree(from.root, home.root) };
}
