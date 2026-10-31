/**
 * Feedback tátil seguro para navegadores móveis com suporte a navigator.vibrate.
 * Degrada silenciosamente em desktops, navegadores sem suporte ou se o usuário
 * solicitar redução de movimento (prefers-reduced-motion).
 */
export type HapticType = "light" | "selection" | "success" | "warning";

const PATTERNS: Record<HapticType, number | number[]> = {
  selection: 10,
  light: 15,
  success: [20, 40, 20],
  warning: [40, 60, 40],
};

export function triggerHaptic(type: HapticType = "light"): boolean {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") {
    return false;
  }
  try {
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      return false;
    }
    return navigator.vibrate(PATTERNS[type]);
  } catch {
    // Falha silenciosa em navegadores com permissões restritas.
    return false;
  }
}
