const DROP_SIZE = { width: 320, height: 240 };
export const CAPTION_SIZE = { width: 320, height: 60 };

// An image keeps its ratio inside the box and is never blown up past its own pixels.
export function fitted(size: { width: number; height: number } | null): { width: number; height: number } {
  if (!size || size.width <= 0 || size.height <= 0) return DROP_SIZE;

  const scale = Math.min(1, DROP_SIZE.width / size.width, DROP_SIZE.height / size.height);

  return { width: Math.round(size.width * scale), height: Math.round(size.height * scale) };
}

export async function imageSize(file: Blob): Promise<{ width: number; height: number } | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();

    return size;
  } catch {
    return null;
  }
}

// The filename is the only alt text a drop can know, so it is a starting point to retype.
export const caption = (file: string): string =>
  `## ${(file.split('/').at(-1) ?? file).replace(/\.[^.]*$/, '').replace(/[-_]/g, ' ')}`;
