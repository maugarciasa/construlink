---
name: Construlink
description: Controle pessoal de gastos, notas fiscais e orçamento de obras
colors:
  canvas: "#f4f4f4"
  canvas-dark: "#1b2631"
  surface: "#ffffff"
  surface-dark: "#283a49"
  surface-soft: "#eaf0f4"
  surface-soft-dark: "#334a5d"
  text: "#333333"
  text-dark: "#f4f4f4"
  muted: "#686461"
  muted-dark: "#c3c3c3"
  line: "#d0d9df"
  line-dark: "#3c5264"
  line-strong: "#b4b4b4"
  input-border: "#7b8791"
  action: "#0071e3"
  action-hover: "#006bd6"
  action-active: "#0062c4"
  accent: "#0066cc"
  focus: "#0071e3"
  danger: "#d62b20"
  danger-solid: "#d62b20"
  danger-text: "#c7261c"
  success-text: "#166534"
  warning-text: "#8a4b00"
typography:
  display:
    fontFamily: "Manrope Variable, Manrope, sans-serif"
    fontSize: "2rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.03em"
  hero-display:
    fontFamily: "Manrope Variable, Manrope, sans-serif"
    fontSize: "46px"
  hero-fluid-max:
    fontFamily: "Manrope Variable, Manrope, sans-serif"
    fontSize: "3.5rem"
  stat-display:
    fontFamily: "Manrope Variable, Manrope, sans-serif"
    fontSize: "44px"
  title-xl:
    fontFamily: "Manrope Variable, Manrope, sans-serif"
    fontSize: "34px"
  title-lg:
    fontFamily: "Manrope Variable, Manrope, sans-serif"
    fontSize: "32px"
  title:
    fontFamily: "Manrope Variable, Manrope, sans-serif"
    fontSize: "30px"
  title-sm:
    fontFamily: "Manrope Variable, Manrope, sans-serif"
    fontSize: "28px"
  title-fluid-mid:
    fontFamily: "Manrope Variable, Manrope, sans-serif"
    fontSize: "1.875rem"
  heading-lg:
    fontFamily: "Manrope Variable, Manrope, sans-serif"
    fontSize: "26px"
  title-fluid-min:
    fontFamily: "Manrope Variable, Manrope, sans-serif"
    fontSize: "1.5rem"
  heading-fluid-min:
    fontFamily: "Manrope Variable, Manrope, sans-serif"
    fontSize: "1.375rem"
  heading-md:
    fontFamily: "Manrope Variable, Manrope, sans-serif"
    fontSize: "20px"
  heading:
    fontFamily: "Manrope Variable, Manrope, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "-0.02em"
  subheading:
    fontFamily: "Manrope Variable, Manrope, sans-serif"
    fontSize: "18px"
  card-title:
    fontFamily: "Manrope Variable, Manrope, sans-serif"
    fontSize: "1.0625rem"
  body-lg:
    fontFamily: "Manrope Variable, Manrope, sans-serif"
    fontSize: "1rem"
  body-md:
    fontFamily: "Manrope Variable, Manrope, sans-serif"
    fontSize: "16px"
  body:
    fontFamily: "Manrope Variable, Manrope, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "-0.01em"
  body-sm:
    fontFamily: "Manrope Variable, Manrope, sans-serif"
    fontSize: "0.875rem"
  body-compact:
    fontFamily: "Manrope Variable, Manrope, sans-serif"
    fontSize: "14px"
  caption:
    fontFamily: "Manrope Variable, Manrope, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0em"
  caption-compact:
    fontFamily: "Manrope Variable, Manrope, sans-serif"
    fontSize: "13px"
  caption-sm:
    fontFamily: "Manrope Variable, Manrope, sans-serif"
    fontSize: "0.75rem"
  micro:
    fontFamily: "Manrope Variable, Manrope, sans-serif"
    fontSize: "12px"
  sub-micro:
    fontFamily: "Manrope Variable, Manrope, sans-serif"
    fontSize: "0.6875rem"
  nano:
    fontFamily: "Manrope Variable, Manrope, sans-serif"
    fontSize: "10px"
rounded:
  hairline: "2px"
  xs: "4px"
  sm: "6px"
  base: "0.5rem"
  md: "8px"
  control: "0.625rem"
  lg: "0.75rem"
  card: "0.875rem"
  xl: "1rem"
  full: "9999px"
spacing:
  xs: "0.25rem"
  sm: "0.5rem"
  md: "1rem"
  lg: "1.5rem"
  xl: "2rem"
