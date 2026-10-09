import type { WorkRole } from "@/modules/sharing/access";

const LAUNCHER_LINKS = new Set(["Resumo", "Despesas"]);

/** Quais links da obra o papel enxerga: o lançador só tem Resumo e Despesas; o acompanhante não gerencia Categorias. */
export function linkAllowed(label: string, role: WorkRole): boolean {
  if (role === "launcher") return LAUNCHER_LINKS.has(label);
  if (role === "viewer") return label !== "Categorias";
  return true;
}
