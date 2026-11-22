import { isSpaceId } from '../core.ts';
import type { Canvas } from '../canvas/types.ts';
import { readBoard, writeBoard } from './boards.ts';
import { readFile, writeFile } from './files.ts';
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
}

const API = '/api/share';
const SHARE_ID = /^[0-9a-f]{32}$/;

// Two homes can both hold a board called `notes`.
const keyOf = (root: FileSystemDirectoryHandle, board: string): string => `${root.name}/${board}`;
const linkOf = (id: string): string => `${location.origin}/?share=${id}`;
const blobUrl = (id: string, sha: string): string => `${API}/${id}/blob/${sha}`;
const owner = (keys: ShareKeys): HeadersInit => ({ authorization: `Bearer ${keys.token}` });

// Pushes come every few seconds: a file unchanged since the last one is not hashed or asked about again.
const hashes = new Map<string, string>();
const stored = new Set<string>();

async function sha256(bytes: ArrayBuffer): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));

  return [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function refused(response: Response): Promise<Error> {
  const body = (await response.json().catch(() => null)) as { error?: string } | null;

  return new Error(body?.error ?? `the share server answered ${response.status}`);
}

export async function sharedLink(root: FileSystemDirectoryHandle, board: string): Promise<string | null> {
  const keys = await readShareKeys(keyOf(root, board));

  return keys ? linkOf(keys.id) : null;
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

async function sendSnapshot(root: FileSystemDirectoryHandle, board: string, keys: ShareKeys): Promise<Response> {
  const { canvas } = await readBoard(root, board);
  const manifest = await upload(root, keys, canvas);
  const snapshot: Snapshot = { board, canvas, manifest };

  return fetch(`${API}/${keys.id}`, { method: 'PUT', headers: owner(keys), body: JSON.stringify(snapshot) });
}

export async function publishBoard(root: FileSystemDirectoryHandle, board: string): Promise<string> {
  const key = keyOf(root, board);
  const saved = await readShareKeys(key);
  const keys = saved ?? (await createShare());
  if (!saved) await saveShareKeys(key, keys);

  const response = await sendSnapshot(root, board, keys);

  // Taken down meanwhile: a new link replaces the old one.
  if (response.status === 404 && saved) {
    await forgetShareKeys(key);

    return publishBoard(root, board);
  }
  if (!response.ok) throw await refused(response);

  return linkOf(keys.id);
}

// After a save: a shared board follows it, an unshared one is left alone.
export async function pushBoard(root: FileSystemDirectoryHandle, board: string): Promise<void> {
  const key = keyOf(root, board);
  const keys = await readShareKeys(key);
  if (!keys) return;

  const response = await sendSnapshot(root, board, keys);
  // Stopped from another tab or device: there is nothing left to follow.
  if (response.status === 404) return forgetShareKeys(key);
  if (!response.ok) throw await refused(response);
}

// The link stays with the board, not with its old name.
export async function moveShare(root: FileSystemDirectoryHandle, from: string, to: string): Promise<void> {
  const keys = await readShareKeys(keyOf(root, from));
  if (!keys) return;

  await saveShareKeys(keyOf(root, to), keys);
  await forgetShareKeys(keyOf(root, from));
}

export async function stopSharing(root: FileSystemDirectoryHandle, board: string): Promise<void> {
  const key = keyOf(root, board);
  const keys = await readShareKeys(key);
  if (!keys) return;

  const response = await fetch(`${API}/${keys.id}`, { method: 'DELETE', headers: owner(keys) });
  if (!response.ok && response.status !== 404) throw await refused(response);

  await forgetShareKeys(key);
}

async function fetchShare(id: string, rev: string | null): Promise<Published | 'same' | 'gone'> {
  const response = await fetch(`${API}/${id}`, rev ? { headers: { 'if-none-match': `"${rev}"` } } : {});
  if (response.status === 304) return 'same';
  if (response.status === 404) return 'gone';
  if (!response.ok) throw await refused(response);

  return (await response.json()) as Published;
}

// Fetches only the files that changed since the copy's rev.
async function writeCopy(copy: SharedCopy, { rev, canvas, manifest }: Published): Promise<void> {
  for (const [path, sha] of Object.entries(manifest)) {
    if (copy.manifest[path] === sha) continue;

    const blob = await fetch(blobUrl(copy.id, sha));
    if (!blob.ok) throw new Error(`${path}: ${(await refused(blob)).message}`);

    // A path OPFS refuses (`..`) is someone else's input: that file is left out, the board still opens.
    await writeFile(copy.root, path, await blob.blob()).catch(() => undefined);
  }

  // Last, so a file in the manifest cannot stand in for the board; it is validated with core here.
  await writeBoard(copy.root, copy.board, canvas);
  copy.rev = rev;
  copy.manifest = manifest;
}

// Into `.shares/<id>/` of the browser's private storage, laid out as a home so the board opens unchanged.
export async function downloadShare(id: string): Promise<SharedCopy> {
  if (!SHARE_ID.test(id)) throw new Error('this is not a share link');

  const published = await fetchShare(id, null);
  if (published === 'gone' || published === 'same') throw new Error('this board is not shared any more');
  if (!isSpaceId(published.board)) throw new Error(`${published.board} is not a usable board name`);

  const shares = await (await navigator.storage.getDirectory()).getDirectoryHandle('.shares', { create: true });
  await shares.removeEntry(id, { recursive: true }).catch(() => undefined);
  const copy: SharedCopy = { id, root: await shares.getDirectoryHandle(id, { create: true }), board: published.board, rev: '', manifest: {} };
  await writeCopy(copy, published);

  return copy;
}

// False once the owner stops sharing. A new rev lands in the copy, where the open board's watcher picks it up.
export async function refreshShare(copy: SharedCopy): Promise<boolean> {
  const published = await fetchShare(copy.id, copy.rev);
  if (published === 'gone') return false;
  if (published !== 'same') await writeCopy(copy, published);

  return true;
}

export async function filesIn(folder: FileSystemDirectoryHandle): Promise<File[]> {
  const files: File[] = [];

  for await (const handle of folder.values()) {
    if (handle.kind === 'file') files.push(await (handle as FileSystemFileHandle).getFile());
    else files.push(...(await filesIn(handle as FileSystemDirectoryHandle)));
  }

  return files;
}
