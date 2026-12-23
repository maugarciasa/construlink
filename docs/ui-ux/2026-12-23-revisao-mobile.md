# Revisão de UI/UX no mobile e plano de correção (23/12/2026)

Checklist: skill `ui-ux-improvement` (52 regras). Medido em 375×812 com dados realistas (16 despesas, 3 a pagar, 4 fases, 3 itens de estoque), e em 320, 360 e 412 px para quebras de valor. 25 rotas e 15 estados (gaveta, diálogos, filtros, erros, sucesso, tema escuro).

**Veredito:** a base é sólida (alvos de 44 px, contraste, rótulos, sem rolagem lateral). O que atrapalha é excesso de formulário aberto antes do conteúdo, dinheiro quebrado no meio no Orçamento e ações sem retorno ou sem saída.

## Ambiente e compatibilidade

Web/PWA, Next.js 16, React 19, Tailwind 4, sem biblioteca de animação. `prefers-reduced-motion` já é respeitado.

- ✅ Aplica direto: 1, 8, 9, 10, 12, 13, 14, 21, 22, 24, 25, 28, 29, 31, 33, 40, 51, 52.
- 🔧 Com adaptação: 6 e 14 no diálogo, com `@starting-style` (a gaveta já usa); sem suporte, abre sem animação.
- ⛔ Fica de fora: 2, 5, 11, 15 a 18, 41, 44, 48 e 50. Pedem biblioteca nova ou enfeitam telas de uso repetido (regra 7).

## Achados

Impacto: A = trava ou engana; M = atrasa; B = acabamento.

| ID | Regra | Onde | Evidência | Impacto |
|----|-------|------|-----------|---------|
| F01 | 28 | Orçamento, "Visão do orçamento" | `R$ 53.385,56` quebra em duas linhas em 320, 360, 375 e 412 px | A |
| F02 | 31 | Entrar | "Biometria ou Passkey" nunca autentica: todo caminho de `handleBiometricLogin` termina em erro e manda usar uma opção que não existe em Minha conta | A |
| F03 | 29, 30 | Nova despesa | 5 campos opcionais de produto abertos por padrão; "Salvar despesa" fica fora da primeira tela | A |
| F04 | 29 | Documentos, Cotações, Estoque, Diário | formulário de cadastro sempre aberto ocupa a primeira tela, antes da lista | A |
| F05 | 29 | Estoque, Medição | formulário repetido aberto em cada item (Estoque com 3 itens: 3,9 telas) | A |
| F06 | 1, 40 | Despesas | "Marcar como paga" some sem confirmar nada; o componente desmonta antes do efeito de sucesso | A |
| F07 | 9 | Categorias | excluir não pede confirmação, ao contrário das outras telas | A |
| F08 | 28 | Relatórios | trocar o filtro e baixar sem "Aplicar filtros" gera arquivo com o filtro antigo | A |
| F09 | 24 | Cronograma | percentual quebra ("100" / "%") e a barra usa verde e cinza do navegador, fora dos tokens | M |
| F10 | 22 | global | `.app-content li` pinta fundo e raio em toda lista: pílulas brancas no guia de instalação, linhas curvas na Previsão | M |
| F11 | 52 | Estoque, Cotações | selo esticado na largura da célula e desalinhado 8 px | M |
| F12 | 21 | Barra inferior | rótulo "Nova despesa" encosta em "Orçamento" em 360 px e fica fora da linha dos outros | M |
| F13 | 52 | Nova/Editar despesa | título alinhado à direita, único no app; ícone de Produtos sozinho numa linha; dica do campo Descrição cortada | M |
| F14 | 24 | Nova despesa, escuro | "Foto" e "Áudio" com caixa dupla | M |
| F15 | 28, 30 | Despesas | a primeira despesa começa em y≈444 | M |
| F16 | 28 | Profissionais | cartões repetem campos vazios ("—"); "Combinar valor" no fim da lista | M |
| F17 | 24, 31 | Entrar, Cadastrar, Recuperar | 3 estilos para ações do mesmo nível; "Criar conta" duplicado; "Instruções enviadas" antes de enviar | M |
| F18 | 25 | Cronograma, Estoque, Documentos, Categorias, Diário, Profissionais, Medição | excluir em vermelho preenchido em cada cartão disputa com a ação principal | M |
| F19 | 51 | formulários | rótulo a 13-14 px do campo e quase o mesmo até o próximo campo | M |
| F20 | E | Assistente, Avisos, Notas | estados vazios sem saída; texto técnico ("Configure as chaves") para o usuário final | M |
| F21 | 36 | Notas, Relatórios, filtros | texto do campo em seminegrito, herdado do rótulo | B |
| F22 | 22, 24 | Resumo | "Previsto e gasto por categoria" sem cartão; título com peso menor que nas outras páginas | B |
| F23 | 28 | Transparência | total, pago e a pagar empilhados em 3 cartões inteiros | B |
| F24 | 52 | Medição | separador "·" solto no fim da linha | B |
| F25 | 14 | Diálogos | aparecem sem transição | B |

## Plano

