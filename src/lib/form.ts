import { parseBRL } from "@/lib/money";

export const formText = (formData: FormData, key: string) => {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
};

export function brlToCents(value: string): number {
  try {
    return Number(parseBRL(value));
  } catch {
    return Number.NaN;
  }
}
