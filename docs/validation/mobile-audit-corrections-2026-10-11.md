# Auditoria e correções mobile — 11/10/2026

Branch: `codex/correcao-frontend-design`. Integração de `origin/main` em `4476434`, incluindo a base publicada `46d731b`. As cinco correções anteriores de design permanecem em `0bbd94c`.

Status: concluído localmente; auditoria, correções e validações aprovadas.

## Cobertura

Direção da skill `frontend-design`: preservar azul/marinho e Manrope, priorizando leitura de valores, alcance das ações e manutenção do preenchimento. A navegação continua com dialog nativo, filtragem por papel, foco e barra inferior existentes.

A matriz Chromium percorreu 311 combinações de rota, dimensão, tema e estado: 64 públicas e 247 dos módulos. Dimensões: 320 × 740, 390 × 844, 430 × 932 e 844 × 390; temas claro e escuro.

- Público: início, entrar, cadastrar, recuperar senha, privacidade, página inexistente, transparência inválida e convite inválido. O último redireciona para entrar; o relatório registra a URL efetiva.
- Autenticado: obras, conta, avisos, atualizar senha, convite e transparência válida; resumo, despesas, nova despesa, edição, categorias, orçamento, notas, profissionais, medição, documentos, cotações, estoque, relatórios, diário e cronograma.
- Estados: módulos preenchidos com nomes e observações longos, pagamentos pendentes, documento a vencer, duas propostas, estoque negativo e saldo abaixo do mínimo; oito módulos vazios; opções de despesa, edição de estoque, menu e dialog de nova obra abertos. Notas incluem foto enviada pela interface.
- Fluxos funcionais: criar/editar/excluir, arquivar/reativar, parcelas, orçamento, NF-e, leitura simulada de fotos e voz, respostas atrasadas, fotos grandes, downloads Excel/PDF, convites, papéis de leitura e lançador, registro com foto, medição/pagamento, movimento de estoque, uso offline e logout. Os usuários secundários também recebem o perfil mobile no gate.

A inspeção automática verifica axe com tags WCAG 2.2 AA e boas práticas, rolagem horizontal do documento, controles fora da largura, área mínima de 44 px dos controles examinados e fonte mínima de 16 px nos campos. Alvos de 44 px são o critério ergonômico do projeto; ausência de violações automatizadas não substitui uma certificação de acessibilidade.

## Achados corrigidos

| Achado reproduzido | Antes | Correção |
|---|---|---|
| Opções do link público | Labels de checkbox com 20 px de altura | Área clicável de pelo menos 44 px, incluindo texto |
| Editar item de estoque | Summary com 20–40 px | Summary com altura mínima de 44 px e conteúdo centralizado |
| Liberar pagamento | Botão compacto com 34 px | Botões compactos com pelo menos 44 px em telas pequenas ou com toque |
| Erro no cronograma | Nome, datas e andamento apagados após rejeição do servidor | `keepFieldsOnSubmit` preserva campos; chave muda somente após salvar |
| Erro no diário antes de gravar | Nota, clima, pessoas e seleção/label de foto apagados | Campos e seleção permanecem; formulário limpa após salvar |
| Tema escolhido no app | Metadados mantinham a cor vinculada ao tema do sistema | `theme-color` sincroniza com `--canvas` do tema escolhido, inclusive ao recarregar |

O diário preserva a distinção entre rejeição anterior à gravação e sucesso parcial: quando o servidor devolve um id de entrada criada e erro de foto, mantém a mensagem e limpa o formulário. Um teste envia PNG com conteúdo incompatível, verifica uma única entrada persistida e o formulário limpo. Também há regressões de erro depois de um sucesso anterior.

O aviso inicial de campos menores que 16 px apareceu somente depois de capturas completas em landscape. A medição dos dois temas foi separada das capturas: os 311 estados passaram sem esse aviso, mantendo a regra CSS existente de 16 px. Não foi tratado como defeito do produto.

## Ambiente e reprodução

`npm run test:mobile` prepara e encerra exclusivamente `construlink-mobile-gate`: API 58521, banco 58522, correio 58524 e app 3121. Um lock entre checkouts rejeita execução concorrente; o runner recusa adotar containers existentes e valida o projeto de origem antes de preparar migrations e resetar somente o stack criado por ele. URL de Auth é restrita ao loopback e à porta do perfil. Os perfis local padrão e de navegação permanecem separados.

O comando padrão executa os 51 testes Chromium em perfil Pixel 7 e uma seleção complementar de quatro testes WebKit em perfil iPhone: matriz pública, regressões de formulário/tema e navegação. Requer Docker e os navegadores Playwright instalados. É possível selecionar arquivos com `CONSTRULINK_MOBILE_FILES`; `CONSTRULINK_MOBILE_WITH_WEBKIT=1` acrescenta a seleção WebKit à revalidação direcionada.

Evidências locais, ignoradas pelo Git:

- `.superpowers/mobile-audit/public-before.json` e `modules-before.json`: primeira matriz com os alvos pequenos.
- `.superpowers/mobile-audit/public.json` e `modules.json`: matriz Chromium após correções, com URL efetiva e capturas em 390 e 844 px.
- `.superpowers/mobile-audit/webkit/`: matriz pública complementar.
- `.superpowers/mobile-gate-broad.log`, `mobile-gate-focused.log`, `mobile-gate-final.log` e `mobile-gate-webkit.log`: rodadas funcionais e revalidações.

## Validação

- Matriz Chromium: 311 estados sem achados pelos critérios examinados.
- Unitários: 441 aprovações em 76 arquivos, incluindo três testes dos guardas de isolamento.
- Lint e tipos: aprovados no estado final.
- E2E Chromium: 51 casos distintos aprovados entre a rodada ampla e as revalidações direcionadas. A rodada ampla teve 46 aprovações e cinco falhas de roteiro; depois, sete de nove casos passaram, e os dois restantes passaram na última revalidação. Falhas de roteiro corrigidas: menu fechado, espera do login antes da rota privada compilar, selector de label duplicado, cabeçalho oculto alterando índices de linhas e labels gerados pelo CSS participando do nome acessível das células.
- WebKit: quatro casos distintos aprovados, incluindo matriz pública de 64 estados sem achados. A primeira seleção aprovou a matriz, mas interagiu cedo demais em três casos. Aguardar o efeito de montagem do tema privado, como sinal de hidratação, fez os três passarem sem alteração adicional do produto.
- Total da inspeção de telas: 375 estados entre os dois engines, sem achados pelos critérios examinados. WebKit complementa a cobertura focada; a matriz de todos os módulos é Chromium.
- `npm run build`: aprovado, Next.js 16.3.8. Log em `.superpowers/mobile-build.log`.

## Limites e entrega

As provas são locais e em navegador emulado. Aparelho físico, teclado do sistema, câmera/microfone reais, instalação pelo sistema operacional e entrega de notificações push não foram testados. O ambiente sem VAPID cobre o estado de avisos indisponíveis; mídias e oferta de instalação usam fixtures/eventos sintéticos. As preferências de transparência/contraste via CDP ficam restritas ao Chromium; movimento reduzido e navegação são examinados nos dois engines.

Alterações entregues na branch local acima, preservando o checkout principal e os ambientes de outras tarefas. Esta rodada não publica uma release.