Regras gerais: tokens CSS existentes, sem dependência nova, sem mudança de banco nem de contrato de Server Action, alvo mínimo de 44 px, claro e escuro, desktop (≥1024 px) sem regressão. Texto em português. Teste que muda por decisão de UI é atualizado; nunca removido para passar.

### Lote A: base visual (`globals.css`, `components/`, Resumo, Orçamento, Cronograma, Transparência, Profissionais, Medição)

- **F01** `budget.module.css`: valor nunca quebra. No celular, uma linha por valor (rótulo à esquerda, valor à direita, `white-space: nowrap`); três colunas só a partir de onde couber R$ 1.234.567,89.
- **F05 (Medição)** "Registrar medição" e "Liberar pagamento" em `Disclosure`; a primeira abre sozinha se o profissional não tem medição.
- **F09** `phase-list.tsx`: classe `budget-progress`; percentual com `white-space: nowrap` e `tabular-nums`.
- **F10** remover a regra global `.app-content li` e dar fundo e raio só às listas de cartões que dependiam dela. Conferir toda tela com `<li>`; limpar os `!rounded-none !bg-transparent` que só a anulavam.
- **F11** selo dentro de `.data-table-stack td` com `justify-self: start` e sem margem esquerda.
- **F12** rótulo visível "Nova" (nome acessível continua "Nova despesa"), mesma fonte e linha de base dos outros.
- **F14** a regra do escuro não pode vencer `.receipt-quick .ui-button-secondary`.
- **F16** células "—" somem no celular (`data-empty`); "Combinar valor" em `Disclosure` acima da lista.
- **F18** excluir em linha de lista fica discreto: sem fundo nem borda, ícone em `--danger-text`; o vermelho preenchido fica no diálogo.
- **F19** rótulo a 8 px do campo; campos irmãos a 16-20 px; ajuda e erro a 4 px do campo.
- **F21** `.ui-input` com peso próprio.
- **F22** seção em cartão; título com o peso padrão.
- **F23** total em cima; pago e a pagar lado a lado.
- **F24** remover o separador.
- **F25** `.app-dialog`: opacidade e `scale(0.97)` em 180 ms na entrada, 120 ms na saída; sem escala em `prefers-reduced-motion`.

O componente compartilhado `Disclosure` (`src/components/ui/disclosure.tsx`) já estará pronto: `<details>` nativo com `summary` de 44 px.

### Lote B: telas de cadastro (Documentos, Cotações, Estoque, Diário, Relatórios, Notas, Categorias, Assistente, Avisos)

- **F04** formulário em `Disclosure` ("Novo documento", "Nova cotação", "Novo item", "Novo registro"): aberto com lista vazia, fechado quando há itens. "Nova fase" do Cronograma segue o mesmo padrão, acima da lista.
- **F05 (Estoque)** "Registrar entrada ou saída" em `Disclosure` por item.
- **F07** confirmação com `ConfirmDialog`, no padrão das outras exclusões.
- **F08** baixar usa sempre os filtros que estão na tela, sem passo de aplicar.
- **F20** Assistente e Avisos dizem o que aconteceu, sem termo técnico, e oferecem um caminho; Notas vazia leva a "Lançar despesa".

### Lote C: despesa e acesso (Nova/Editar despesa, Despesas, Entrar, Cadastrar, Recuperar)

- **F02** remover o botão e o código que só servia a ele.
- **F03** produtos recolhidos numa linha "Detalhar produtos (opcional)". Um toque abre o mesmo editor; abre sozinho quando há item preenchido (nota, áudio, rascunho, edição) ou erro nos itens. O dado enviado não muda.
- **F06** aviso `role="status"` "<descrição> marcada como paga.", visível por cerca de 4 s acima da barra inferior.
- **F13** voltar e título à esquerda; ícone na linha do rótulo; dica curta em Descrição.
- **F15** legenda da tabela só para leitor de tela no celular, menos espaço entre blocos e "Filtros" discreto.
- **F17** ações secundárias com um estilo só; sem "Criar conta" duplicado; sem selos que não informam.

## Critérios de aceite

1. Nenhum valor em dinheiro, percentual ou data quebra em 320, 360, 375 e 412 px; sem rolagem lateral.
2. Rótulos da barra inferior com 4 px ou mais entre si em 360 px.
3. Em 375×812: "Salvar despesa" dentro da primeira tela; primeira despesa em y ≤ 380; Estoque com 3 itens em até 2 telas; primeiro item da lista visível na primeira tela em Documentos, Cotações, Estoque e Diário.
4. `lint`, `typecheck`, `test:unit`, `build` e os E2E mobile das telas alteradas verdes.
5. Claro e escuro conferidos por imagem em 375×812; 1366×768 e 1440×900 sem regressão.

## Não avaliado

- Leitura de nota por IA, áudio, assistente e push: sem chaves na stack local.
- Google e Apple no login: dependem da configuração do Supabase de produção.
- "Mínimo 6 caracteres" na senha: o Supabase local exige 12; falta conferir o valor de produção antes de mudar o texto.
- Aparelho físico: medido em Chromium com emulação de celular.
