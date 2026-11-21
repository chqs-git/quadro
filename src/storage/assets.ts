import { readFile } from './files.ts';

export async function objectUrlOf(root: FileSystemDirectoryHandle, path: string): Promise<string | null> {
  const file = await readFile(root, path);

  return file ? URL.createObjectURL(file) : null;
}

export async function textOf(root: FileSystemDirectoryHandle, path: string): Promise<string | null> {
  return (await readFile(root, path))?.text() ?? null;
}

export async function bytesOf(root: FileSystemDirectoryHandle, path: string): Promise<ArrayBuffer | null> {
  return (await readFile(root, path))?.arrayBuffer() ?? null;
}
