import { z } from "zod";
import { AssistantProviderError } from "./provider-transport";

export const MAX_AUDIO_BYTES = 8 * 1024 * 1024;

const EXTENSIONS: Record<string, string> = {
  "audio/webm": "webm",
  "audio/mp4": "m4a",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "audio/ogg": "ogg",
};
export const AUDIO_MIME_TYPES = Object.keys(EXTENSIONS);

/** Browsers send e.g. "audio/webm;codecs=opus"; the API and our allowlist want the bare type. */
export function normalizeAudioMimeType(filename: string, mimeType?: string): string {
  const base = (mimeType || "").split(";")[0].toLowerCase().trim();
  if (base === "audio/x-m4a" || base === "audio/m4a" || base === "video/mp4") return "audio/mp4";
  if (base === "audio/x-wav" || base === "audio/wave") return "audio/wav";
  if (AUDIO_MIME_TYPES.includes(base)) return base;
  const ext = filename.split(".").pop()?.toLowerCase();
  const byExtension: Record<string, string> = { webm: "audio/webm", m4a: "audio/mp4", mp4: "audio/mp4", mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg" };
  return (ext && byExtension[ext]) || base;
}

const transcriptionSchema = z.object({ text: z.string() }).passthrough();

/** Speech to text through OpenAI. Returns the transcript (max 2000 chars) or throws AssistantProviderError. */
export async function transcribeAudio(
  config: { apiKey: string; model: string },
  input: { bytes: Uint8Array; mimeType: string },
  fetcher: typeof fetch = fetch,
): Promise<string> {
  const extension = EXTENSIONS[input.mimeType];
  if (!extension) throw new AssistantProviderError();

  const form = new FormData();
  form.set("file", new Blob([input.bytes as BlobPart], { type: input.mimeType }), `voz.${extension}`);
  form.set("model", config.model);
  form.set("language", "pt");
  form.set("response_format", "json");

  let response: Response;
  try {
    response = await fetcher("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(45_000),
      headers: { authorization: `Bearer ${config.apiKey}` },
      body: form,
    });
  } catch {
    throw new AssistantProviderError();
  }
  if (!response.ok) throw new AssistantProviderError();

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new AssistantProviderError();
  }
  const parsed = transcriptionSchema.safeParse(payload);
  const text = parsed.success ? parsed.data.text.trim().slice(0, 2000) : "";
  if (!text) throw new AssistantProviderError();
  return text;
}
