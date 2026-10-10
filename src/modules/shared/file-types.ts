export const FILE_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};
export const isAllowedFileType = (mime: string) => Object.hasOwn(FILE_EXTENSIONS, mime);
