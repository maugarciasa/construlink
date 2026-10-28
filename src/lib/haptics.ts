/**
 * Feedback tátil seguro para navegadores móveis com suporte a navigator.vibrate.
 * Degrada silenciosamente em desktops ou navegadores sem suporte.
 */
export type HapticType = "light" | "success" | "warning";

const PATTERNS: Record<HapticType, number | number[]> = {
  light: 15,
  success: [20, 40, 20],
  warning: [40, 60, 40],
};

export function triggerHaptic(type: HapticType = "light"): boolean {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") {
    return false;
  }
  try {
    return navigator.vibrate(PATTERNS[type]);
  } catch {
    // Falha silenciosa em navegadores com permissões restritas.
    return false;
  }
}
