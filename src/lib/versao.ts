/**
 * Fonte única da versão do sistema (SemVer). `NEXT_PUBLIC_VERSAO` vem de
 * `package.json` via `next.config.ts` (`env`), não de importar o JSON aqui -
 * este arquivo pode ser usado por componentes client, e importar `package.json`
 * direto colocaria nome, scripts e dependências no bundle do navegador.
 * A versão exibida na interface sai do campo `version` de `package.json`,
 * portanto nunca diverge do que o build levou.
 *
 * O fallback "dev" cobre o que roda fora do `next build` (vitest, scripts
 * soltos), onde o `env` de `next.config.ts` não é aplicado. Em produção ele
 * nunca aparece: o header `x-versao` que prova o deploy sai deste mesmo valor.
 */
export const VERSAO = process.env.NEXT_PUBLIC_VERSAO ?? "dev";
