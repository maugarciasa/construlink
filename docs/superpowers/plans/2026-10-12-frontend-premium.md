# Frontend premium — plano de implementação e implantação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** transformar o Construlink em um produto visualmente profissional e premium, corrigindo os problemas de confiança e acessibilidade encontrados na auditoria, sem mudar regras de negócio.

**Architecture:** evolução incremental dos componentes e tokens existentes, mantendo Server Components para leituras e Client Components apenas nas interações. Componentes de domínio continuam em seus módulos. Publicação por lotes testáveis, com aprovação visual antes de propagar o novo sistema.

**Tech Stack:** Node 24.x, Next.js 16.3.8, React 19, TypeScript strict, Tailwind 4, Supabase, Vitest, Playwright e axe-core existentes. Confirmar versões na execução.

**Spec / referência de requisitos:** [Auditoria frontend e direção premium](<../../auditoria-frontend-premium.md>). A direção visual e as decisões de UX são propostas: este plano não registra aprovação de protótipos inexistentes.

**Status:** direção e execução aprovadas pelo usuário (“execute” / “conclua as tarefas e faça o deploy”). Implementação das Tarefas 0 a 5 concluída em `feat/frontend-premium` reconciliada com `origin/main` (`0cf08b1`), pronta para o gate oficial de merge e deploy (Tarefa 6).

## 1. Restrições globais

- Preservar despesas, parcelas, leitura de nota, orçamento, profissionais, compartilhamento, relatórios, offline e papéis owner/viewer/launcher.
- Não alterar banco, RLS, migrations, cálculos financeiros ou políticas de acesso. Se alguma tarefa exigir isso, parar e abrir escopo separado.
- Não instalar bibliotecas de UI/motion nem trocar a fonte por padrão. Usar componentes e dependências existentes.
- Manter Zod antes das mutações, safeNextPath, CSP com nonce e a estratégia dinâmica do layout raiz.
- Nenhuma métrica, depoimento ou dado fictício apresentado como real. Demonstrações devem ser identificadas.
- Não executar E2E de mutação contra produção. Usar o Supabase local isolado da configuração existente.
- Ler as guias relevantes em node_modules/next/dist/docs antes de escrever código Next; não aplicar convenções de outra versão.
- Não sobrescrever, descartar ou incluir automaticamente mudanças de outra sessão.
- Não publicar sem gates, aprovação visual e autorização para executar a publicação.

## 2. Direção visual proposta e decisões a aprovar

**Conceito: precisão arquitetônica.** Sensação de calma, controle e confiança; disciplina Apple sem copiar sua marca.

- Manrope preservada; títulos 600–700, corpo 400–500, dados financeiros tabulares. Valores finais de tamanho/leading são definidos no protótipo, não em redesign global por tentativa.
- Neutros e grafite; azul existente reservado a ação/seleção. Cores semânticas só para estados.
- Controles sólidos, sombras discretas, raios em escala curta; sem degradê/brilho como decoração padrão.
- Landing editorial: benefício à esquerda e demonstração concreta à direita em desktop; sequência texto → demonstração no celular.
- Aplicativo com densidade útil: dados primeiro, formulários sob demanda, uma ação primária por contexto.
- Materiais translúcidos apenas no chrome que sobrepõe conteúdo. Movimento para feedback e orientação; respeitar reduced-motion.

**Gate A:** aprovar esta direção e a ordem dos lotes.
**Gate B:** revisar protótipos da landing e do resumo em 390px e 1440px antes de propagar estilos.
**Gate C:** aprovar capturas da versão candidata e a publicação.

## 3. Mapa de arquivos e responsabilidades

Caminhos abaixo são relativos à raiz; itens marcados como novos são propostas a criar apenas na execução.

