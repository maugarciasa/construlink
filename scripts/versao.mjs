import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export const TIPOS = [
  "feat",
  "fix",
  "refactor",
  "perf",
  "test",
  "docs",
  "chore",
  "ci",
  "build",
  "style",
  "revert",
];

// tipo, escopo opcional entre parênteses, "!" opcional, ": " e a descrição.
const PADRAO = /^([A-Za-z]+)(?:\(([^()]+)\))?(!)?: (.*)$/;

// Marcadores que fazem o GitHub Actions pular o CI do push: o squash vai para a
// main com a mensagem inteira, então nenhum pode aparecer em lugar nenhum dela.
// Os entre colchetes valem em qualquer lugar; `skip-checks: true` é uma linha.
export const PULA_CI =
  /\[(?:skip ci|ci skip|no ci|skip actions|actions skip)\]|^[ \t]*skip-checks[ \t]*:[ \t]*true[ \t]*\r?$/im;

export function analisar(mensagem) {
  const marcador = PULA_CI.exec(mensagem);
  if (marcador) {
    const trecho = marcador[0].trim();
    return { erro: `a mensagem contém "${trecho}", que faria o push da main pular o CI` };
  }
  const [subject, ...corpo] = mensagem.split(/\r?\n/);
  const partes = PADRAO.exec(subject);
  if (!partes) {
    return {
      erro: `subject fora do padrão Conventional Commits ("tipo(escopo): descrição"): "${subject}"`,
    };
  }
  const [, tipo, escopo, exclamacao, descricao] = partes;
  if (!TIPOS.includes(tipo)) {
    return { erro: `tipo "${tipo}" desconhecido; aceitos: ${TIPOS.join(", ")}` };
  }
  if (tipo === "chore" && escopo?.trim().toLowerCase() === "release") {
    return { erro: "subject chore(release): é recusado: o bump de versão é feito pelo preparo" };
  }
  if (descricao.trim() === "") return { erro: 'descrição vazia depois de ": "' };
  const quebra = exclamacao === "!" || corpo.some((linha) => linha.startsWith("BREAKING CHANGE:"));
  return { tipo, quebra };
}

// Devolve null se o subject (primeira linha da mensagem) é válido, ou o erro em pt-BR.
export function validarSubject(mensagem) {
  return analisar(mensagem).erro ?? null;
}

// "major" | "minor" | "patch". Lança se a mensagem não passa em validarSubject.
export function tipoDeVersao(mensagem) {
  const { erro, tipo, quebra } = analisar(mensagem);
  if (erro) throw new Error(erro);
  if (quebra) return "major";
  return tipo === "feat" ? "minor" : "patch";
}

// Calcula o próximo SemVer em memória sem alterar package.json.
export function proximaVersao(versaoAtual, mensagem) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(versaoAtual.trim());
  if (!match) throw new Error(`versão atual "${versaoAtual}" fora do formato SemVer MAJOR.MINOR.PATCH`);
  const [, major, minor, patch] = match.map(Number);
  const tipo = tipoDeVersao(mensagem);
  if (tipo === "major") return `${major + 1}.0.0`;
  if (tipo === "minor") return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

// Lê a versão atual do package.json em cwd.
export function versaoAtual(cwd = process.cwd()) {
  const pkgPath = resolve(cwd, "package.json");
  const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
  return pkg.version;
}

// Executa o bump no package.json e package-lock.json via npm version sem gerar tag git.
export function bumpVersao(mensagem, cwd = process.cwd()) {
  const erro = validarSubject(mensagem);
  if (erro) throw new Error(erro);
  const tipo = tipoDeVersao(mensagem);
  const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
  execFileSync(npmCmd, ["version", tipo, "--no-git-tag-version", "--ignore-scripts"], {
    cwd,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  return versaoAtual(cwd);
}

// CLI handler quando executado diretamente
if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1"))) {
  const [, , comando, ...resto] = process.argv;
  const msg = resto.join(" ");

  try {
    if (comando === "validar") {
      if (!msg) {
        console.error("Uso: node scripts/versao.mjs validar \"<mensagem>\"");
        process.exit(2);
      }
      const erro = validarSubject(msg);
      if (erro) {
        console.error(`ERRO: ${erro}`);
        process.exit(1);
      }
      console.log(`Mensagem válida (tipo: ${tipoDeVersao(msg)})`);
      process.exit(0);
    } else if (comando === "tipo") {
      if (!msg) {
        console.error("Uso: node scripts/versao.mjs tipo \"<mensagem>\"");
        process.exit(2);
      }
      console.log(tipoDeVersao(msg));
      process.exit(0);
    } else if (comando === "bump") {
      if (!msg) {
        console.error("Uso: node scripts/versao.mjs bump \"<mensagem>\"");
        process.exit(2);
      }
      const anterior = versaoAtual();
      const nova = bumpVersao(msg);
      console.log(`Versão atualizada: ${anterior} -> ${nova} (${tipoDeVersao(msg)})`);
      process.exit(0);
    } else if (comando === "atual") {
      console.log(versaoAtual());
      process.exit(0);
    } else {
      console.error("Comandos disponíveis: validar, tipo, bump, atual");
      console.error("Exemplo: node scripts/versao.mjs validar \"feat: nova funcionalidade\"");
      process.exit(2);
    }
  } catch (err) {
    console.error(`ERRO: ${err.message}`);
    process.exit(1);
  }
}
