import { describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("../../src/modules/works/actions", () => ({
  createWorkAction: vi.fn(),
  updateWorkAction: vi.fn(),
}));

import { WorkForm } from "../../src/modules/works/work-form";
import { updateWorkSchema } from "../../src/modules/works/schema";
import { initialFeatures } from "../../src/modules/works/defaults";

describe("WorkForm edit mode", () => {
  it("does not render duplicate environmentName inputs when editing an existing work", () => {
    const work = {
      id: "a0000000-0000-4000-8000-000000000001",
      version: 1,
      name: "Casa Exemplo",
      buildingType: "Sobrado",
      lotWidthM: "12",
      lotLengthM: "30",
      features: {
        frontGarden: true,
        twoCarGarage: true,
        pool: true,
      },
      environmentNames: ["Sala de estar", "Cozinha", "Suíte master"],
    };

    const html = renderToStaticMarkup(React.createElement(WorkForm, { work }));

    // Count occurrences of each environment input
    const salaMatches = html.match(/value="Sala de estar"/g);
    const cozinhaMatches = html.match(/value="Cozinha"/g);
    const suiteMatches = html.match(/value="Suíte master"/g);

    expect(salaMatches).toHaveLength(1);
    expect(cozinhaMatches).toHaveLength(1);
    expect(suiteMatches).toHaveLength(1);

    // Feature preservation
    expect(html).toContain('name="feature:frontGarden"');
    expect(html).not.toContain('name="feature:office"');
  });

  it("produces valid payload for updateWorkSchema when submitted", () => {
    const work = {
      id: "a0000000-0000-4000-8000-000000000001",
      version: 2,
      name: "Casa Renovada",
      buildingType: "Sobrado",
      lotWidthM: "15",
      lotLengthM: "30",
      features: {
        frontGarden: true,
        pool: true,
      },
      environmentNames: ["Sala", "Cozinha", "Quarto"],
    };

    const environmentNames = ["Sala", "Cozinha", "Quarto"];
    const features: Record<string, boolean> = Object.fromEntries(
      Object.keys(initialFeatures).map((key) => [key, key === "frontGarden" || key === "pool"])
    );

    const parsed = updateWorkSchema.safeParse({
      workId: work.id,
      expectedVersion: work.version,
      name: work.name,
      buildingType: work.buildingType,
      lotWidthM: work.lotWidthM,
      lotLengthM: work.lotLengthM,
      environmentNames,
      features,
    });

    expect(parsed.success).toBe(true);
  });

  it("renders the environments section and custom environments in edit mode", () => {
    const work = {
      id: "a0000000-0000-4000-8000-000000000001",
      version: 1,
      name: "Casa Exemplo",
      buildingType: "Residência térrea",
      lotWidthM: "10",
      lotLengthM: "25",
      environmentNames: ["Sala de estar e jantar integradas à cozinha", "Quarto Personalizado"],
    };

    const html = renderToStaticMarkup(React.createElement(WorkForm, { work }));

    // Ambientes section is present in edit mode
    expect(html).toContain("Ambientes da Residência");
    expect(html).toContain("Marcar todos");
    expect(html).toContain("Limpar");
    expect(html).toContain("Adicionar ambiente personalizado");

    // Standard environment is present
    expect(html).toContain("Sala de estar e jantar integradas à cozinha");

    // Custom environment is present under custom environments
    expect(html).toContain("Ambientes Personalizados");
    expect(html).toContain("Quarto Personalizado");
    expect(html).toContain('title="Editar nome deste ambiente"');
    expect(html).toContain('title="Remover este ambiente"');
  });
});

