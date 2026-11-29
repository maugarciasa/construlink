import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { MAX_RECEIPT_FILES, MAX_REQUEST_PHOTO_BYTES } from "@/modules/shared/receipt-limits";
import { ACCEPTED_IMAGE_TYPES, shrinkPhoto } from "./shrink-photo";

export function photosError(files: File[]) {
  if (files.length > MAX_RECEIPT_FILES) return `Escolha no máximo ${MAX_RECEIPT_FILES} fotos.`;
  if (files.reduce((sum, file) => sum + file.size, 0) > MAX_REQUEST_PHOTO_BYTES) return "As fotos juntas passam de 15 MiB. Escolha menos fotos.";
  return "";
}

function unconvertibleImageError(files: File[]) {
  if (files.some((file) => file.type.startsWith("image/") && !ACCEPTED_IMAGE_TYPES.has(file.type))) {
    return "Formato de imagem não suportado neste aparelho. Use JPEG, PNG, WebP ou PDF.";
  }
  return "";
}

function assignInputFiles(input: HTMLInputElement, files: File[]) {
  const transfer = new DataTransfer();
  for (const file of files) transfer.items.add(file);
  input.files = transfer.files;
}

function revokeUrls(urls: string[]) {
  if (typeof URL === "undefined" || typeof URL.revokeObjectURL !== "function") return;
  for (const url of urls) if (url) URL.revokeObjectURL(url);
}

function makePreviewUrls(files: File[]): string[] {
  if (typeof URL === "undefined" || typeof URL.createObjectURL !== "function") return files.map(() => "");
  return files.map((file) => (file.type.startsWith("image/") ? URL.createObjectURL(file) : ""));
}

/** Photo picker: names & blob previews for UI, count/size/conversion errors, individual removal, and non-destructive camera append. */
export function useReceiptPhotos(onReady: () => void) {
  const [fileNames, setFileNames] = useState<string[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [photoError, setPhotoError] = useState("");
  const [preparingPhotos, setPreparingPhotos] = useState(false);
  const pick = useRef(0);
  const previewUrlsRef = useRef<string[]>([]);
  // Shrinking is async: call the latest onReady, so the reading sees fields typed meanwhile.
  const ready = useRef(onReady);
  useEffect(() => {
    ready.current = onReady;
  });
  useEffect(() => () => revokeUrls(previewUrlsRef.current), []);

  function syncSelection(files: File[]) {
    revokeUrls(previewUrlsRef.current);
    const nextUrls = makePreviewUrls(files);
    previewUrlsRef.current = nextUrls;
    setFileNames(files.map((file) => file.name));
    setPreviews(nextUrls);
  }

  async function finalizeFiles(picked: File[], existing: File[], input: HTMLInputElement | null, replaceInput: boolean) {
    const combinedPreview = [...existing, ...picked];
    const current = ++pick.current;
    syncSelection(combinedPreview);
    setPhotoError("");
    if (input && replaceInput) assignInputFiles(input, combinedPreview);
    if (combinedPreview.length > MAX_RECEIPT_FILES) {
      setPreparingPhotos(false);
      setPhotoError(photosError(combinedPreview));
      return;
    }
    if (!picked.length) {
      setPreparingPhotos(false);
      return;
    }
    setPreparingPhotos(true);
    // Shrink only newly selected files so previously compressed attachments keep exact object identity.
    const processedNew = await Promise.all(picked.map(shrinkPhoto));
    if (current !== pick.current) return;
    const finalFiles = [...existing, ...processedNew];
    if (input && (replaceInput || processedNew.some((photo, index) => photo !== picked[index]))) {
      assignInputFiles(input, finalFiles);
    }
    syncSelection(finalFiles);
    setPreparingPhotos(false);
    const error = photosError(finalFiles) || unconvertibleImageError(finalFiles);
    setPhotoError(error);
    if (!error && finalFiles.length) ready.current();
  }

  function onPick(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    return finalizeFiles(Array.from(input.files ?? []), [], input, false);
  }

  function appendFiles(captured: File[], input: HTMLInputElement | null) {
    if (!input || !captured.length) return;
    const base = photoError ? [] : Array.from(input.files ?? []);
    return finalizeFiles(captured, base, input, true);
  }

  function removeAt(index: number, input: HTMLInputElement | null) {
    if (!input) return;
    const next = Array.from(input.files ?? []).filter((_, i) => i !== index);
    assignInputFiles(input, next);
    pick.current += 1;
    setPreparingPhotos(false);
    syncSelection(next);
    setPhotoError(photosError(next) || unconvertibleImageError(next));
  }

  function clear() {
    pick.current += 1;
    setPreparingPhotos(false);
    syncSelection([]);
    setPhotoError("");
  }

  return { fileNames, previews, photoError, preparingPhotos, onPick, appendFiles, removeAt, clear };
}