components:
  button-primary:
    backgroundColor: "{colors.action}"
    textColor: "#ffffff"
    rounded: "{rounded.lg}"
    padding: "0.625rem 1.25rem"
    height: "2.75rem"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.lg}"
    padding: "0.625rem 1.25rem"
    height: "2.75rem"
---

## Overview

O Construlink é uma aplicação voltada para a gestão e controle financeiro de obras e reformas no canteiro e no escritório. O design privilegia velocidade de operação, alta legibilidade sob luz solar, ergonomia tátil rigorosa em smartphones e conformidade com padrões de acessibilidade WCAG AA.

## Colors

A paleta de cores organiza hierarquias com contraste e neutralidade:
- **Canvas (`--canvas`)**: Fundo geral da aplicação (`#f4f4f4` claro, `#1b2631` escuro).
- **Surface (`--surface`)**: Superfícies de cartões e formulários (`#ffffff` claro, `#283a49` escuro).
- **Surface Soft (`--surface-soft`)**: Áreas de destaque secundário e agrupamentos.
- **Text & Muted (`--text`, `--muted`)**: Texto principal com contraste >= 4.5:1 e texto atenuado para rótulos auxiliares.
- **Action & Accent (`--action`, `--accent`)**: Azul técnico Apple-inspired para ações principais e estados de foco.
- **Feedback Semântico**: Cores dedicadas para perigo (`--danger-solid`, `--danger-text`), sucesso (`--success-text`) e aviso (`--warning-text`), mantendo contraste com as superfícies.

## Typography

Utiliza a tipografia **Manrope** (via `next/font/google` com suporte a variáveis de peso).
- **Escala Direta**: Títulos de página fortes e concisos.
- **Valores Numéricos**: `tabular-nums` obrigatório em tabelas, valores monetários e datas para prevenir variações de largura durante atualizações.
- **Container Queries Tipográficas**: Valores de cartões estatísticos usam `clamp()` com unidades `cqi` para caber números longos sem quebra no celular.

## Layout

- **Abordagem Mobile-First Operacional**: No canteiro de obras, o smartphone é o terminal principal.
- **Alvos de Toque (Touch Targets)**: Mínimo garantido de 44x44px (`min-height: 2.75rem`) em botões, controles de formulário e itens de navegação inferior.
- **Tabelas Adaptativas**: Tabelas transformam-se em cartões empilhados em telas estreitas, aproveitando atributos `data-label`.
- **Safe Area Insets**: Respeito estrito às margens seguras (`env(safe-area-inset-*)`) para entalhes e barras de gestos do iOS e Android.

## Elevation & Depth

- **Sombras Físicas Suaves**: `--shadow-card` e `--shadow-md` empregam dispersão sutil e deslocamento orgânico sem contornos duros.
- **Bordas Delicadas**: Cartões e campos usam borda de 1px com `--line` e `--input-border` (>= 3:1 de contraste para campos de entrada).

## Shapes

- Raios de borda uniformes: `8px` (`0.5rem`) para itens compactos, `10px` (`0.625rem`) para inputs, `12px` (`0.75rem`) para botões, e `16px` (`1rem`) para cartões de conteúdo.

## Components

- **Button (`.ui-button`)**: Variações `primary`, `secondary`, `quiet`, `danger` e `danger-soft`. Escala mínima de 44px e escala física imediata ao toque (`scale(0.97)`).
- **Card (`.ui-card`, `.stat-card`)**: Contêiner padrão de agrupamento de informações com bordas perimetrais e fundos limpos.
- **Input & Select (`.ui-input`)**: Campos com rótulos semânticos explicitamente associados, `enterKeyHint` contextual e validação via `fieldErrorProps`.
- **ConfirmDialog**: Modais de confirmação construídos sobre `<dialog>` nativo, com foco automático no cancelamento e restauração de foco ao fechar.

## Do's and Don'ts

### Do
- Use sempre tokens CSS variáveis (`var(--canvas)`, `var(--text)`, etc.).
- Aplique `tabular-nums` em qualquer exibição de valor financeiro, quantidade ou data.
- Assegure alvo de toque mínimo de 44px em qualquer elemento interativo.
- Deixe o título (`h1`/`h2`) falar por si só com autoridade tipográfica.

### Don't
- Não use bordas laterais espessas coloridas (*side-tab*) em cartões ou avisos.
- Não use sombras duras neobrutalistas sem blur (`box-shadow: 4px 4px 0`).
- Não coloque kickers/eyebrows de marketing acima de títulos principais.
- Não desative globalmente transições em `prefers-reduced-motion`; apenas suprima movimentos espaciais (`transform`).
