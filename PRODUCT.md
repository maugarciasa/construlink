# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Proprietário / Gestor individual da obra (Primário):** Pessoa física construindo ou reformando imóvel próprio, ou pequeno empreiteiro autônomo gerenciando seus próprios custos e compras, frequentemente inserindo dados direto do canteiro de obras pelo smartphone.
- **Convidado / Observador (Secundário):** Cônjuge, sócio, arquiteto ou engenheiro que recebe acesso de acompanhamento exclusivamente para leitura via link de convite único.

## Product Purpose

Oferecer controle financeiro pessoal, descomplicado e direto de gastos e orçamentos de obras e reformas. O sucesso do produto significa:
1. Registro de uma compra ou nota fiscal em menos de 10 segundos no canteiro de obras.
2. Eliminação de recibos perdidos ou esquecidos através de anexo imediato de fotos com leitura automatizada.
3. Visão clara e em tempo real do previsto contra o realizado por categoria e por mês.

## Positioning

Aplicação ágil, focada em uso pessoal e prático no canteiro de obras, eliminando a burocracia e a curva de aprendizado de ERPs corporativos pesados de engenharia civil. Diferencia-se pela entrada multimodal de alta velocidade (foto de nota fiscal com extração por IA e transcrição de áudio falado) com operação resiliente: funciona como PWA offline e garante fallback manual imediato caso qualquer API de IA ou conexão falhe.

## Operating Context

- Uso predominante em smartphones no canteiro de obras, pátios de materiais, depósitos de construção ou no veículo imediatamente após uma compra.
- Ambientes com luminosidade solar direta, poeira, ruído de canteiro e oscilações ou quedas de sinal celular (3G/4G).
- Interação física dinâmica, muitas vezes com apenas uma mão enquanto o usuário segura ferramentas, materiais ou notas impressas.

## Capabilities and Constraints

- Gestão de múltiplas obras (ativas e arquivadas).
- Registro ágil de despesas com suporte a parcelamento automático e controle de contas em aberto vs. pagas.
- Anexo de fotos de comprovantes fiscais no Supabase Storage com extração inteligente estruturada (OpenAI / OpenRouter) e transcrição de áudio para preenchimento automático.
- Orçamento previsto vs. executado por categoria e gestão de pagamentos a profissionais e empreiteiros de mão de obra.
- Exportação de relatórios consolidados em formatos PDF e planilhas Excel.
- Compartilhamento seguro somente-leitura via links de uso único com Row Level Security (RLS) estrita no PostgreSQL.
- Regra de tolerância a falhas: a aplicação nunca trava caso chaves de IA estejam ausentes ou esgotadas; todos os formulários possuem operação 100% manual e determinística.

## Brand Commitments

- Nome oficial: Construlink.
- Tom de voz sóbrio, objetivo e focado em controle e tranquilidade financeira.
- Identidade visual funcional: azul de ação (`#0071e3`), superfícies neutras de alto contraste, tipografia Manrope com numerais tabulares (`tabular-nums`) e recusa de ornamentos desnecessários, badges excessivos ou sombras duras neobrutalistas.

## Evidence on Hand

- Aplicação em produção em `https://construlink.nallon.com.br`.
- Especificações funcionais e arquiteturais consolidadas em `README.md`, `CLAUDE.md`, `DESIGN.md` e em `docs/superpowers/specs/2026-10-07-simplificacao-uso-pessoal-design.md`.
- Suíte robusta de testes automatizados com cobertura garantida (unitários, integração e E2E Playwright).

## Product Principles

1. **Agilidade no Canteiro:** Todo fluxo de registro principal deve ser completado em poucos toques, permitindo inclusão imediata antes que o comprovante se perca.
2. **Resiliência Offline e Sem Fricção:** Falhas de conectividade ou indisponibilidade de modelos de IA nunca impedem o fluxo de trabalho do usuário.
3. **Precisão Numérica Tabular:** Valores monetários, datas e parcelas devem ser apresentados com clareza matemática imediata, alinhados com `tabular-nums` e livres de ambiguidades.
4. **Privacidade e Isolamento por Padrão:** Nenhum dado de obra é compartilhado ou exposto sem permissão explícita, assegurado por RLS em nível de banco de dados.

## Accessibility & Inclusion

- Área mínima de toque de 44x44px para qualquer controle ou botão interativo.
- Contraste robusto (mínimo WCAG AA) para telas expostas à luz solar do canteiro.
- Teclados virtuais otimizados via `enterKeyHint` e `inputMode` ("decimal", "numeric") nos campos de formulário.
- Preservação da hierarquia e legibilidade quando em modo `prefers-reduced-motion`.
