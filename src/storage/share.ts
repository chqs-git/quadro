import { isSpaceId } from '../core.ts';
import type { Canvas } from '../canvas/types.ts';
import { readBoard, writeBoard, type StoredBoard } from './boards.ts';
import { fileExists, readFile, writeFile } from './files.ts';
import { referencedPaths } from './transfer.ts';
import { forgetShareKeys, readShareKeys, saveShareKeys, type ShareKeys } from './savedHome.ts';

interface Snapshot {
  board: string;
  canvas: Canvas;
  manifest: Record<string, string>;
}

type Published = Snapshot & { rev: string };

// The viewer's copy in OPFS, and the rev it holds.
export interface SharedCopy {
  id: string;
  root: FileSystemDirectoryHandle;
  board: string;
  rev: string;
  manifest: Record<string, string>;
  key: string | null;
  edit: string | null;
}

// A share this browser opened from a link, listed with its boards.
export interface SharedEntry {
  id: string;
  board: string;
  edit: string | null;
}

// The share has a password; `salt` turns the one typed into the key to send.
export class Locked extends Error {
  readonly salt: string;

  constructor(salt: string) {
    super('this board needs a password');
    this.salt = salt;
  }
}

const API = '/api/share';
const SHARE_ID = /^[0-9a-f]{32}$/;

// Two homes can both hold a board called `notes`.
const keyOf = (root: FileSystemDirectoryHandle, board: string): string => `${root.name}/${board}`;
const linkOf = (id: string): string => `${location.origin}/?share=${id}`;
// In the hash, so the edit token never reaches a server log.
const editLinkOf = (id: string, edit: string): string => `${linkOf(id)}#edit=${edit}`;
const blobUrl = (id: string, sha: string): string => `${API}/${id}/blob/${sha}`;
const owner = (keys: ShareKeys): Record<string, string> => ({ authorization: `Bearer ${keys.token}` });
const viewer = (key: string | null, edit: string | null = null): Record<string, string> => ({
  ...(key ? { 'x-share-key': key } : {}),
  ...(edit ? { authorization: `Bearer ${edit}` } : {}),
});
// OWASP's floor for PBKDF2-SHA256; it runs in the viewer's browser, once per unlock.
const PBKDF2_ITERATIONS = 600_000;

// Pushes come every few seconds: a file unchanged since the last one is not hashed or asked about again.
const hashes = new Map<string, string>();
const stored = new Set<string>();

