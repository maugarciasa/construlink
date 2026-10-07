# Changelog

Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e [Versionamento Semântico](https://semver.org/lang/pt-BR/). A versão vive em `package.json`; o SHA do commit publicado aparece em `/api/health/release`.

## [0.2.0] - 2026-10-07

Primeira versão publicada em produção (https://construlink.nallon.com.br).

### Corrigido
- `/auth/callback` redireciona para a origem pública (`NEXT_PUBLIC_APP_URL`), não para `0.0.0.0:3000` atrás do proxy (#11).
- `/api/health/ready` cai para `/auth/v1/health` quando o Supabase hospedado restringe a raiz OpenAPI (#10).
- `source-map-js` 1.2.2, corrige GHSA-68fv-2mgg-jv7q (#12).

## [0.1.0]

Versão inicial do repositório: orçamento, financeiro, compras, profissionais, documentos e relatórios de obra.
