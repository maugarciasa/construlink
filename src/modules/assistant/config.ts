import "server-only";
import { readScanConfigValues } from "./config-values";

export type { ScanConfig } from "./config-values";

export function readScanConfig() {
  return readScanConfigValues(process.env);
}
