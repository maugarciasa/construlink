# Construlink — auditoria frontend e direção premium

## Escopo e método
Auditoria somente leitura do produto. Inspeção no navegador de https://construlink.nallon.com.br: landing desktop 1440px, mobile 390px, landing e login em 320px; cadastro, recuperação e privacidade em mobile. Inspeção estática do sistema visual, componentes, navegação, autenticação e páginas internas. Sem sessão autenticada: fluxos privados, permissões e estados com dados não foram validados em execução. Sem testes de desempenho, leitor de tela ou aparelho físico. Nenhuma alteração em código, banco ou produção. Capturas registram o estado observado, que pode diferir do checkout.

## Diagnóstico executivo
O produto já tem uma base funcional organizada. A aparência genérica vem da composição e do acúmulo de recursos visuais: hero centralizado, selo uppercase, gradiente radial, CTAs azuis com sombras coloridas, caixas de ícones e três cartões equivalentes. Essa avaliação é estética, não uma prova de que a interface foi feita por IA. A página descreve o aplicativo sem mostrar a experiência: falta uma demonstração concreta da obra, despesas e orçamento. Premium aqui significa informação legível, consistência, precisão e confiança, não mais efeitos.

## Achados visuais

| Prioridade | Evidência | Diagnóstico | Recomendação |
|---|---|---|---|
| Alta | [Landing:56–67](<../src/app/page.tsx#L56-L67>) | Hero e selo reproduzem fórmula de landing genérica; o selo descreve uma categoria abstrata, não um benefício. | Composição editorial com texto e demonstração real do produto, sem selo promocional. |
| Alta | [Landing:93–139](<../src/app/page.tsx#L93-L139>) | Recursos repetidos em microbadges e cartões; nenhuma visualização do aplicativo. | Substituir repetição por fluxo nota → conferência → orçamento, usando UI existente e dados demonstrativos claramente identificados. |
| Alta | [Botões:767–778](<../src/app/globals.css#L767-L778>) | Sombra azul e brilho interno em ações comuns elevam ornamentação e competição. | Botão sólido, sombra mínima; destaque pela importância da ação, não por brilho. |
| Média | [Títulos:1025–1049](<../src/app/globals.css#L1025-L1049>) | Títulos e eyebrows peso 800; uppercase e tracking recorrentes tornam muitas informações enfáticas. | Títulos 600–700, corpo 400–500, labels discretos; reservar display forte à landing. |
| Média | [Login:25–48](<../src/app/entrar/page.tsx#L25-L48>) e [AuthCard:24–51](<../src/modules/auth/auth-card.tsx#L24-L51>) | Gradiente, ícone com gradiente, uppercase, selo de segurança, tabs e convite de cadastro redundante. | Marca estável, formulário limpo e um único mecanismo claro de alternância entrar/cadastrar. |
| Média | [Navegação:32–47](<../src/components/layout/navigation-links.tsx#L32-L47>) | Muitas áreas no mesmo conjunto; o trabalho principal disputa espaço com áreas ocasionais. | Agrupar Financeiro, Obra e Gestão; preservar acesso rápido a Resumo, Despesas e Orçamento. Recomendação a validar com usuários. |
| Média | [Resumo:136–145](<../src/app/(private)/obras/[workId]/page.tsx#L136-L145>) e [Ajustes:41–100](<../src/modules/works/work-settings.tsx#L41-L100>) | Resumo inclui renomear, compartilhar, links públicos, arquivar e excluir. | Ajustes em destino próprio ou disclosure; resumo deve responder quanto gastou, quanto falta e qual a próxima pendência. |

## Achados técnicos e acessibilidade

1. **P1 — cabeçalhos de tabela ocultos semanticamente:** [CSS:1434–1435](<../src/app/globals.css#L1434-L1435>) usa display:none no thead do layout empilhado. [TableCell:35–38](<../src/components/ui/table.tsx#L35-L38>) usa data-label para rótulos visuais; isso não conserva a associação original de cabeçalhos. Preservar o thead visualmente escondido e verificar coluna/valor com leitor de tela em mobile.
2. **P2 — recuperação de falha excepcional no auth:** [Login:19–26](<../src/modules/auth/login-form.tsx#L19-L26>), [cadastro:26–45](<../src/modules/auth/signup-form.tsx#L26-L45>) e [senha:27–29](<../src/modules/auth/password-update-form.tsx#L27-L29>) aguardam imports/SDK sem finally para limpar pending. Rejeição excepcional pode prender o botão desabilitado. Erros normais retornados pelo SDK já são tratados.
3. **P2 — erro não é específico ao campo:** [Login:14](<../src/modules/auth/login-form.tsx#L14>) e [cadastro:14](<../src/modules/auth/signup-form.tsx#L14>) invalidam todos os campos por erro geral. Separar erro de servidor de erro por campo; marcar só a confirmação quando as senhas diferirem.
4. **P2 — atualização de senha:** [Campos:47–65](<../src/modules/auth/password-update-form.tsx#L47-L65>) não associam a mensagem de incompatibilidade por aria-describedby/aria-invalid. O anúncio global existe, mas não substitui a identificação do campo.
5. **P2 — inicialização do tema:** [Switch:47–51](<../src/components/layout/theme-switch.tsx#L47-L51>) aplica tema salvo após hidratação; [layout:32](<../src/app/layout.tsx#L32>) não inicializa data-theme. Há risco de flash claro e preferência não restaurada em entrada pública direta. Validar visualmente reload dark antes de corrigir.
6. **P2 — convite PWA prematuro:** [Runtime:60–87](<../src/modules/pwa/runtime.tsx#L60-L87>) exibe convite assim que o evento existe; dispensa só em memória. Observado na landing e login. Oferecer após valor percebido e persistir dispensa. [CSS mobile:34–36](<../src/modules/pwa/runtime.css#L34-L36>) reserva altura de barra privada mesmo em páginas públicas, contribuindo para espaço vazio.
7. **P3 — motion global frágil:** [CSS:1683–1698](<../src/app/globals.css#L1683-L1698>) remove todo transform com !important para reduced-motion, podendo atingir posicionamento estrutural. Preferir seletores dos movimentos. A preferência já é atendida; não se trata de ausência de acessibilidade.
8. **P3 — transições não consolidadas:** [AuthCard:36](<../src/modules/auth/auth-card.tsx#L36>) usa transition-all; tokens de duração convivem com valores próprios de componentes. Listar propriedades e padronizar feedback. Sem justificativa para adicionar biblioteca de animação.

## Complemento: fluxos internos
A revisão estática complementar cobriu 25 arquivos TSX da área privada (19 páginas e shell/estados) e 50 componentes TSX dos módulos. Inclui despesas, orçamento, categorias, profissionais, medição, cotações, estoque, cronograma, diário, documentos, notas, relatórios, conta, avisos, convites e atualização de senha. Não substitui validação autenticada no navegador.

- **P1 — erro de leitura apresentado como vazio:** [Resumo:140–143](<../src/app/(private)/obras/[workId]/page.tsx#L140-L143>) passa listas vazias quando membros, convites ou links falham; [compartilhamento:123–130](<../src/modules/sharing/share-settings.tsx#L123-L130>) pode afirmar “Ninguém além de você”. Exibir erro local em vez de afirmar ausência de acesso. Não indica revogação ou perda real.
- **P1 — erros gerais sem vínculo ao controle:** [Medição:20–32](<../src/modules/measurements/measurement-form.tsx#L20-L32>) e [cotação:21–35](<../src/modules/quotes/quote-form.tsx#L21-L35>) não associam erros individuais por aria-invalid/aria-describedby. Mapear erro de campo e manter alert global só para falhas gerais.
- **P2 — estoque com captura pesada por item:** [Estoque:82–85](<../src/app/(private)/obras/[workId]/estoque/page.tsx#L82-L85>) monta formulário de movimentação em cada item. Saldo e histórico devem vir primeiro; Movimentar abre formulário contextual.
- **P2 — cotações com formulários sempre visíveis:** [Página:33–37](<../src/app/(private)/obras/[workId]/cotacoes/page.tsx#L33-L37>) e [cartão:86–105](<../src/modules/quotes/quote-card.tsx#L86-L105>) colocam captura junto aos dados. Priorizar comparação e status; Nova cotação/Adicionar proposta revelam a captura quando solicitada.
- **P2 — estados vazios de despesas não distinguem contexto:** [Despesas:152–156](<../src/app/(private)/obras/[workId]/despesas/page.tsx#L152-L156>) usa mensagem de filtro mesmo no primeiro uso. Distinguir primeira despesa, filtro sem resultado e obra arquivada; CTA compatível com o estado.
- **P2 — loading inconsistente:** [Medição:34–66](<../src/modules/measurements/measurement-form.tsx#L34-L66>) e [estoque:81–82](<../src/modules/stock/stock-forms.tsx#L81-L82>) desabilitam botões sem mudar verbo. Usar Registrando…/Criando… e estado local, seguindo o formulário de despesa que já usa Salvando….
- **P2 — observações longas em input de uma linha:** [Despesa:308–310](<../src/modules/expenses/expense-form.tsx#L308-L310>) e [medição:28–30](<../src/modules/measurements/measurement-form.tsx#L28-L30>) permitem até 500 caracteres. Usar textarea de 2–3 linhas, mantendo opcionais em divulgação progressiva.

## O que preservar
- Azul como cor de ação; Manrope pode permanecer, com pesos mais criteriosos.
- Tokens claros/escuros, números tabulares, componentes compartilhados.
- Foco visível, dialogs nativos com retorno de foco, labels e autocomplete.
- Safe areas, 100dvh e inputs 16px no mobile.
- Feedback no pressionamento e suporte a reduced-motion, contraste e transparência reduzida.
- Gráfico CSS e alternativa tabular acessível: [MonthChart:15–51](<../src/modules/dashboard/month-chart.tsx#L15-L51>).
- Não foi observado overflow horizontal da landing/login em 320px; privacidade também manteve 390px de largura. Isto não comprova todas as páginas.
- Não há fundamento para afirmar defeito generalizado de contraste ou performance. Blur requer profiling em dispositivo real; ausência de métricas não é evidência de lentidão.

## Direção recomendada: precisão arquitetônica
**Sensação:** calma, controle e confiança. Adotar a disciplina Apple, sem copiar sua identidade.

- Canvas neutro, superfícies brancas e grafite; azul reservado a ações e seleção. Cores semânticas somente para estados reais.
- Uma família tipográfica; display com tracking negativo moderado, texto normal sem compressão; valores financeiros com números tabulares.
- Desktop com composição editorial e demonstração do produto; aplicativo com densidade útil e alinhamentos rigorosos.
- Cartões só para grupos funcionais. Separadores e espaço resolvem o resto.
- Raios com escala curta: controles menores, grupos moderados, dialog maior; não transformar tudo em cápsulas.
- Material translúcido apenas no chrome que realmente sobrepõe conteúdo; nada de glassmorphism indiscriminado.
- Uma ação primária por contexto. Status claros, erros específicos, confirmação somente para destruição relevante.
- Feedback de pressionamento imediato, transições discretas; nada de entrada em cascata de números financeiros ou animação decorativa infinita.

## Ordem de implementação proposta
1. Corrigir semântica de tabelas e estados de auth; testar rejeição excepcional e erros por campo.
2. Aprovar protótipo da landing e do resumo, ambos em desktop e mobile; estabelecer tokens de tipografia, raio, sombra e espaçamento.
3. Propagar primitivas para lista de obras, despesas, orçamento e formulários, sem mudar regras de negócio.
4. Revisar navegação e separar configurações; melhorar contexto do PWA e tema.
5. Validar telas reais com sessão autorizada e dados variados, teclado/leitor de tela, reduced-motion, dark e aparelho físico.

## Critérios de aceite
- Landing mostra experiência concreta do produto; nenhuma métrica, depoimento ou dado apresentado como real quando demonstrativo.
- Ação principal óbvia e hierarquia legível sem depender de efeitos.
- Nenhum overflow em 320, 390, 768, 1024 e 1440px; nomes longos e valores altos preservados.
- Campos com erro específico, loading recuperável e sucesso inequívoco.
- Navegação teclado, retorno de foco e cabeçalhos de tabela confirmados com tecnologia assistiva.
- Tema consistente no reload e páginas públicas; preferências de movimento respeitadas.
- Executar lint, typecheck, testes relevantes e build após mudanças; sem afirmar validação só por inspeção.

## Referência
[Web Interface Guidelines](https://raw.githubusercontent.com/vercel-labs/web-interface-guidelines/main/command.md), combinada com a skill apple-design fornecida na sessão. Recomendações estéticas são decisões de direção; defeitos e riscos técnicos estão discriminados acima.
