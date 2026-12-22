/**
 * lib/pictures.ts — a pasted or dropped picture made ready to send to an
 * agent: a format they all read, no larger than they make use of. Browser only.
 */
import type { AgentImage } from './agent-answer.ts';

export const MAX_PICTURES = 8;
/** Models scale a longer side down to less than this, and small print is still sharp at it. */
const MAX_EDGE = 2000;
const MAX_BYTES = 3_500_000;
const SENT_AS_IS = ['image/png', 'image/jpeg', 'image/webp'];

export const isPicture = (f: { type: string }): boolean => f.type.startsWith('image/');

export const pictureUrl = (i: AgentImage): string => `data:${i.mimeType};base64,${i.data}`;

/** The width and height to send, at most `MAX_EDGE` on the longer side. */
export function fitted(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

function base64Of(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',', 2)[1] ?? '');
    reader.onerror = () => reject(reader.error ?? new Error("The picture couldn't be read."));
    reader.readAsDataURL(blob);
  });
}

export async function readPicture(file: Blob): Promise<AgentImage> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("That picture couldn't be read. Try a PNG or JPEG.");
  }
  const size = fitted(bitmap.width, bitmap.height);
  if (size.width === bitmap.width && file.size <= MAX_BYTES && SENT_AS_IS.includes(file.type)) {
    bitmap.close();
    return { mimeType: file.type, data: await base64Of(file) };
  }
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error("The picture couldn't be made smaller.");
  // JPEG has no transparency: what was clear would turn black.
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, size.width, size.height);
  ctx.drawImage(bitmap, 0, 0, size.width, size.height);
  bitmap.close();
  const made = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.92));
  if (!made) throw new Error("The picture couldn't be made smaller.");
  return { mimeType: made.type, data: await base64Of(made) };
}
