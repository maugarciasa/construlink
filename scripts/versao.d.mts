export const TIPOS: readonly string[];
export const PADRAO: RegExp;
export const PULA_CI: RegExp;

export interface AnaliseVersao {
  erro?: string;
  tipo?: string;
  quebra?: boolean;
}

export function analisar(mensagem: string): AnaliseVersao;
export function validarSubject(mensagem: string): string | null;
export function tipoDeVersao(mensagem: string): "major" | "minor" | "patch";
export function proximaVersao(versaoAtual: string, mensagem: string): string;
export function versaoAtual(cwd?: string): string;
export function bumpVersao(mensagem: string, cwd?: string): string;