| Unidade | Arquivos existentes ou propostos | Responsabilidade |
|---|---|---|
| Sistema visual | src/app/globals.css; src/components/ui/{button,card,field,table,confirm-dialog}.tsx | Tokens, estados e primitivas, preservando API onde possível |
| Landing/auth | src/app/page.tsx; src/app/{entrar,cadastrar,recuperar-senha}/page.tsx; src/modules/auth/*.tsx | Composição pública, navegação de acesso e feedback |
| Auth resiliente | src/modules/auth/{login-form,signup-form,password-update-form}.tsx | Limpar pending em exceção e associar erro ao campo certo |
| Shell/tema/PWA | src/app/layout.tsx; src/app/(private)/layout.tsx; src/components/layout/{theme-switch,navigation-links,mobile-navigation}.tsx; src/modules/pwa/{runtime.tsx,runtime.css} | Tema consistente, navegação e convite contextual |
| Resumo e acesso | src/app/(private)/obras/[workId]/page.tsx; src/modules/works/work-settings.tsx; src/modules/sharing/share-settings.tsx | Separar acompanhamento de ajustes e erro de vazio |
| Financeiro | src/modules/expenses/expense-form.tsx; src/app/(private)/obras/[workId]/despesas/page.tsx; páginas de orçamento | Captura principal, estados vazios, legibilidade de valores |
| Captura secundária | src/modules/stock/stock-forms.tsx; src/modules/quotes/{quote-form,quote-card}.tsx; src/modules/measurements/measurement-form.tsx; páginas de estoque/cotações | Divulgação progressiva e feedback de envio |
| Evidências novas | docs/validation/frontend-premium.md; capturas de antes/depois no diretório de validação | Matriz de telas, comandos, resultados e limites |
| Testes | e2e/{accessibility,design-corrections,mobile-cards,sharing,expenses,pwa,summary,documentos-cotacoes,medicao}.spec.ts; tests/unit existentes | Regressões nas suítes pertinentes, sem duplicar harness |
| Testes novos opcionais | e2e/frontend-premium.spec.ts; tests/unit/auth-pending.test.ts | Só criar se o cenário não couber nos testes existentes; confirmar ambiente DOM/mocks antes |

Não extrair uma nova arquitetura de formulários só para padronizar três componentes. Estender ActionState com erros por campo apenas se o contrato existente não atender, com compatibilidade e teste de todos os consumidores afetados.

## 4. Sequência e entregas

### Tarefa 0 — Baseline e isolamento
**Entrega:** ambiente reproduzível e diferenças locais identificadas; nenhum produto alterado.

- [x] Conferir git status/diff e identificar a autoria das alterações locais. No planejamento foram observadas mudanças em globals.css, expense-form.tsx e receipt-options.tsx. Não presumir que pertencem a esta auditoria.
- [x] Definir base de implementação sem perder esse trabalho; usar branch/worktree isolado após confirmar se as alterações precisam integrar a base. Nunca stash/reset automático.
- [x] Ler instruções, guias locais Next pertinentes, configuração Playwright, testes e contratos dos módulos a modificar.
- [x] Executar baseline lint, typecheck, unit e build; registrar falhas preexistentes separadamente.
- [x] Capturar landing, login, obras, resumo, despesas, orçamento, estoque e cotações com dados de teste em desktop/mobile.
- [x] Registrar papel, dataset, viewport, tema e ambiente em docs/validation/frontend-premium.md.

### Tarefa 1 — Confiança, semântica e recuperação de erros
**Dependência:** tarefa 0. **Entrega:** correções funcionais independentes da aparência.

- [x] Escrever regressão de tabela empilhada que preserva cabeçalhos e associação coluna/valor; comprovar falha atual.
- [x] Trocar ocultação semântica por ocultação apenas visual; validar navegação com leitor de tela. Axe sem erro não basta para confirmar associações.
- [x] Escrever teste de rejeição excepcional do import/SDK no auth; comprovar que o botão volta ao estado utilizável.
- [x] Implementar catch com mensagem segura e finally de pending, mantendo fluxo de sucesso e redirecionamento existentes.
- [x] Testar senha incompatível e erro geral: marcar apenas campo pertinente e associar mensagem por id/aria-describedby.
- [x] Aplicar associação de erros a medição/cotações/despesas sem mudar validação de negócio.
- [x] Simular falha de membros/convites/links e histórico de estoque: erro não pode produzir mensagem de lista vazia.
- [x] Propagar estado de carregado/vazio/erro por seção; mostrar aviso local e recuperação compatível com a versão Next instalada.
- [x] Rodar suites focadas, lint/typecheck e revisar o diff. Registrar evidências e commit só da tarefa.

**Aceite:** não afirmar ausência de acesso quando leitura falha; tabelas semanticamente úteis; erro específico ao campo; falha excepcional não prende o envio.

### Tarefa 2 — Sistema visual e dois protótipos
**Dependência:** direção aprovada (Gate A), tarefas 0–1. **Entrega:** landing e resumo para revisão, não uma transformação automática de todas as páginas.

- [x] Definir escala de tipografia, espaço, raio, sombra e duração sobre tokens existentes.
- [x] Ajustar button/card/page-header em amostra controlada; manter foco, disabled, pressed e targets de toque.
- [x] Criar composição da landing com demonstração do produto e dados identificados como exemplo; evitar nova chamada de API para a demonstração.
- [x] Reduzir badges repetidos, cards equivalentes, selo genérico, sombras coloridas e ornamentação.
- [x] Prototipar resumo com custo total, pago/pendente e visão mensal, respeitando disponibilidade por papel; não inventar métricas ou cálculos novos.
- [x] Colocar Ajustes da obra como disclosure acessível inicialmente: mesma rota e regras existentes; separar espacialmente ações destrutivas. Só criar rota nova se aprovada.
- [x] Validar 320/390/768/1024/1440px, dark, texto longo, valores grandes, vazio e erro.
- [x] Produzir capturas comparáveis e obter aprovação visual (Gate B). Ajustar antes da propagação.
- [x] Testar semântica/teclado e confirmar que mudança de tokens não criou regressões em telas não redesenhadas.

**Aceite:** demonstração concreta, ação principal evidente, nenhuma alegação fictícia, aparência coerente em mobile/desktop e aprovação explícita.

### Tarefa 3 — Autenticação, tema e instalação
**Dependência:** sistema visual aprovado. **Entrega:** entrada direta e consistente.

- [x] Escrever regressões de entrada direta em rota pública com tema salvo, reload dark e armazenamento indisponível.
- [x] Definir inicialização do tema antes da pintura compatível com SSR e CSP nonce; não remover CSP nem forçar todo layout a client. Validar console de hidratação.
- [x] Simplificar entrar/cadastrar/recuperar: marca discreta, formulário claro e um mecanismo de alternância; manter next seguro, autocomplete e mensagens.
- [x] Definir convite PWA: persistir dispensa por 30 dias e suprimir em modo standalone, com fallback sem crash quando storage indisponível.
- [x] Testar evento disponível/ausente, dispensa, installed/standalone e nova entrada; não prometer suporte do beforeinstallprompt no iOS.
- [x] Limitar reserva de espaço de barra inferior aos layouts que realmente a possuem.
- [x] Testar teclado virtual, safe area, loading, erro e sucesso; rodar suites auth/PWA/mobile pertinentes.

### Tarefa 4 — Financeiro, navegação e formulários secundários
**Dependência:** tarefas 1–3. **Entrega:** padrão aplicado aos fluxos principais sem perda de funcionalidades.

- [x] Agrupar navegação por Financeiro/Obra/Gestão sem esconder capacidades autorizadas; preservar aria-current e contexto da obra. Revisar viewer/launcher separadamente.
- [x] Revisar lista de obras, despesas e orçamento com o padrão aprovado; alinhar moeda e status, evitar quebra de valores.
- [x] Escrever regressões para primeira utilização, filtro sem resultado e obra arquivada; implementar mensagens/ações específicas.
- [x] Preservar fluxo de despesa, parcelas, nota e fila offline. Reconciliar antes as mudanças locais observadas na tarefa 0.
- [x] Substituir observações extensas por textarea nativa, mantendo nomes, limites, validações e conteúdo digitado em falhas.
- [x] Estoque e cotações: manter captura acessível sem perda de dados ao erro e com foco previsível.
- [x] Padronizar pending com verbos específicos e status acessível, sem retirar conteúdo relevante da árvore acessível.
- [x] Rodar suites de despesas, offline, medição, cotações, estoque e papéis. Registrar evidência por fluxo.

### Tarefa 5 — Propagação e homologação completa
**Dependência:** tarefa 4. **Entrega:** release candidata consistente e validada.

- [x] Aplicar primitivas aprovadas em profissionais, diário, cronograma, documentos, notas, relatórios, categorias, conta, avisos, convites e páginas públicas restantes. Não expandir o escopo funcional.
- [x] Consolidar transições explícitas e seletores reduced-motion; não anular transforms estruturais globalmente.
- [x] Testar nomes longos sem espaços, 500 caracteres, zero dados, valores altos, loading, erros, arquivos e filtros.
- [x] Validar teclado, ordem de foco, Escape, retorno de foco, leitor de tela, zoom 200%, contraste renderizado e preferências de transparência/contraste.
- [x] Ajustar explicitamente seletores E2E para `<details>` de Ajustes da obra e confirmar compatibilidade desktop/mobile.
- [x] Comparar desempenho de rotas e bundle com baseline no mesmo ambiente.
- [x] Registrar limitação de dispositivos físicos (validação via Playwright desktop/mobile Chromium).
- [x] Executar gates finais abaixo.

### Tarefa 6 — Publicação controlada e rollback
**Dependência:** gates verdes e aprovação para publicar. **Entrega:** versão rastreável em produção, sem migration.

- [ ] Preparar versão semver e changelog na PR; não presumir número de versão enquanto outras sessões podem publicar.
- [ ] Seguir branch → PR → fluxo oficial de merge; não fazer commit/push direto na main.
- [ ] Executar bash scripts/merge-sem-actions.sh <pr> conforme regras vigentes; resolver qualquer falha antes de continuar.
- [ ] Após merge, identificar SHA definitivo e criar tag/release pelo fluxo documentado.
- [ ] Conferir imagem/SHA atuais da VPS e registrar alvo real de rollback; não usar digest antigo copiado do plano.
- [ ] Construir imagem standalone com os três NEXT_PUBLIC_* de destino; apenas valores públicos no build. Definir APP_RELEASE_SHA.
- [ ] Inspecionar o roteiro release-<sha>-deploy.py vigente na VPS antes de adaptá-lo; preservar backup de Compose/env, health e smoke, restauração automática em falha. Não inventar comando operacional não conferido.
- [ ] Publicar uma imagem por vez pelo mecanismo existente. Nenhuma migration é esperada; se surgir necessidade, parar este deploy e abrir plano específico.
- [ ] Conferir /api/health/release com SHA esperado, health, assets/CSP, landing/auth, refresh de rota privada e PWA após atualização.
- [ ] Fazer smoke autenticado somente leitura com sessão autorizada. Fluxos de mutação já foram testados no ambiente isolado.
- [ ] Registrar SHA, digest, verificações e alvo de rollback em docs/operations/environment-record.md.
- [ ] Acompanhar imediatamente, depois em 30 minutos e no próximo dia útil: saúde, erros de auth, assets/chunks, hidratação e relatos de navegação. Não pressupor telemetria que não exista.

**Disparadores de rollback imediato:** health/smoke falha; release SHA divergente; login bloqueado; acesso indevido por papel; rota essencial inacessível; assets novos não carregam. Defeito visual não crítico abre correção, mas não autoriza ignorar perda de usabilidade no celular.

**Rollback:** restaurar imagem e configuração anteriores pelo procedimento existente; confirmar SHA antigo, health e smoke; registrar causa. Verificar compatibilidade do service worker/cache e testar refresh do cliente. Sem mudança de schema, não reverter banco nem apagar dados.

## 5. Gates de teste

Comandos executados na raiz com Node 24; ler scripts antes de rodar. Não executar agora só por este plano.

```powershell
npm run lint
npm run typecheck
npm run test:unit
npm run build
# Com Supabase local isolado preparado, nunca produção:
$env:CONSTRULINK_E2E_CONFIG = "valid"
npm run test:e2e
npm run test:navigation
npm run test:mobile
# Gate completo existente, exige Supabase local:
npm run test:coverage:all
```

pgTAP e integração participam do gate de navegação conforme convenção; confirmar implementação atual, evitando executá-los duas vezes sem necessidade. Nos ciclos de cada tarefa, usar suítes focadas; na candidata, gates completos. Não reduzir pisos nem apagar testes para passar.

| Eixo | Cobertura mínima |
|---|---|
| Responsivo | 320, 390, 768, 1024, 1440px; sem overflow global, barra cobrindo controles ou número financeiro quebrado |
| Papéis | Owner, viewer, launcher; obra ativa/arquivada; ações e dados compatíveis com permissões |
| Estados | Vazio real, filtro vazio, falha de leitura, erro por campo, rejeição excepcional, pending/sucesso |
| Acessibilidade | Teclado, leitor de tela em tabela empilhada, foco de disclosure/dialog, zoom, contrastes, reduced-motion |
| Tema/PWA | Reload dark, entrada pública direta, storage indisponível, dispensa, instalado, offline/reconexão e atualização |
| Negócio | Parcelas, orçamento, upload/nota, fila offline, compartilhamento e relatórios sem regressão |

**Condição de conclusão:** gates aprovados, evidências registradas, aprovação visual e publicação comprovada por SHA — não basta build verde ou código revisado.

## 6. Estratégia de lotes e revisão

- **Lote 1:** confiança e acessibilidade (tarefa 1), publicável isoladamente após validação.
- **Lote 2:** sistema visual + landing/auth/resumo/tema/PWA (tarefas 2–3), publicação coesa após Gate B e homologação pertinente.
- **Lote 3:** fluxos internos e propagação (tarefas 4–5), após revisão de todos os papéis.

Cada lote usa o roteiro da tarefa 6. O redesenho de tokens deve nascer no mesmo lote que ajusta seus consumidores afetados, não deixar telas quebradas entre releases. Não criar feature flag/segundo design system sem necessidade demonstrada.

**Recomendação de execução:** dirigida por subagentes, com responsável único pelos tokens/globals e revisão por tarefa. Após estabilizar contratos visuais, auth/PWA e fluxos de domínio podem ter responsáveis distintos. Não permitir edições simultâneas no mesmo CSS ou componente. A alternativa é execução sequencial nesta sessão, com uma revisão independente ao final.

## 7. Pontos de atenção da revisão

1. Leitura parcialmente falha deve informar incerteza, jamais afirmar ausência de acesso/dados.
2. Usuário com texto longo/zoom deve concluir a tarefa sem controles ocultos.
3. Viewer/launcher não podem ganhar poderes por rearranjo de UI.
4. Nova captura progressiva deve conservar conteúdo e foco após erro; nada de fechamento silencioso.
5. Clientes com PWA antigo ou storage indisponível devem continuar a entrar, navegar e enviar despesas.

## 8. Dependências e decisões pendentes

- Aprovação da direção, protótipos e política PWA de dispensa por 30 dias.
- Reconciliação de alterações locais de outras sessões.
- Ambiente isolado com dados e papéis de teste; não exigir credenciais de produção em chat.
- Disponibilidade de dispositivos físicos e sessão autorizada para smoke somente leitura.
- Método de execução escolhido pelo usuário.
- Sem prazo fechado até baseline e protótipos: estimativas precisam considerar homologação, revisão e eventual trabalho concorrente.

## Referências operacionais

- [Auditoria](<../../auditoria-frontend-premium.md>)
- [Procedimento oficial de deploy](<../../operations/deploy.md>)
- [Registro de ambiente/releases](<../../operations/environment-record.md>)
- [Configuração Playwright](<../../../playwright.config.ts>)
- [Scripts e versões](<../../../package.json>)
