/** Long side of an uploaded receipt photo: enough for the AI reading and for zooming into the printed text. */
const MAX_SIDE = 2048;
const JPEG_QUALITY = 0.85;
/** Smaller files go as they are: shrinking them gains little and costs sharpness. */
const SHRINK_FROM_BYTES = 1024 * 1024;
/** Formats accepted directly by upload/scan routes without browser conversion. */
export const ACCEPTED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export function fitWithin(width: number, height: number, max = MAX_SIDE) {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/**
 * Re-encodes big photos (or mobile formats like HEIC/HEIF outside the server allowlist) as JPEG with at most
 * MAX_SIDE px on the long side. PDFs, small accepted images and any browser decode failure keep the original.
 */
export async function shrinkPhoto(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  const mustConvert = !ACCEPTED_IMAGE_TYPES.has(file.type);
  if (!mustConvert && file.size < SHRINK_FROM_BYTES) return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    let canvas: HTMLCanvasElement;
    try {
      const { width, height } = fitWithin(bitmap.width, bitmap.height);
      canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) return file;
      // JPEG has no alpha: a transparent PNG would turn black without a background.
      context.fillStyle = "#fff";
      context.fillRect(0, 0, width, height);
      context.drawImage(bitmap, 0, 0, width, height);
    } finally {
      bitmap.close();
    }
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
    if (!blob || (!mustConvert && blob.size >= file.size)) return file;
    return new File([blob], `${file.name.replace(/\.[^.]+$/, "")}.jpg`, { type: "image/jpeg", lastModified: file.lastModified });
  } catch {
    return file;
  }
}
