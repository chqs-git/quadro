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

const API = '/api/share';
const SHARE_ID = /^[0-9a-f]{32}$/;

// Two homes can both hold a board called `notes`.
const keyOf = (root: FileSystemDirectoryHandle, board: string): string => `${root.name}/${board}`;
const linkOf = (id: string): string => `${location.origin}/?share=${id}`;
const blobUrl = (id: string, sha: string): string => `${API}/${id}/blob/${sha}`;
const owner = (keys: ShareKeys): HeadersInit => ({ authorization: `Bearer ${keys.token}` });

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

    const sha = await sha256(await file.arrayBuffer());
    manifest[path] = sha;

    if ((await fetch(blobUrl(keys.id, sha), { method: 'HEAD', headers: owner(keys) })).ok) continue;

    const put = await fetch(blobUrl(keys.id, sha), { method: 'PUT', headers: owner(keys), body: file });
    if (!put.ok) throw new Error(`${path}: ${(await refused(put)).message}`);
  }

  return manifest;
}

export async function publishBoard(root: FileSystemDirectoryHandle, board: string): Promise<string> {
  const key = keyOf(root, board);
  const saved = await readShareKeys(key);
  const keys = saved ?? (await createShare());
  if (!saved) await saveShareKeys(key, keys);

  const { canvas } = await readBoard(root, board);
  const manifest = await upload(root, keys, canvas);
  const snapshot: Snapshot = { board, canvas, manifest };
  const response = await fetch(`${API}/${keys.id}`, { method: 'PUT', headers: owner(keys), body: JSON.stringify(snapshot) });

  // Taken down meanwhile: a new link replaces the old one.
  if (response.status === 404 && saved) {
    await forgetShareKeys(key);

    return publishBoard(root, board);
  }
  if (!response.ok) throw await refused(response);

  return linkOf(keys.id);
}

export async function stopSharing(root: FileSystemDirectoryHandle, board: string): Promise<void> {
  const key = keyOf(root, board);
  const keys = await readShareKeys(key);
  if (!keys) return;

  const response = await fetch(`${API}/${keys.id}`, { method: 'DELETE', headers: owner(keys) });
  if (!response.ok && response.status !== 404) throw await refused(response);

  await forgetShareKeys(key);
}

// Into `.shares/<id>/` of the browser's private storage, laid out as a home so the board opens unchanged.
export async function downloadShare(id: string): Promise<{ root: FileSystemDirectoryHandle; board: string }> {
  if (!SHARE_ID.test(id)) throw new Error('this is not a share link');

  const response = await fetch(`${API}/${id}`);
  if (response.status === 404) throw new Error('this board is not shared any more');
  if (!response.ok) throw await refused(response);

  const { board, canvas, manifest } = (await response.json()) as Snapshot;
  if (!isSpaceId(board)) throw new Error(`${board} is not a usable board name`);

  const shares = await (await navigator.storage.getDirectory()).getDirectoryHandle('.shares', { create: true });
  await shares.removeEntry(id, { recursive: true }).catch(() => undefined);
  const root = await shares.getDirectoryHandle(id, { create: true });

  for (const [path, sha] of Object.entries(manifest)) {
    const blob = await fetch(blobUrl(id, sha));
    if (!blob.ok) throw new Error(`${path}: ${(await refused(blob)).message}`);

    // A path OPFS refuses (`..`) is someone else's input: that file is left out, the board still opens.
    await writeFile(root, path, await blob.blob()).catch(() => undefined);
  }

  // Last, so a file in the manifest cannot stand in for the board; it is validated with core here.
  await writeBoard(root, board, canvas);

  return { root, board };
}

export async function filesIn(folder: FileSystemDirectoryHandle): Promise<File[]> {
  const files: File[] = [];

  for await (const handle of folder.values()) {
    if (handle.kind === 'file') files.push(await (handle as FileSystemFileHandle).getFile());
    else files.push(...(await filesIn(handle as FileSystemDirectoryHandle)));
  }

  return files;
}