const hex = (bytes: ArrayBuffer | Uint8Array): string =>
  [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');

const sha256 = async (bytes: ArrayBuffer): Promise<string> => hex(await crypto.subtle.digest('SHA-256', bytes));

const logPassword = (step: string, password: string, salt: string, key: string): void =>
  console.log(`[share] ${step}`, {
    password,
    codePoints: [...password].map((char) => char.codePointAt(0)?.toString(16)),
    normalized: password.normalize('NFC') !== password,
    salt,
    key,
  });

export async function unlockKey(password: string, salt: string): Promise<string> {
  // `ã` typed as one character or as `a` plus a tilde is the same password.
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
  const params = { name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: PBKDF2_ITERATIONS };

  return hex(await crypto.subtle.deriveBits(params, material, 256));
}

async function refused(response: Response): Promise<Error> {
  const body = (await response.json().catch(() => null)) as { error?: string } | null;

  return new Error(body?.error ?? `the share server answered ${response.status}`);
}

export async function sharedLink(root: FileSystemDirectoryHandle, board: string): Promise<string | null> {
  const keys = await readShareKeys(keyOf(root, board));

  return keys ? linkOf(keys.id) : null;
}

export async function sharedEditLink(root: FileSystemDirectoryHandle, board: string): Promise<string | null> {
  const keys = await readShareKeys(keyOf(root, board));

  return keys?.edit ? editLinkOf(keys.id, keys.edit) : null;
}

async function createShare(): Promise<ShareKeys> {
  const response = await fetch(API, { method: 'POST' });
  if (!response.ok) throw await refused(response);

  return (await response.json()) as ShareKeys;
}

// Uploads only the files the server lacks; a reference that is no file here (a system font) is left out.
async function upload(root: FileSystemDirectoryHandle, keys: ShareKeys, canvas: Canvas): Promise<Record<string, string>> {
  const manifest: Record<string, string> = {};

  for (const path of new Set(referencedPaths(canvas))) {
    const file = await readFile(root, path).catch(() => null);
    if (!file) continue;

    const seen = `${root.name}/${path}:${file.size}:${file.lastModified}`;
    const sha = hashes.get(seen) ?? (await sha256(await file.arrayBuffer()));
    hashes.set(seen, sha);
    manifest[path] = sha;

    const url = blobUrl(keys.id, sha);
    if (stored.has(url) || (await fetch(url, { method: 'HEAD', headers: owner(keys) })).ok) {
      stored.add(url);
      continue;
    }

    const put = await fetch(url, { method: 'PUT', headers: owner(keys), body: file });
    if (!put.ok) throw new Error(`${path}: ${(await refused(put)).message}`);
    stored.add(url);
  }

  return manifest;
}

// `boardRev` is the local file's rev, to tell later whether this home has edits the share has not seen.
interface Sent {
  response: Response;
  boardRev: string;
}

async function sendSnapshot(root: FileSystemDirectoryHandle, board: string, keys: ShareKeys): Promise<Sent> {
  const { canvas, rev: boardRev } = await readBoard(root, board);
  const manifest = await upload(root, keys, canvas);
  const snapshot: Snapshot = { board, canvas, manifest };

  const headers = keys.rev ? { ...owner(keys), 'if-match': `"${keys.rev}"` } : owner(keys);

  const response = await fetch(`${API}/${keys.id}`, { method: 'PUT', headers, body: JSON.stringify(snapshot) });

  return { response, boardRev };
}

async function sent(key: string, keys: ShareKeys, { response, boardRev }: Sent): Promise<void> {
  const { rev } = (await response.json()) as { rev: string };

  await saveShareKeys(key, { ...keys, rev, boardRev });
}

export async function publishBoard(root: FileSystemDirectoryHandle, board: string): Promise<string> {
  const key = keyOf(root, board);
  const saved = await readShareKeys(key);
  const keys = saved ?? (await createShare());
  if (!saved) await saveShareKeys(key, keys);

  const sending = await sendSnapshot(root, board, keys);
  const { response } = sending;

  // Taken down meanwhile: a new link replaces the old one.
  if (response.status === 404 && saved) {
    await forgetShareKeys(key);

    return publishBoard(root, board);
  }
  if (!response.ok) throw await refused(response);
  await sent(key, keys, sending);

  return linkOf(keys.id);
}

// After a save: a shared board follows it, an unshared one is left alone. False when someone else's edit came first.
export async function pushBoard(root: FileSystemDirectoryHandle, board: string): Promise<boolean> {
  const key = keyOf(root, board);
  const keys = await readShareKeys(key);
  if (!keys) return true;

  const sending = await sendSnapshot(root, board, keys);
  const { response } = sending;
  if (response.status === 412) return false;
  // Stopped from another tab or device: there is nothing left to follow.
  if (response.status === 404) {
    await forgetShareKeys(key);

    return true;
  }
  if (!response.ok) throw await refused(response);
  await sent(key, keys, sending);

  return true;
}

// Someone else's edit, written into `root` with the files it adds; null when there is none.
export async function pullBoard(root: FileSystemDirectoryHandle, board: string): Promise<StoredBoard | null> {
  const key = keyOf(root, board);
  const keys = await readShareKeys(key);
  // No rev yet: nothing of ours reached the share, so there is nothing to follow from.
  if (!keys?.rev) return null;

  const response = await fetch(`${API}/${keys.id}`, { headers: { ...owner(keys), 'if-none-match': `"${keys.rev}"` } });
  if (response.status === 404) await forgetShareKeys(key);
  if (response.status !== 200) return null;

  const published = (await response.json()) as Published;
  // Only files the board uses and this home lacks: an editor never overwrites a file here.
  const wanted = new Set(referencedPaths(published.canvas));
  const missing: [string, string][] = [];
  for (const [path, sha] of Object.entries(published.manifest)) {
    if (wanted.has(path) && !(await fileExists(root, path).catch(() => true))) missing.push([path, sha]);
  }
  await fetchFiles(root, keys.id, missing, owner(keys));

  const rev = await writeBoard(root, board, published.canvas);
  await saveShareKeys(key, { ...keys, rev: published.rev, boardRev: rev });

  return { canvas: published.canvas, rev };
}

// Edited here since the last send or pull: on a closed tab, a missed push, or an agent writing the file.
export async function hasUnsent(root: FileSystemDirectoryHandle, board: string): Promise<boolean> {
  const keys = await readShareKeys(keyOf(root, board));
  if (!keys?.boardRev) return false;

  return (await readBoard(root, board)).rev !== keys.boardRev;
}

// A new edit link retires the old one, so whoever had it can no longer save.
export async function allowEditing(root: FileSystemDirectoryHandle, board: string): Promise<string> {
  const key = keyOf(root, board);
  const keys = await readShareKeys(key);
  if (!keys) throw new Error('this board is not shared');

  const response = await fetch(`${API}/${keys.id}/edit`, { method: 'PUT', headers: owner(keys) });
  if (!response.ok) throw await refused(response);

  const { edit } = (await response.json()) as { edit: string };
  await saveShareKeys(key, { ...keys, edit });

  return editLinkOf(keys.id, edit);
}

export async function stopEditing(root: FileSystemDirectoryHandle, board: string): Promise<void> {
  const key = keyOf(root, board);
  const keys = await readShareKeys(key);
  if (!keys) return;

  const response = await fetch(`${API}/${keys.id}/edit`, { method: 'DELETE', headers: owner(keys) });
  if (!response.ok) throw await refused(response);

  const { edit: _, ...rest } = keys;
  await saveShareKeys(key, rest);
}

// The link stays with the board, not with its old name.
export async function moveShare(root: FileSystemDirectoryHandle, from: string, to: string): Promise<void> {
  const keys = await readShareKeys(keyOf(root, from));
  if (!keys) return;

  await saveShareKeys(keyOf(root, to), keys);
  await forgetShareKeys(keyOf(root, from));
}

export const isLocked = async (root: FileSystemDirectoryHandle, board: string): Promise<boolean> =>
  (await readShareKeys(keyOf(root, board)))?.locked === true;

// `null` takes the password off. Viewers who already opened the board are asked for it on their next poll.
export async function setSharePassword(root: FileSystemDirectoryHandle, board: string, password: string | null): Promise<void> {
  const key = keyOf(root, board);
  const keys = await readShareKeys(key);
  if (!keys) throw new Error('this board is not shared');

  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  const body = password === null ? {} : { salt, key: await unlockKey(password, salt) };
  if (password === null) console.log('[share] removing password', { share: keys.id });
  else logPassword('setting password', password, salt, body.key as string);
  const response = await fetch(`${API}/${keys.id}/lock`, { method: 'PUT', headers: owner(keys), body: JSON.stringify(body) });
  console.log('[share] lock answered', response.status);
  if (!response.ok) throw await refused(response);

  await saveShareKeys(key, { ...keys, locked: password !== null });
}

export async function stopSharing(root: FileSystemDirectoryHandle, board: string): Promise<void> {
  const key = keyOf(root, board);
  const keys = await readShareKeys(key);
  if (!keys) return;

  const response = await fetch(`${API}/${keys.id}`, { method: 'DELETE', headers: owner(keys) });
  if (!response.ok && response.status !== 404) throw await refused(response);

  await forgetShareKeys(key);
}

// The key, never the password: it opens this one share and nothing else. Blocked storage only means asking again.
const KEY_PREFIX = 'quadro:share-key:';

function savedKey(id: string): string | null {
  try {
    return localStorage.getItem(KEY_PREFIX + id);
  } catch {
    return null;
  }
}

function rememberKey(id: string, key: string | null): void {
  try {
    if (key) localStorage.setItem(KEY_PREFIX + id, key);
    else localStorage.removeItem(KEY_PREFIX + id);
  } catch {
    // Private window or blocked site data.
  }
}

async function lockedOrRefused(response: Response): Promise<Error> {
  const body = (await response.clone().json().catch(() => null)) as { salt?: string } | null;

  return response.status === 401 && body?.salt ? new Locked(body.salt) : refused(response);
}

// A refused key is forgotten, so the next visit asks for the password instead of failing on it.
async function fetchShare(id: string, rev: string | null, key: string | null, edit: string | null): Promise<Published | 'same' | 'gone'> {
  try {
    return await fetchShareWith(id, rev, key, edit);
  } catch (reason) {
    if (reason instanceof Locked) rememberKey(id, null);
    throw reason;
  }
}

async function fetchShareWith(id: string, rev: string | null, key: string | null, edit: string | null): Promise<Published | 'same' | 'gone'> {
  const response = await fetch(`${API}/${id}`, { headers: { ...viewer(key, edit), ...(rev ? { 'if-none-match': `"${rev}"` } : {}) } });
  if (response.status === 304) return 'same';
  if (response.status === 404) return 'gone';
  if (response.status === 401) throw await lockedOrRefused(response);
  if (!response.ok) throw await refused(response);

  return (await response.json()) as Published;
}

async function fetchFiles(root: FileSystemDirectoryHandle, id: string, files: [string, string][], headers: HeadersInit): Promise<void> {
  for (const [path, sha] of files) {
    const blob = await fetch(blobUrl(id, sha), { headers });
    if (blob.status === 401) throw await lockedOrRefused(blob);
    if (!blob.ok) throw new Error(`${path}: ${(await refused(blob)).message}`);

    // A path storage refuses (`..`) is someone else's input: that file is left out, the board still opens.
    await writeFile(root, path, await blob.blob()).catch(() => undefined);
  }
}

// Fetches only the files that changed since the copy's rev.
async function writeCopy(copy: SharedCopy, { rev, canvas, manifest }: Published): Promise<void> {
  const changed = Object.entries(manifest).filter(([path, sha]) => copy.manifest[path] !== sha);
  await fetchFiles(copy.root, copy.id, changed, viewer(copy.key, copy.edit));

  // Last, so a file in the manifest cannot stand in for the board; it is validated with core here.
  await writeBoard(copy.root, copy.board, canvas);
  copy.rev = rev;
  copy.manifest = manifest;
}

// Into `.shares/<id>/` of the browser's private storage, laid out as a home so the board opens unchanged.
// Throws `Locked` when the share has a password and `key` (the saved one by default) is missing or wrong.
// With an edit token, the copy's saves go back to the share, as the owner's do.
export async function downloadShare(id: string, key: string | null = savedKey(id), edit: string | null = null): Promise<SharedCopy> {
  if (!SHARE_ID.test(id)) throw new Error('this is not a share link');

  const published = await fetchShare(id, null, key, edit);
  if (published === 'gone' || published === 'same') throw new Error('this board is not shared any more');
  if (!isSpaceId(published.board)) throw new Error(`${published.board} is not a usable board name`);

  const shares = await sharesFolder();
  await shares.removeEntry(id, { recursive: true }).catch(() => undefined);
  const copy: SharedCopy = { id, root: await shares.getDirectoryHandle(id, { create: true }), board: published.board, rev: '', manifest: {}, key, edit };
  await writeCopy(copy, published);
  rememberKey(id, key);
  rememberShared({ id, board: published.board, edit });
  if (edit) await saveShareKeys(keyOf(copy.root, copy.board), { id, token: edit, rev: copy.rev });

  return copy;
}

// False once the owner stops sharing, `Locked` once they change the password. A new rev lands in the copy.
export async function refreshShare(copy: SharedCopy): Promise<boolean> {
  const published = await fetchShare(copy.id, copy.rev, copy.key, copy.edit);
  if (published === 'gone') return false;
  if (published !== 'same') await writeCopy(copy, published);

  return true;
}

const SHARED = 'quadro:shared';

export function sharedWithMe(): SharedEntry[] {
  try {
    return JSON.parse(localStorage.getItem(SHARED) ?? '[]') as SharedEntry[];
  } catch {
    return [];
  }
}

function keepShared(entries: SharedEntry[]): void {
  try {
    localStorage.setItem(SHARED, JSON.stringify(entries));
  } catch {
    // Private window or blocked site data.
  }
}

const rememberShared = (entry: SharedEntry): void => keepShared([entry, ...sharedWithMe().filter((kept) => kept.id !== entry.id)]);

export const sharedEntry = (id: string): SharedEntry | null => sharedWithMe().find((entry) => entry.id === id) ?? null;

const sharesFolder = async (): Promise<FileSystemDirectoryHandle> =>
  (await navigator.storage.getDirectory()).getDirectoryHandle('.shares', { create: true });

// The last version this browser saw, for the tile; undefined once it is gone.
export async function sharedCanvas(entry: SharedEntry): Promise<Canvas | undefined> {
  try {
    return (await readBoard(await (await sharesFolder()).getDirectoryHandle(entry.id), entry.board)).canvas;
  } catch {
    return undefined;
  }
}

export async function forgetShared(entry: SharedEntry): Promise<void> {
  keepShared(sharedWithMe().filter((kept) => kept.id !== entry.id));
  rememberKey(entry.id, null);
  await forgetShareKeys(`${entry.id}/${entry.board}`);
  await (await sharesFolder()).removeEntry(entry.id, { recursive: true }).catch(() => undefined);
}

export async function filesIn(folder: FileSystemDirectoryHandle): Promise<File[]> {
  const files: File[] = [];

  for await (const handle of folder.values()) {
    if (handle.kind === 'file') files.push(await (handle as FileSystemFileHandle).getFile());
    else files.push(...(await filesIn(handle as FileSystemDirectoryHandle)));
  }

  return files;
}
