# Registro de validação e implantação

Estado local atualizado em 29/09/2026. A matriz completa está em [aceitação](acceptance.md). O código continua em working tree sobre `16aa5e6ea7b111e27de87d422d785c3f4bc57904`, sem SHA de release.

## Ambiente comprovado

- Projeto Supabase local isolado: `construlink-local-20260928-a83d`, API em loopback na porta `56321`.
- Aplicação Next.js, PostgreSQL, Auth e Storage foram exercitados somente em ambiente local controlado com contas e dados de teste.
- Migration local mais recente aplicada e confirmada no histórico local: `20260929150000_revoke_authenticated_residual_privileges.sql` (revogação de privilégios residuais truncate, trigger, references e maintain da role `authenticated` no schema public); a vinculação `20260929130000_budget_reference_link.sql` e validação `20260929110000_validate_work_timezone.sql` também estão aplicadas.
- `docker compose config --quiet` e o build da imagem passaram com valores públicos locais. Um smoke do container Node 24.21.0 confirmou liveness e readiness HTTP 200 e estado Docker `healthy`, usando `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:56321` para o cliente e `CONSTRULINK_SUPABASE_INTERNAL_URL=http://host.docker.internal:56321` somente para a sonda interna. O container e a rede do smoke foram removidos; a imagem não foi publicada.
- Auth local foi reiniciado preservando os volumes; integração confirmou que o endpoint rejeita senha de 10 caracteres e aceita exatamente 12. Reautenticação segura e limite de inatividade de 168h estão configurados em `supabase/config.toml`. Nenhum projeto remoto foi configurado ou alterado.

## Verificações executadas

| Verificação | Resultado |
| --- | --- |
| ESLint via Node 24.19.0 (`node_modules/eslint/bin/eslint.js .`) | passou |
| TypeScript via Node 24.19.0 (`node_modules/typescript/bin/tsc --noEmit`) | passou |
| `npm audit --audit-level=moderate` | 0 vulnerabilidades reportadas |
| Auth API local, atualização de senha autenticada | senha de 10 caracteres rejeitada; exatamente 12 aceita |
| Vitest via Node 24.19.0 (`node_modules/vitest/vitest.mjs run tests/unit`) | 39 arquivos, 177 testes passaram |
| `npm run test:db` (pgTAP) | 26 arquivos, 824 testes passaram |
| `npm run test:integration` | 20/20 arquivos, 59/59 testes passaram, incluindo gate de desempenho e financiamento direto |
| Amostra XLSX oficial CAIXA (verificação manual local) | arquivo de agosto de 2026, seis planilhas, UF SP; passou; arquivo original fora do repositório |
| Playwright autenticado local (`CONSTRULINK_E2E_CONFIG=valid npm run test:e2e`) | 25/25 passaram | Suíte completa contra o Supabase local isolado, incluindo cabeçalhos de segurança, filtros e exportações de relatórios.
| `npm run build` | passou; rotas App Router geradas |
| `docker compose config --quiet` | passou |
| `docker compose build app` | passou com Node 24.21.0, base OCI fixada por digest |
| Container Compose isolado, `GET /api/health/live` e `GET /api/health/ready` | 200/200; estado Docker `healthy`; removido após o smoke |
| `git diff --check` | passou; Git avisou apenas conversão de LF para CRLF em alguns arquivos Windows |

O Node resolvido pelo `PATH` desta sessão é 26.7.0, fora do engine do projeto. As verificações unit, lint e typecheck foram executadas diretamente pelo Node 24.19.0 compatível. O CI no GitHub Actions está desativado (`# DISABLED`); o script `scripts/merge-sem-actions.sh` atua como gate oficial executando as validações e o build Docker no worktree isolado antes do merge.


Os E2E incluem fluxo parcelado com pagamento parcial sem duplicação de custo, uploads privados, acesso entre usuários, orçamento, compras, medições, progresso, exportação privada, PWA, filtros dos relatórios e downloads PDF/XLSX. A cobertura final dos relatórios recebeu revisão independente sem findings.

## Escopo entregue no código

- Fase 0: estrutura independente, identidade visual, autenticação Supabase, RLS, migrations versionadas, ambiente local, Docker e runbooks EasyPanel.
- Fase 1: orçamento versionado, livro financeiro transacional, parcelas, pagamento parcial, caixa, fontes de recursos, ajustes, reversões, histórico, dashboard e exportação de dados.
- Fase 2: cotações, compras, entregas, fornecedores e contratos/medições profissionais.
- Fase 3: progresso físico, diário, ocorrências, documentos e fotos em Storage privado.
- Fase 4: relatórios, XLSX/PDF, shell PWA e controles de privacidade.
- Fase 5: importação manual versionada de arquivos SINAPI/CUB e assistente de rascunho opcional com controles de consentimento/orçamento. A assistente fica desativada sem configuração segura de provedor.

Relatórios por etapa e ambiente usam somente efeitos de custo reconhecido, uma vez por item, com reversões assinadas. Pagamentos não duplicam custo. Sem associação explícita, o valor fica em “Sem etapa” ou “Sem ambiente”. A categoria exibida é a classificação atual do item: mudar etapa ou ambiente no cadastro reclassifica o histórico. A política está em [política financeira](../finance/policy.md).

## Estado de release

**Aplicação local validada; conclusão operacional e release remoto pendentes.** A suíte integral em Node 24.19.0 passou em 59/59 testes de integração. A medição mais recente passou: resumo p95 764,00 ms e atividade inicial p95 23,61 ms, com 10.000 eventos, cinco aquecimentos e 20 amostras autenticadas. A suíte também confirmou pagamento direto pelo banco vinculado a empréstimo. Nenhum gate, SQL ou RLS de produção foi alterado. Projeto remoto, staging, EasyPanel, domínio e credenciais de implantação seguem ausentes.

Restauração PostgreSQL local passou em base temporária isolada, preservando usuário/metadados Auth e metadados Storage. Os bytes de um objeto privado também foram baixados, reenviados e comparados por SHA-256. Backup/restore integral permanece **não comprovado**: login Auth conectado à base restaurada, RLS de leitura após restore, ponto de corte do Storage e RPO/RTO ainda exigem staging. O script local é restrito a loopback e restore-check apenas valida archive/hash. Procedimento em [backup e ensaio de restauração](../operations/backup.md).

Integração SINAPI/CUB não tem download automático. O parser leu as seis planilhas do arquivo oficial CAIXA de agosto de 2026 para SP em uma verificação local; o arquivo ficou fora do repositório. Outras competências e UFs, autenticidade da fonte em futuras importações e licença de uso/redistribuição não foram comprovadas. A IA usa testes com adapter falso, não uma chamada real de provedor. Essas limitações estão descritas em [importação de referências](../references/imports.md) e [política da assistente](../assistant/policy.md).

Referências SINAPI/CUB foram testadas com dados sintéticos e uma amostra oficial CAIXA; direito de uso e séries de outras competências/UFs não foram comprovados. A IA usa adapter de teste e permanece desligada sem credencial/teto de custo aprovados.

As suítes locais finais passaram: 177 testes unitários, 824 de banco, 59 de integração e 25 E2E; lint, TypeScript, build, npm audit, build Docker e smoke do container também passaram. Para declarar release operacional, faltam: comprovar restauração integral e RPO/RTO; provisionar staging Supabase/EasyPanel; validar login, Auth, Storage e E2E nesse destino; publicar a imagem por digest; e registrar SHA, digest e URL. O gate de desempenho local passou, mas não substitui validação de staging. Não há evidência para declarar 100% de conclusão operacional ou uso em produção.

