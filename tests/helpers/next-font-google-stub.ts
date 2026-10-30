// Stub para next/font/google nos testes (ver vitest.config.ts)
// Next.js transforma next/font no build via SWC; no Node/Vitest este stub provê a API esperada.

export function Manrope(options?: { variable?: string }) {
  return {
    className: "font-manrope",
    variable: options?.variable ?? "--font-sans",
    style: { fontFamily: "Manrope, sans-serif" },
  };
}
