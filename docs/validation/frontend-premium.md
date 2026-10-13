# Frontend premium — evidências de execução

## Ambiente
- Worktree: C:/dev/cl-frontend-premium; branch feat/frontend-premium; base 265489f.
- Checkout original preservado; contém alterações concorrentes em despesas/nota/voz/CSS/testes. Integração será reconciliada antes da PR.
- Plano: [implementação premium](<../superpowers/plans/2026-10-12-frontend-premium.md>).
- Direção/execução aprovadas por execute. Protótipos Gate B e publicação Gate C ainda pendentes.

## Baseline anterior às mudanças de produto
| Verificação | Resultado |
|---|---|
| npm ci | Passou; scripts existentes e lockfile preservados |
| npm run lint | Passou |
| npm run typecheck | Passou |
| npm run test:unit | Passou: 84 arquivos, 557 testes |
| npm run build | Passou: Next 16.3.8, configuração pública local com chave placeholder; não é build de release |
| npm audit --omit=dev | Zero vulnerabilidades runtime reportadas |

A instalação reportou cinco entradas high na árvore completa, originadas do advisory de esgotamento de pilha em braces via micromatch/fast-glob/eslint-config-next (dependências de desenvolvimento). Nenhuma atualização automática: a sugestão npm envolve downgrade incompatível do eslint-config-next para 14.2.35; requer tratamento separado. A árvore runtime reportou zero vulnerabilidades, não uma garantia absoluta de segurança. Bash padrão aponta WSL sem /bin/bash; Git Bash existente executa scripts de skill.

## Cobertura visual inicial
Capturas públicas da auditoria em 1440px/390px e verificações de 320px já disponíveis no checkout original. Baseline reproduzido neste worktree em desktop1440 e mobile390, inclusive login, usando sessão agent-browser exclusiva e build local com chave pública placeholder; não representa integração Auth funcional. Capturas estão no workspace local ignorado do plano. Barra pública de instalação PWA ainda aparece: sua elegibilidade pertence ao lote3, não será escondida por CSS dos protótipos. Área privada foi previamente revista estaticamente; capturas autenticadas e testes com dados reais de ambiente isolado ainda pendentes.

## Verificação parcial da implementação
- Landing scoped: comando independente `npx vitest run tests/unit/landing-page.test.ts` passou 7/7; revisão estática independente não encontrou defeitos concretos. Prova visual/axe/foco/contraste ainda pendente.
- Typecheck intermediário falhou TS2657 em expense-form durante edição ativa; corrigido. Coordenador reexecutou typecheck e cinco arquivos focados: 41 testes passaram; após congelamento e correção de CategoryManager, os quatro arquivos funcionais passaram 36/36. Implementador também reportou lint/typecheck limpos. Revisão estática final independente do lote1 aprovada; provas browser ainda pendentes.
- Contratos existentes de despesa/save/schema/offline: coordenador executou quatro arquivos, 52/52 testes passaram após congelamento funcional.
- Revisão preliminar identificou descrições de campos apontando o primeiro erro geral; correção per-field aplicada e testada, incluindo CategoryManager create/edit e erros gerais sem campos inválidos. Revisão final estática aprovou o mapeamento de IDs/mensagens; re-render e anúncio browser/AT continuam pendentes.
- Resumo scoped concluído e congelado; revisão independente sem defeitos concretos. Gate B executado parcialmente: landing capturada; resumo mobile falhou no seletor de célula cujo nome acessível inclui prefixos CSS Previsto/Gasto. Correção de teste em revisão, sem alteração de produto. Axe completo e disclosure ainda não concluídos.
- Novas regressões de leitura executadas independentemente pelo coordenador: 12/12 passaram; cobrem sucesso vazio sem falso alerta, membros falhos com convites/links não vazios preservados, estoque populado com falhas simultâneas e exclusão de aviso owner para viewer.
- Gate auth inicial pwsh-1638 interrompido sem resultado recuperável; cleanup confirmado. Reexecução pwsh-3 terminou com dois testes falhos: seletor alert também encontra Next route announcer; login retornou mensagem SDK normal em vez do catch esperado. Diagnóstico do seam/SDK e seletor delegado, nenhum produto alterado para satisfazer teste.
- Resumo congelado e revisão estática independente sem defeitos concretos. Coordenador executou typecheck limpo e landing7+summary10+loads12: 29/29 passaram. Lint completo passou. Gate visual/axe/disclosure real pwsh-8 terminou exit1 no seletor monetário mobile; diagnóstico confirmado pela árvore browser, com valores exatos preservados. Stack exclusivo585xx/app3121 encerrado pelo runner.

## Limites e segurança
Nenhum deploy, migration ou operação de dados de produção nesta execução. Não usar o Supabase local default 56321 para resets: está ativo e pode estar compartilhado. Gates isolados 574xx/585xx devem respeitar locks existentes. Leitor de tela e dispositivo físico ainda não validados.

## Evidência final e reconciliação (Tarefas 1 a 5)
- Rebase e reconciliação da branch `feat/frontend-premium` sobre `origin/main` (`0cf08b1`), preservando integralmente as melhorias dos PRs #81 (`dccc24a`), #82 (`c4e61f8`) e #85 (`8b9ea49`).
- Suíte unitária completa passou: 91 arquivos, 620 testes (`tests/unit/frontend-premium-*.test.ts`, `tests/unit/proxy-csp.test.ts`, `tests/unit/landing-page.test.ts`).
- Tarefa 3 concluída: inicialização síncrona do tema (`THEME_INIT_SCRIPT`) antes da primeira pintura com `x-nonce` repassado pelo `src/proxy.ts` ao `RootLayout` (`src/app/layout.tsx`), compatível com CSP strict-dynamic e fallback seguro quando `localStorage` está indisponível; dispensa do convite PWA persistida por 30 dias (`construlink-pwa-dismissed-until`), supressão em `display-mode: standalone` e recuo da barra inferior restrito a `.app-shell ~ .pwa-install-notice`.
- Tarefas 4 e 5 concluídas: estados vazios diferenciados em `/obras/[workId]/despesas` (primeiro uso, filtro sem resultado e obra arquivada), `Textarea` nativa para observações extensas (500 caracteres) em despesas e medições, verbos específicos de envio pendente (`Registrando…`, `Liberando…`, `Criando…`, `Salvando…`, `Adicionando…`, `Lançando…`), transições explícitas em `AuthCard` e consolidação de `prefers-reduced-motion: reduce` preservando transforms estruturais.
- Todas as 10 suítes E2E que interagem com `Ajustes da obra` na página de resumo foram atualizadas para abrir o `<details>` (`Ajustes da obra`) antes de submeter alterações.
