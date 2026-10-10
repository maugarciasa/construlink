import "server-only";
import sharp from "sharp";

/** Next to the original, inside the `<owner>/<expense>/` folder the storage policies already check. */
export const thumbnailPath = (storagePath: string) => `${storagePath}.thumb.webp`;

/**
 * Small WebP for the gallery tiles (200px square, object-cover): short side 400px covers a 2x screen.
 * Null for PDFs and unreadable images: the gallery then falls back to the original.
 */
export async function makeThumbnail(bytes: Uint8Array, mimeType: string): Promise<Buffer | null> {
  if (!mimeType.startsWith("image/")) return null;
  try {
    // rotate() applies the EXIF orientation before the metadata is dropped
    return await sharp(bytes).rotate().resize(400, 400, { fit: "outside", withoutEnlargement: true }).webp({ quality: 70 }).toBuffer();
  } catch {
    return null;
  }
}
