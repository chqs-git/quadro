import { isImage, isSpaceId, nthName } from '../core.ts';
import type { Canvas } from '../canvas/types.ts';
import { readFile, writeFile, fileExists } from './files.ts';
import { boardFile, parseBoard, writeBoard } from './boards.ts';

export interface ImportReport {
  boards: string[];
  files: string[];
  errors: string[];
}

const FONT = /\.(ttf|otf|woff2?)$/i;

export const isFontFile = (name: string): boolean => FONT.test(name);

export function referencedPaths(canvas: Canvas): string[] {
  const theme = canvas.theme as { fonts?: unknown } | undefined;
  const fonts = Array.isArray(theme?.fonts) ? theme.fonts.filter((font): font is string => typeof font === 'string') : [];
  const files = canvas.nodes.map((node) => node.file).filter((file): file is string => typeof file === 'string');
  const data = Object.values((canvas.data as Record<string, unknown> | undefined) ?? {}).filter(
    (file): file is string => typeof file === 'string',
  );

  return [...fonts, ...files, ...data];
}

function destinationOf(name: string, referenced: string[]): string {
  const wanted = referenced.find((path) => path === name || path.endsWith(`/${name}`));
  if (wanted) return wanted;

  if (isImage(name)) return `images/${name}`;
  if (FONT.test(name)) return `fonts/${name}`;

  return name;
}

async function importBoard(root: FileSystemDirectoryHandle, file: File): Promise<{ id: string; canvas: Canvas }> {
  const stem = file.name.replace(/\.canvas$/, '');
  const { canvas } = parseBoard(await file.text(), file.name);

  for (let attempt = 0; ; attempt++) {
    const id = nthName(stem, attempt);
    if (!isSpaceId(id)) throw new Error(`${file.name} is not a usable name`);

    if (!(await fileExists(root, boardFile(id)))) {
      await writeBoard(root, id, canvas);

      return { id, canvas };
    }
  }
}

export async function importFiles(root: FileSystemDirectoryHandle, files: File[]): Promise<ImportReport> {
  const report: ImportReport = { boards: [], files: [], errors: [] };

  const boards = files.filter((file) => file.name.endsWith('.canvas'));
  const others = files.filter((file) => !file.name.endsWith('.canvas'));
  const referenced: string[] = [];

  for (const file of boards) {
    try {
      const { id, canvas } = await importBoard(root, file);
      report.boards.push(id);
      referenced.push(...referencedPaths(canvas));
    } catch (error) {
      report.errors.push((error as Error).message);
    }
  }

  for (const file of others) {
    try {
      const path = destinationOf(file.name, referenced);
      await writeFile(root, path, file);
      report.files.push(path);
    } catch (error) {
      report.errors.push(`${file.name}: ${(error as Error).message}`);
    }
  }

  return report;
}

export async function exportBoard(root: FileSystemDirectoryHandle, id: string): Promise<void> {
  const file = await readFile(root, boardFile(id));
  if (!file) throw new Error(`no board ${id}`);

  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = boardFile(id);

  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href));
}

// Into `images/` or `fonts/`, never over a file already there: `x.png` lands as `x-1.png` beside it.
export async function uploadFile(root: FileSystemDirectoryHandle, file: File): Promise<string> {
  const folder = isImage(file.name) ? 'images' : isFontFile(file.name) ? 'fonts' : null;
  if (!isSpaceId(file.name)) throw new Error(`${file.name} is not a usable name`);
  if (!folder) throw new Error(`${file.name} is neither an image nor a font`);

  for (let attempt = 0; ; attempt++) {
    const path = `${folder}/${nthName(file.name, attempt)}`;

    if (!(await fileExists(root, path))) {
      await writeFile(root, path, file);

      return path;
    }
  }
}
