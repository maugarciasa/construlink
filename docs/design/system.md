# Design system — Construlink

Interface para uma pessoa proprietária acompanhar a própria construção. A linguagem vem de desenhos de obra, acabamentos minerais e registros financeiros: hierarquia tipográfica e linhas orientam a leitura; cartões só agrupam conteúdo quando isso ajuda a comparação.

## Direção

Paleta base, seis cores nomeadas:

| Token | Hex | Uso |
|---|---:|---|
| Calcário | `#F4F6F2` | Fundo claro |
| Gesso | `#FFFFFF` | Superfície clara |
| Basalto | `#18231E` | Texto claro |
| Pinhal | `#145C4D` | Ação e navegação ativa claras |
| Noite | `#101815` | Fundo escuro |
| Jade | `#8CCFB5` | Ênfase e navegação ativa escuras |

Manrope variável, pesos 400–800, é distribuída localmente pelo pacote OFL. O mesmo tipo atende interface e títulos; valores usam algarismos tabulares. Escala tipográfica: 12, 13, 15, 18, 24, 30 e 36 px. Largura de leitura controlada, alinhamento à esquerda e espaçamento em múltiplos de 4 px.

## Estrutura

Desktop mantém navegação fixa, contexto no cabeçalho e conteúdo em fluxo à esquerda. Em largura móvel (< 768 px), a navegação vai para a barra inferior (Resumo, Despesas, botão central Nova despesa, Orçamento, Mais); o "Mais" abre o drawer modal com as demais seções. O cabeçalho móvel só tem marca e tema. Ações que o botão central já oferece não se repetem no topo da página. Tabelas viram lista de cartões abaixo de 1024 px; na lista de despesas e na de obras o cartão inteiro abre o item, e só os botões dentro dele ficam por cima. Os rótulos apontam somente para rotas existentes.

```text
1440 px
┌───────────────┬───────────────────────────────────────────────────┐
│ marca         │ contexto                         tema  usuário    │
│               ├───────────────────────────────────────────────────┤
│ Obras         │ título e explicação                              │
│ Nova obra     │ conteúdo principal, alinhado à esquerda            │
│ obra atual    │                                                   │
│ Configurações │                                                   │
└───────────────┴───────────────────────────────────────────────────┘

360 px
┌──────────────────────────────────────────┐
│ Construlink                        tema    │
├──────────────────────────────────────────┤
│ título e conteúdo em coluna única         │
├──────────────────────────────────────────┤
│ Resumo  Despesas  (+)  Orçamento  Mais    │
└──────────────────────────────────────────┘
     "Mais" abre o drawer modal sobre a página
```

## Tokens semânticos

`--canvas`, `--surface`, `--surface-soft`, `--text`, `--muted`, `--line`, `--accent`, `--action`, `--focus`, `--danger`, `--success` e `--warning` adaptam light/dark. Usar tokens em componentes novos; evitar cores de tema fixas.

## Contraste medido

Razões abaixo usam luminância relativa sRGB e fórmula WCAG 2.2. Texto normal requer pelo menos 4,5:1; foco e ícones essenciais requerem 3:1.

| Par | Claro | Escuro | Critério |
|---|---:|---:|---|
| Texto principal / fundo | 14,88:1 | 16,33:1 | 4,5:1 |
| Texto secundário / superfície | 7,17:1 | 8,98:1 | 4,5:1 |
| Ação / texto branco | 7,87:1 | 6,83:1 | 4,5:1 |
| Foco / fundo | 5,96:1 | 12,12:1 | 3:1 |
| Borda de controle / superfície | 3,27:1 | 3,01:1 | 3:1 |
| Borda de controle / fundo | 3,01:1 | 3,33:1 | 3:1 |

Playwright calcula os pares com os tokens CSS computados em cada tema e reprova valores abaixo dos limites. Razões foram arredondadas a duas casas.

## Componentes e conteúdo

`src/components/ui/` oferece botão (`danger-soft` para o gatilho de exclusão; o vermelho sólido fica na confirmação), campo, mensagem de erro, estado vazio, skeleton, tabela horizontalmente rolável e texto numérico tabular. Labels permanecem visíveis; `FieldError` deve ter `id` único, e o controle deve referenciá-lo em `aria-describedby` e marcar `aria-invalid`.

Skeleton comunica carregamento sem mostrar valor estimado. Estados vazios explicam próxima ação. Erros dizem o que falhou e como continuar. Valores financeiros não são inventados para preencher gráficos ou tabelas.

## Teclado, tema e movimento

O primeiro foco da área privada é “Ir para conteúdo”. O drawer usa `<dialog>.showModal()`, inicia o foco na primeira rota, retém Tab, fecha com Escape e devolve foco ao "Mais". Controle de tema é um switch nomeado; guarda `light` ou `dark` em `localStorage`.

Playwright verifica 360, 390, 768 e 1440 CSS px nos dois temas (`accessibility.spec.ts`) e, em `frontend-audit.spec.ts`, 320, 375, 390, 430 e 768 px: axe WCAG 2.2 AA, rolagem lateral, controles com menos de 44 px de altura, valores partidos em duas linhas e células de cartão que se sobrepõem. A verificação de zoom usa 720 CSS px como equivalente de reflow a 200% sobre viewport de 1440 px; Playwright não controla diretamente o zoom da interface do navegador. Movimento reduzido limita animações e transições a duração imperceptível.

## Crítica da direção

Descartamos o conjunto recorrente de fundo creme, serifa de exibição e terracota, além da grade de cartões idênticos com sombra cinza. A assinatura visual usa verde-petróleo, Manrope local, superfícies minerais e navegação editorialmente discreta. Contraste, foco e leitura numérica têm prioridade sobre ornamento.
