# Especificação: Otimização Mobile-First do Construlink (App PWA & Thumb Zone)

> **Data:** 2026-09-30  
> **Status:** Aprovado  
> **Contexto:** 99% dos acessos serão realizados via celular (smartphones no canteiro de obras e uso diário).  

---

## 1. Objetivos e Critérios de Sucesso

1. **Ergonomia e Área do Polegar (Thumb Zone):**
   - Usuário consegue navegar entre as áreas críticas da obra sem esticar o polegar até o topo da tela.
   - Implementação de **Mobile Bottom Navigation Bar** fixa com 5 abas principais na obra e 3 na raiz.
   - Botão central de **Ação Rápida** abre painel inferior (Bottom Sheet) para lançar despesas, escanear notas e comprovantes em 1 toque.
2. **Aparência Nativa e Eliminação de Fricções Mobile:**
   - Viewport configurado com `viewportFit: "cover"`, `width=device-width`.
   - Campos de formulário (`input`, `select`, `textarea`) com `font-size >= 16px` no mobile para eliminar 100% do auto-zoom forçado do iOS Safari.
   - Suporte completo a Safe Areas do iPhone (Notch, Dynamic Island e Home Indicator Bar) com `env(safe-area-inset-bottom)` e `env(safe-area-inset-top)`.
   - Espaçamento inferior de segurança (`padding-bottom: calc(4.75rem + env(safe-area-inset-bottom))`) em todo o layout de conteúdo para que nenhum botão ou formulário fique escondido atrás da barra fixa.
3. **Apresentação de Dados Mobile-First (Cards):**
   - Transformação das tabelas com rolagem horizontal em Cards Verticais táteis no mobile (`@media (max-width: 48rem)`), com destaque de valores monetários, status e botões de ação com alvos de toque mínimos de 44px.
4. **Validação Visual e Funcional:**
   - Verificação com `agent-browser` emulando dispositivo móvel (ex: iPhone viewport 390x844).
   - Testes unitários e typecheck 100% verdes.

---

## 2. Arquitetura e Componentes

### 2.1 Shell & Viewport
- **`src/app/layout.tsx`:** Atualizar objeto `viewport` do Next.js 16 para incluir `width: "device-width"`, `initialScale: 1`, `maximumScale: 5`, `viewportFit: "cover"`.
- **`src/app/globals.css`:**
  - CSS Custom Properties para safe-areas (`--sab`, `--sat`).
  - Regra de mídia mobile forçando `16px` em inputs e selects.
  - Regra de padding do container `.app-content` no mobile para respeitar a altura do bottom bar.

### 2.2 Navegação Inferior Móvel (`MobileBottomBar`)
- **`src/components/layout/mobile-bottom-bar.tsx`:**
  - Client component que detecta o caminho atual (`usePathname`).
  - **Modo Obra (`/obras/[workId]/*`):**
    1. **Início** (`LayoutDashboard`) -> `/obras/[workId]`
    2. **Financeiro** (`Landmark`) -> `/obras/[workId]/financeiro`
    3. **+ Ação Rápida** (`Plus` ou `Zap`) -> Dispara `QuickActionSheet`
    4. **Evolução** (`Activity`) -> `/obras/[workId]/evolucao`
    5. **Mais** (`Menu`) -> Dispara menu drawer com demais seções (Compras, Profissionais, Documentos, Comprovantes, Referências, Relatórios, Configurações)
  - **Modo Global (`/obras`, `/configuracoes`, etc.):**
    1. **Minhas Obras** (`House`) -> `/obras`
    2. **+ Nova Obra** (`Plus`) -> `/obras/nova`
    3. **Configurações** (`Settings2`) -> `/configuracoes`
  - Renderizado apenas em `@media (max-width: 47.999rem)` / mobile.
  - Inserido no `PrivateLayout` (`src/app/(private)/layout.tsx`).

### 2.3 Bottom Sheet de Ações Rápidas (`QuickActionSheet`)
- **`src/components/layout/quick-action-sheet.tsx`:**
  - Drawer inferior modal com backdrop e fechamento por toque ou ESC.
  - Itens rápidos:
    - 💰 **Nova Despesa** (`/obras/[workId]/financeiro/novo`)
    - 📸 **Escanear Comprovante** (`/obras/[workId]/comprovantes`)
    - 🛒 **Nova Compra / Cotação** (`/obras/[workId]/compras`)
    - 📈 **Registrar Evolução** (`/obras/[workId]/evolucao`)

### 2.4 Drawer Refinado "Mais Opções"
- Integração harmoniosa com `MobileNavigation` existente, permitindo que a aba "Mais" do bottom bar acione as rotas secundárias da obra sem poluir a barra principal.

### 2.5 Responsividade de Dados e Tabelas
- **`src/app/globals.css` e `src/modules/finance/finance.css`:**
  - Estilos responsivos para `.data-table` e `.finance-table` transformando registros em blocos de cartões fáceis de ler no celular sem rolagem horizontal truncada.
  - Aumento da área de toque para botões inline de pagamento e detalhes.

---

## 3. Verificação e Testes
- Testes unitários para utilitários de navegação e componentes.
- Validação com `npm run typecheck`, `npm run lint`, `npm run test:unit`.
- Validação no navegador móvel usando o `npx agent-browser` com emulação de viewport mobile.
