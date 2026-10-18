import { describe, expect, it } from "vitest";
import { proximaVersao, tipoDeVersao, validarSubject } from "../../scripts/versao.mjs";

describe("tipoDeVersao", () => {
  it("feat sobe minor, com ou sem escopo", () => {
    expect(tipoDeVersao("feat: novo relatório")).toBe("minor");
    expect(tipoDeVersao("feat(caixa): novo relatório")).toBe("minor");
  });

  it("feat!: e fix!: sobem major", () => {
    expect(tipoDeVersao("feat!: troca o contrato")).toBe("major");
    expect(tipoDeVersao("fix(api)!: troca o contrato")).toBe("major");
  });

  it("BREAKING CHANGE: no corpo sobe major", () => {
    expect(tipoDeVersao("fix: ajusta\n\nBREAKING CHANGE: remove a rota antiga")).toBe("major");
    expect(tipoDeVersao("docs: texto\n\ncorpo\nBREAKING CHANGE: muda")).toBe("major");
  });

  it("BREAKING CHANGE no meio de uma linha do corpo não conta", () => {
    expect(tipoDeVersao("fix: ajusta\n\nsem BREAKING CHANGE: aqui")).toBe("patch");
  });

  it.each(["fix", "docs", "chore", "refactor", "perf", "test", "ci", "build", "style", "revert"])(
    "%s sobe patch",
    (tipo) => {
      expect(tipoDeVersao(`${tipo}: algo`)).toBe("patch");
      expect(tipoDeVersao(`${tipo}(escopo): algo`)).toBe("patch");
    },
  );

  it("lança com subject inválido", () => {
    expect(() => tipoDeVersao("adiciona coisa")).toThrow();
  });
});

describe("validarSubject", () => {
  it("aceita subject válido, com escopo e com corpo", () => {
    expect(validarSubject("fix: corrige o troco")).toBeNull();
    expect(validarSubject("feat(estoque): entrada por XML")).toBeNull();
    expect(validarSubject("refactor(os)!: muda a tabela\n\ncorpo")).toBeNull();
  });

  it.each([
    ["sem tipo", "corrige o troco"],
    ["tipo desconhecido", "wip: corrige o troco"],
    ["tipo em maiúscula", "Fix: corrige o troco"],
    ["sem ': '", "fix:corrige o troco"],
    ["sem ': ' com escopo", "fix(caixa) corrige"],
    ["descrição vazia", "fix: "],
    ["descrição só com espaço", "fix:    "],
    ["escopo vazio", "fix(): corrige"],
    ["chore(release)", "chore(release): 1.2.3"],
    ["chore(release ) disfarçado", "chore(release ): 1.2.3"],
    ["chore( release) disfarçado", "chore( release): 1.2.3"],
    ["chore(Release) disfarçado", "chore(Release): 1.2.3"],
    ["chore(release)! disfarçado", "chore(release)!: 1.2.3"],
    ["[skip ci] no subject", "fix: corrige [skip ci]"],
    ["[ci skip] no corpo", "fix: corrige\n\nmotivo [ci skip]"],
    ["[no ci]", "fix: corrige [no ci]"],
    ["[skip actions]", "fix: corrige [skip actions]"],
    ["[actions skip]", "fix: corrige [actions skip]"],
    ["[SKIP CI] em maiúscula", "fix: corrige\n\n[SKIP CI]"],
    ["[Skip Actions] misturado", "fix: corrige [Skip Actions]"],
    ["skip-checks: true", "fix: corrige\n\nskip-checks: true"],
    ["skip-checks:true", "fix: corrige\n\nskip-checks:true"],
    ["Skip-Checks: TRUE com espaços", "fix: corrige\n\n  Skip-Checks :  TRUE  "],
    ["skip-checks no meio do corpo", "fix: corrige\n\nskip-checks: true\nmais texto"],
    ["skip-checks com CRLF", "fix: corrige\r\n\r\nskip-checks: true\r\n"],
    ["mensagem vazia", ""],
  ])("recusa %s", (_caso, mensagem) => {
    const erro = validarSubject(mensagem);
    expect(typeof erro).toBe("string");
    expect(erro?.length).toBeGreaterThan(0);
  });

  it("explica o motivo da recusa", () => {
    expect(validarSubject("wip: x")).toContain("wip");
    expect(validarSubject("chore(release): 1.2.3")).toContain("chore(release)");
    expect(validarSubject("fix: ")).toContain("descrição");
    expect(validarSubject("fix: x\n\n[ci skip]")).toContain("[ci skip]");
  });

  it("skip-checks com outro valor, ou no meio de uma linha, não é recusado", () => {
    expect(validarSubject("fix: corrige\n\nskip-checks: false")).toBeNull();
    expect(validarSubject("fix: corrige\n\nveja skip-checks: true no manual")).toBeNull();
  });

  it("escopo que só contém release não é recusado", () => {
    expect(validarSubject("chore(releases): limpa a pasta")).toBeNull();
    expect(validarSubject("fix(release-notes): corrige")).toBeNull();
  });
});

describe("proximaVersao", () => {
  it("incrementa patch para correções", () => {
    expect(proximaVersao("1.2.1", "fix: ajuste de cálculo")).toBe("1.2.2");
    expect(proximaVersao("1.2.1", "chore: atualiza dependência")).toBe("1.2.2");
  });

  it("incrementa minor e zera patch para novas funcionalidades", () => {
    expect(proximaVersao("1.2.1", "feat: tela de orçamentos")).toBe("1.3.0");
    expect(proximaVersao("1.2.5", "feat(obras): exportação em lote")).toBe("1.3.0");
  });

  it("incrementa major e zera minor e patch para breaking changes", () => {
    expect(proximaVersao("1.2.1", "feat!: migração estrutural")).toBe("2.0.0");
    expect(proximaVersao("1.2.1", "fix!: quebra de contrato de api")).toBe("2.0.0");
    expect(proximaVersao("1.2.1", "fix: ajuste\n\nBREAKING CHANGE: contrato novo")).toBe("2.0.0");
  });

  it("rejeita versão atual fora do formato SemVer", () => {
    expect(() => proximaVersao("v1.2", "fix: ajuste")).toThrow("SemVer");
  });
});
