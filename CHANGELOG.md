# Changelog

Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e [Versionamento Semântico](https://semver.org/lang/pt-BR/). A versão vive em `package.json`; o SHA do commit publicado aparece em `/api/health/release`.

## [0.4.0] - 2026-10-07

### Adicionado
- Arquivar e reativar obra (`works.status = 'archived'`): sai da lista e do menu, preserva todo o histórico. Obras arquivadas aparecem em "Obras arquivadas" na lista de obras.
- Excluir obra, somente enquanto ela não tem registro algum além da configuração inicial (`delete_empty_work`, migration `20261007160000`). A verificação percorre o catálogo, então tabelas novas ligadas a `works` passam a bloquear a exclusão sem mudar a função. Nenhum trigger de imutabilidade ou auditoria é desligado.

### Corrigido
- Profissionais: o limite de 500 registros por lista, aplicado à obra inteira, ocultava medições, adiantamentos, créditos e parcelas e deixava os totais parciais. Agora o limite é por contrato (25, 50 ou 100, com "Mostrar mais") e os totais vêm do banco (migration `20261007150000`).

## [0.3.0] - 2026-10-07

### Corrigido
- Scanner de notas respeita o orçamento de IA, envia PDF como `input_file`, e exige revisão quando o total da nota diverge do total proposto.
- Chaves de idempotência preservadas entre retentativas em despesas, aportes, estornos, compras e profissionais; evita lançamento duplicado após perda de resposta.
- Verificador de documentos volta a ser legível pelo executor interno (RLS em `app_private.document_verifier_config`); migration `20261007123011` precisa ser aplicada no banco de produção.
- Contrato de profissional envia o motivo obrigatório à RPC.
- Filtros financeiros aceitam datas vazias; contas a pagar usam a data civil da obra (fuso de `works.timezone`) para decidir atraso (migration `20261007090000`).
- Service worker mantém a página offline após logout (cache `construlink-shell-v2`).
- Rótulos dos formulários de etapas, categorias e ambientes associados aos campos (acessibilidade).

### Adicionado
- Configurações da obra sincronizam ambientes; itens de classificação podem ser reativados e excluídos quando não referenciados (migration `20261007080000`).
- Cadastro rápido de item de orçamento e ambiente no formulário de despesa.

### Não incluído
- Exclusão completa de obra (`delete_work`) e paginação de registros de profissionais ficaram fora: a primeira desliga triggers de imutabilidade e auditoria e precisa de desenho próprio; a segunda ainda não está ligada à interface.

## [0.2.0] - 2026-10-07

Primeira versão publicada em produção (https://construlink.nallon.com.br).

### Corrigido
- `/auth/callback` redireciona para a origem pública (`NEXT_PUBLIC_APP_URL`), não para `0.0.0.0:3000` atrás do proxy (#11).
- `/api/health/ready` cai para `/auth/v1/health` quando o Supabase hospedado restringe a raiz OpenAPI (#10).
- `source-map-js` 1.2.2, corrige GHSA-68fv-2mgg-jv7q (#12).

## [0.1.0]

Versão inicial do repositório: orçamento, financeiro, compras, profissionais, documentos e relatórios de obra.
