import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { MAX_RECEIPT_FILES, MAX_REQUEST_PHOTO_BYTES } from "@/modules/shared/receipt-limits";
import { shrinkPhoto } from "./shrink-photo";

export function photosError(files: File[]) {
  if (files.length > MAX_RECEIPT_FILES) return `Escolha no máximo ${MAX_RECEIPT_FILES} fotos.`;
  if (files.reduce((sum, file) => sum + file.size, 0) > MAX_REQUEST_PHOTO_BYTES) return "As fotos juntas passam de 15 MiB. Escolha menos fotos.";
  return "";
}

function assignInputFiles(input: HTMLInputElement, files: File[]) {
  const transfer = new DataTransfer();
  for (const file of files) transfer.items.add(file);
  input.files = transfer.files;
}

/** Photo picker: names for the label, the count/size error, individual removal, and the shrinking in between. */
export function useReceiptPhotos(onReady: () => void) {
  const [fileNames, setFileNames] = useState<string[]>([]);
  const [photoError, setPhotoError] = useState("");
  const [preparingPhotos, setPreparingPhotos] = useState(false);
  const pick = useRef(0);
  // Shrinking is async: call the latest onReady, so the reading sees fields typed meanwhile.
  const ready = useRef(onReady);
  useEffect(() => {
    ready.current = onReady;
  });

  async function processFiles(picked: File[], input: HTMLInputElement | null, replaceInput = false) {
    const current = ++pick.current;
    setFileNames(picked.map((file) => file.name));
    setPhotoError("");
    if (input && replaceInput) assignInputFiles(input, picked);
    if (picked.length > MAX_RECEIPT_FILES) {
      setPreparingPhotos(false);
      setPhotoError(photosError(picked));
      return;
    }
    if (!picked.length) {
      setPreparingPhotos(false);
      return;
    }
    setPreparingPhotos(true);
    // Shrink once here: the reading and the save both send what the input holds.
    const photos = await Promise.all(picked.map(shrinkPhoto));
    if (current !== pick.current) return;
    if (input && photos.some((photo, index) => photo !== picked[index])) {
      assignInputFiles(input, photos);
    }
    setFileNames(photos.map((file) => file.name));
    setPreparingPhotos(false);
    const error = photosError(photos);
    setPhotoError(error);
    if (!error && photos.length) ready.current();
  }

  function onPick(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    return processFiles(Array.from(input.files ?? []), input);
  }

  function appendFiles(captured: File[], input: HTMLInputElement | null) {
    if (!input || !captured.length) return;
    const base = photoError ? [] : Array.from(input.files ?? []);
    return processFiles([...base, ...captured], input, true);
  }

  function removeAt(index: number, input: HTMLInputElement | null) {
    if (!input) return;
    const next = Array.from(input.files ?? []).filter((_, i) => i !== index);
    assignInputFiles(input, next);
    pick.current += 1;
    setPreparingPhotos(false);
    setFileNames(next.map((file) => file.name));
    setPhotoError(photosError(next));
  }

  function clear() {
    pick.current += 1;
    setPreparingPhotos(false);
    setFileNames([]);
    setPhotoError("");
  }

  return { fileNames, photoError, preparingPhotos, onPick, appendFiles, removeAt, clear };
}
