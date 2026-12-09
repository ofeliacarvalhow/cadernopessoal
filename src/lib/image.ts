"use client";

// Compressão no aparelho: 1600 px em WebP + miniatura.
// Redesenhar no canvas descarta todos os metadados (EXIF, localização).

export interface Compressed {
  full: Blob;
  thumb: Blob;
}

async function decode(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.decoding = "async";
      img.src = url;
      await img.decode();
      return img;
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }
}

function draw(src: ImageBitmap | HTMLImageElement, max: number): HTMLCanvasElement {
  const w = "naturalWidth" in src ? src.naturalWidth : src.width;
  const h = "naturalHeight" in src ? src.naturalHeight : src.height;
  const k = Math.min(1, max / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

const toBlob = (c: HTMLCanvasElement, type: string, q: number) =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Falha ao comprimir"))), type, q));

/** alguns navegadores (Safari) não geram WebP no canvas: o servidor converte */
async function ensureWebp(c: HTMLCanvasElement, q: number, authToken: string | null): Promise<Blob> {
  const b = await toBlob(c, "image/webp", q);
  if (b.type === "image/webp") return b;
  const jpeg = await toBlob(c, "image/jpeg", 0.9);
  const r = await fetch("/api/photos/webp", {
    method: "POST",
    headers: { "Content-Type": "image/jpeg", ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}) },
    body: jpeg,
  });
  if (!r.ok) throw new Error("Este navegador não gera WebP e o servidor não converteu.");
  return r.blob();
}

export async function compressImage(file: Blob, authToken: string | null, max = 1600, thumbMax = 480): Promise<Compressed> {
  const src = await decode(file);
  const full = await ensureWebp(draw(src, max), 0.82, authToken);
  const thumb = await ensureWebp(draw(src, thumbMax), 0.72, authToken);
  if ("close" in src) src.close();
  return { full, thumb };
}

/** data em que a foto foi tirada (EXIF), se houver */
export async function photoDate(file: File): Promise<Date | null> {
  try {
    const exifr = (await import("exifr")).default;
    const meta = await exifr.parse(file, ["DateTimeOriginal", "CreateDate"]);
    const d: Date | undefined = meta?.DateTimeOriginal ?? meta?.CreateDate;
    if (d instanceof Date && !isNaN(d.getTime())) return d;
  } catch {
    /* sem EXIF */
  }
  return file.lastModified ? new Date(file.lastModified) : null;
}
