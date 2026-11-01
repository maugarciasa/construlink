import { expect, it } from "vitest";
import { linkAllowed } from "@/components/layout/work-links";

it("lançador só vê Resumo, Despesas e Diário", () => {
  for (const label of ["Orçamento", "Profissionais", "Cronograma", "Medição", "Documentos", "Cotações", "Estoque", "Notas", "Relatórios", "Assistente", "Categorias"]) expect(linkAllowed(label, "launcher")).toBe(false);
  for (const label of ["Resumo", "Despesas", "Diário"]) expect(linkAllowed(label, "launcher")).toBe(true);
});

it("dono vê tudo; acompanhante vê tudo menos Categorias", () => {
  for (const label of ["Resumo", "Despesas", "Orçamento", "Profissionais", "Diário", "Cronograma", "Medição", "Documentos", "Cotações", "Estoque", "Notas", "Relatórios", "Assistente", "Categorias"]) expect(linkAllowed(label, "owner")).toBe(true);
  for (const label of ["Resumo", "Despesas", "Orçamento", "Profissionais", "Diário", "Cronograma", "Medição", "Documentos", "Cotações", "Estoque", "Notas", "Relatórios", "Assistente"]) expect(linkAllowed(label, "viewer")).toBe(true);
  expect(linkAllowed("Categorias", "viewer")).toBe(false);
});
