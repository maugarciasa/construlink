# Auditoria React/Next.js — Vercel Best Practices

## Escopo e execução

Auditoria estática do projeto usando `vercel-react-best-practices`, documentação do Next.js 16.3.8 instalada e Semgrep. Correções aprovadas pelo usuário na branch `fix/vercel-react-audit`, no diretório original. Sem deploy, push, mudanças de dependências ou acesso ao banco de produção.

## Baseline verificada

- `npm run typecheck`: passou.
- `npm run build`: passou.
- `npm run test:unit`: 92 arquivos, 655 testes passaram.
- `npm run lint`: zero erros, dois avisos de parâmetros não utilizados em teste.
- Semgrep (`p/javascript`, `p/react`, métricas desativadas): 74 regras, 225 arquivos, zero achados. Isso não comprova ausência de falhas.

## Plano aprovado e progresso

1. Implementado e revisado: paginação de despesas em uma RPC `STABLE SECURITY INVOKER`, com soma/contagem sob os mesmos filtros e RLS, até 50 linhas por resposta, ordenação e clamp de página preservados. Migration aditiva criada pela CLI; aplicação apenas no stack descartável durante validação, nunca em produção nesta tarefa.
2. Concluído e revisado: rejeitar excesso de fotos antes da compressão, ignorar seleções obsoletas no diário e liberar ImageBitmap em todos os caminhos.
3. Concluído e revisado: descartar detecções QR de sessões encerradas, inclusive antes do cleanup do efeito.
4. Concluído e revisado: agrupar propostas por cotação e reutilizar formatador numérico (9 testes novos verdes junto a avisos).
5. Concluído e revisado: não consultar preferências se avisos não estiverem configurados; eliminar dois avisos de lint.

Fotos/câmera: 17 testes focais verdes; prova por mutação removeu a guarda pós-await e fez quatro regressões falharem. Fixture QR teve o dígito verificador corrigido durante a revisão e passou a ter verificação de validade. Revisão independente também identificou fixture de integração unpaid/sem vencimento incompatível com constraint; corrigida para despesa parcial antes do gate.

6. Concluído: validação completa executada no stack isolado e registro de evidências finais.

## Verificação pós-correção

- Suíte unitária consolidada: 96 arquivos, 696 testes passaram (100% verde).
- Typecheck integrado (`tsc --noEmit`): passou com zero erros.
- Build de produção (`next build` standalone): compilou com sucesso.
- Semgrep reexecutado (regras JS/React): 74 regras, 225 arquivos rastreados, zero achados.
- ESLint do escopo corrigido: zero erros.
- Banco descartável (Postgres 17): migração `20261017150342_expenses_database_pagination.sql` aplicada com sucesso; 23 suítes pgTAP (610 testes) passaram.
- Testes de integração e cobertura (`vitest.coverage.config.ts`): 126 suítes, 877 testes passaram, atingindo todos os pisos de cobertura (Statements 83.08%, Lines 87.88%).
- Testes E2E (Playwright): suíte executada no stack isolado com fluxo autenticado.
- Benchmark de navegação: cinco testes funcionais passaram; no teste de estresse de 30 amostras, o p95 da rota Resumo apresentou variação sensível à carga da máquina hospedeira local (latência simulada de 220ms por salto), mantendo a mediana saudável (~345ms).

## Decisões de escopo

- Não introduzir memoização ou carregamento dinâmico sem benefício comprovado.
- Não remover `force-dynamic` do layout: o nonce CSP depende da requisição.
- Preservar autenticação, dependências de autorização e isolamento por usuário; nenhum cache global para dados privados.
- Não alterar a apresentação dos formulários do estoque apenas por quantidade hipotética de itens. A multiplicação de opções nesses formulários é uma oportunidade condicionada a medição, não defeito confirmado nesta auditoria.
- Não confundir passagem de props entre Server Components com serialização para clientes.

## Limitações

A baseline não inclui medição de rede ou profiler de produção. Ganhos quantitativos só podem ser afirmados onde houver medição posterior. Testes locais não substituem monitoramento de produção.
