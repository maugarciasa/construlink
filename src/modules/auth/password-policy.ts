/**
 * Mínimo de caracteres da senha, igual ao `minimum_password_length` de supabase/config.toml. Se o Auth de
 * produção exigir mais, `weakPasswordMessage` mostra o valor dele. Fica fora de `schemas.ts` para os
 * formulários não carregarem o zod só por causa deste número.
 */
export const MIN_PASSWORD_LENGTH = 12;
