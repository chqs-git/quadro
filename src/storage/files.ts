const isNotFound = (error: unknown): boolean => error instanceof DOMException && error.name === 'NotFoundError';

function splitPath(path: string): { folders: string[]; name: string } {
  const parts = path.split('/').filter((part) => part.length > 0);

  return { folders: parts.slice(0, -1), name: parts.at(-1) ?? '' };
}

async function folderAt(
  root: FileSystemDirectoryHandle,
  folders: string[],
  create: boolean,
): Promise<FileSystemDirectoryHandle | null> {
  let folder = root;

  for (const name of folders) {
    try {
      folder = await folder.getDirectoryHandle(name, { create });
    } catch (error) {
      if (isNotFound(error)) return null;

      throw error;
    }
  }

  return folder;
}

export async function readFile(root: FileSystemDirectoryHandle, path: string): Promise<File | null> {
  const { folders, name } = splitPath(path);
  const folder = await folderAt(root, folders, false);
  if (!folder) return null;

  try {
    return await (await folder.getFileHandle(name)).getFile();
  } catch (error) {
    if (isNotFound(error)) return null;

    throw error;
  }
}

export async function fileExists(root: FileSystemDirectoryHandle, path: string): Promise<boolean> {
  return (await readFile(root, path)) !== null;
}

export async function writeFile(root: FileSystemDirectoryHandle, path: string, data: string | Blob): Promise<void> {
  const { folders, name } = splitPath(path);
  const folder = await folderAt(root, folders, true);
  if (!folder) throw new Error(`cannot create the folder for ${path}`);

  const writable = await (await folder.getFileHandle(name, { create: true })).createWritable();
  await writable.write(data);
  await writable.close();
}

export async function listFileNames(folder: FileSystemDirectoryHandle): Promise<string[]> {
  const names: string[] = [];

  for await (const [name, handle] of folder.entries()) {
    if (handle.kind === 'file') names.push(name);
  }

  return names.sort();
}

export async function removeFile(root: FileSystemDirectoryHandle, path: string): Promise<void> {
  const { folders, name } = splitPath(path);
  const folder = await folderAt(root, folders, false);

  await folder?.removeEntry(name);
}

// Every file under `from` into `to`, folders and all. A file `to` already has is kept and named in the result.
export async function copyTree(from: FileSystemDirectoryHandle, to: FileSystemDirectoryHandle, prefix = ''): Promise<string[]> {
  const kept: string[] = [];

  for await (const [name, handle] of from.entries()) {
    const path = `${prefix}${name}`;

    if (handle.kind === 'directory') kept.push(...(await copyTree(handle as FileSystemDirectoryHandle, await to.getDirectoryHandle(name, { create: true }), `${path}/`)));
    else if (await fileExists(to, name)) kept.push(path);
    else await writeFile(to, name, await (handle as FileSystemFileHandle).getFile());
  }

  return kept;
}
