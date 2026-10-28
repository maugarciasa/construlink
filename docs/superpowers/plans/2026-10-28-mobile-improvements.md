# Mobile Improvements Implementation Plan

Melhorias para experiência móvel (mobile-native) do Construlink, com foco em ergonomia, canteiro de obras, gestos e sensação de aplicativo instalado.

## Visão Geral das Tarefas

1. **Task 1: Feedback Tátil e Háptico (`src/lib/haptics.ts`)**
   - Criar módulo utilitário `triggerHaptic(type)` com suporte a `navigator.vibrate`, tipos seguros e degradação suave quando não suportado ou se `prefers-reduced-motion` estiver ativo.
   - Conectar o feedback háptico ao salvar despesa, ao concluir leitura de nota fiscal por IA e ao marcar despesa como paga.
   - Teste unitário para `haptics.ts`.

2. **Task 2: Teclados Virtuais Especializados (`inputMode`) e Estilos Anti-pull-to-refresh**
   - Adicionar `inputMode="decimal"` nos campos monetários (R$).
   - Adicionar `inputMode="numeric"` em parcelas, chave NFe e campos numéricos.
   - Adicionar `overscroll-behavior-y: contain` em diálogos, gavetas e na área de formulário para evitar pull-to-refresh acidental durante preenchimento.

3. **Task 3: Captura Direta pela Câmera Traseira (`capture="environment"`)**
   - Em `receipt-options.tsx`, fornecer gatilho dedicado "Tirar foto" com `capture="environment"` para abrir a câmera traseira de forma instantânea em celulares no canteiro, mantendo a opção de "Anexar arquivo/galeria".

4. **Task 4: Bottom Sheet com Gesto de Arrastar para Fechar no Menu Móvel**
   - Em `mobile-navigation.tsx`, adicionar indicador visual de puxar (drag handle) e suporte a gestos de toque (`touchmove` / `touchend`) para fechar puxando para baixo (*drag-to-dismiss*).
   - Ajustar animações e classes CSS no `globals.css`.

5. **Task 5: Chips de Filtro Rápido na Listagem de Despesas**
   - Em `src/app/(private)/obras/[workId]/despesas/page.tsx`, adicionar barra horizontal de chips com atalhos rápidos com um toque: "Todas", "A pagar", "Pagas", "Este mês".
   - Facilita a consulta com apenas uma mão pelo polegar sem precisar abrir o `<select>`.

6. **Task 6: Atalhos no Ícone do App (PWA App Shortcuts)**
   - Em `src/app/manifest.ts`, adicionar `shortcuts` para permitir abrir diretamente ações prioritárias: "Nova despesa" e "Minhas obras" a partir do ícone na tela inicial do celular.

7. **Task 7: Refinamento de Microinterações de Toque (`:active`)**
   - Em `globals.css`, adicionar feedback visual ativo nos botões e no FAB inferior (`active:scale-[0.98]`, resposta instantânea ao toque).
