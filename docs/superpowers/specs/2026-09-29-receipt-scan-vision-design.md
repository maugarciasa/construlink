# Especificação Técnica: Reconhecimento Automático de Comprovantes por IA Multimodal

Data: 2026-09-29  
Status: Aprovado  
Módulos afetados: `src/modules/assistant`, `src/modules/documents`, `src/modules/finance`, `src/app/(private)/obras/[workId]/financeiro/novo`

---

## 1. Visão Geral e Objetivo

Permitir que o usuário fotografe ou envie da galeria/PDF um cupom fiscal, nota fiscal ou recibo de compra de material na tela de registro de despesa. O sistema processa o comprovante através de um modelo de IA multimodal (visão computacional), extrai os dados estruturados (fornecedor, data, itens discriminados e totais) e pré-preenche o formulário de despesa para revisão e aprovação humana. Ao confirmar, o lançamento é gravado nos livros contábeis e a imagem é armazenada e vinculada de forma privada no bucket de documentos da obra.

---

## 2. Requisitos

### 2.1 Requisitos Funcionais
1. **Captura flexível:** Permitir upload de arquivos via câmera nativa do dispositivo móvel (`capture="environment"`) ou seleção de arquivo local (JPEG, PNG, WebP ou PDF de até 15 MiB).
2. **Extração estruturada:**
   - Nome / Razão Social ou CNPJ do fornecedor.
   - Data de emissão (convertida para o fuso horário da obra).
   - Discriminação de cada item da compra: descrição, quantidade, unidade de medida, preço unitário em centavos e total da linha em centavos.
   - Valor total líquido do comprovante em centavos.
3. **Casamento inteligente (Match):**
   - **Fornecedores:** Sugerir fornecedor existente se houver correspondência de nome; se não houver, sugerir criação de novo fornecedor.
   - **Itens de Escopo:** Comparar a descrição dos itens da nota com os `scope_items` cadastrados na obra e sugerir associação.
4. **Revisão obrigatória pelo usuário:** O formulário é apenas pré-preenchido. Nenhuma despesa ou débito financeiro é gravado automaticamente sem clique explícito de confirmação pelo usuário.
5. **Persistência e vínculo atômico:** Ao confirmar a despesa, a imagem do comprovante é enviada ao Storage privado (`work-documents`), registrada na biblioteca de documentos com categoria `comprovante` e vinculada ao identificador do evento financeiro.

### 2.2 Requisitos Não-Funcionais e Segurança
1. **Privacidade estrita:** A chamada de visão ao provedor de IA deve utilizar `store: false` para impedir retenção e treinamento com fotos de notas do usuário.
2. **Controle de custos e cotas:** Toda chamada de visão deve verificar previamente o teto orçamentário mensal do usuário em `app_private.assistant_monthly_budgets` e debitar o consumo estimado/real em `assistant_requests`.
3. **Integridade monetária:** Todos os cálculos e representações utilizam inteiros em centavos (`BigInt` / `cents`), prevenindo erros de arredondamento de ponto flutuante.
4. **Degradação graciosa:** Se o serviço de IA estiver sem internet, sem credenciais configuradas ou com cota excedida, o formulário manual de despesa permanece 100% funcional.

---

## 3. Arquitetura e Fluxo de Dados

```
[Captura de Imagem] (JPEG/PNG/WebP <= 15 MiB)
         │
         ▼
[Server Action: scanReceiptAction]
         │
         ├── 1. Validação de tamanho/MIME + Verificação de Auth e Obra
         ├── 2. Reserva de Cota de IA (app_private.assistant_monthly_budgets)
         ├── 3. Envio Multimodal ao Provedor (OpenAI / Claude / Gemini Vision)
         │      - store: false
         │      - Prompt estrito: extrair fornecedor, data, itens e totais
         │      - Output format: JSON Schema estrito validado via Zod
         ├── 4. Cálculo e débito de tokens/custo real em assistant_requests
         │
         ▼
[JSON Estruturado retornado ao cliente]
         │
         ▼
[Interface de Revisão na Tela "Nova Despesa"]
         │
         ├── Exibição lado a lado (Foto miniatura + Campos editáveis)
         ├── Usuário confere/ajusta itens, fornecedor, escopo e forma de pagamento
         │
         ▼
[Ação "Registrar Despesa"]
         │
         ├── 1. Transação financeira atômica via RPC (create_obligation + recognize + pay)
         ├── 2. Upload e confirmação do arquivo no bucket privado work-documents
         └── 3. Associação do documento ao evento financeiro
```

---

## 4. Schemas de Dados (Zod)

```typescript
export const receiptItemExtractionSchema = z.object({
  description: z.string().trim().min(1).max(200),
  quantity: z.number().positive().max(100_000),
  unit: z.string().trim().min(1).max(20).default("un"),
  unitPriceCents: z.number().int().nonnegative(),
  totalCents: z.number().int().positive(),
  suggestedScopeItemId: z.string().uuid().optional(),
});

export const receiptExtractionOutputSchema = z.object({
  counterpartyName: z.string().trim().min(1).max(150).nullable(),
  counterpartyDocument: z.string().trim().max(20).nullable().optional(), // CNPJ/CPF se visível
  issueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  totalCents: z.number().int().positive(),
  items: z.array(receiptItemExtractionSchema).min(1).max(50),
  notes: z.string().max(500).default(""),
});

export type ReceiptExtractionOutput = z.infer<typeof receiptExtractionOutputSchema>;
```

---

## 5. Componentes e Alterações no Código

1. **`src/modules/assistant/`**:
   - `provider-transport.ts`: Adicionar suporte a payloads multimodais (`input_image` base64 / buffer) no `AssistantProvider`.
   - `receipt-scanner.ts`: Função orquestradora que valida limites de token de visão, monta as instruções do sistema específicas para extração de notas/cupons fiscais e invoca o transporte com o schema de recibo.
   - `schemas.ts`: Exportar `receiptExtractionOutputSchema` e seu JSON Schema estrito correspondente.
2. **`src/modules/finance/`**:
   - `components/receipt-scanner-button.tsx`: Componente de botão de escaneamento com suporte a input de arquivo/câmera, exibição de prévia em miniatura e estados de loading.
   - `components/daily-workflows.tsx`: Integrar o botão na página de `ExpenseForm`, permitindo preenchimento dos estados dos campos a partir do retorno da extração.
   - `actions.ts`: Adicionar Server Action `scanReceiptAction` protegida por autenticação e verificação de proprietário da obra.
3. **`src/modules/documents/`**:
   - Reutilizar `reserveDocumentAction` e `uploadDocumentAction` existentes para salvar a foto inspecionada diretamente em `work-documents`, registrando a referência ao ID do evento financeiro nos metadados.

---

## 6. Estratégia de Testes

1. **Testes Unitários (`tests/unit/`):**
   - Validação dos schemas Zod de extração com payloads válidos, campos nulos e valores de centavos com estouro.
   - Algoritmo de casamento fuzzy de itens de escopo (`matchScopeItem`).
   - Mock do transporte multimodal garantindo cálculo correto de cotas e tolerância a falhas na API de visão.
2. **Testes de Integração (`tests/integration/`):**
   - Execução de `scanReceiptAction` com imagem sintética de teste e provedor mockado.
   - Verificação de isolamento: usuário A não pode escanear ou debitar cotas na obra do usuário B.
3. **Testes End-to-End (Playwright):**
   - Acesso à tela de Nova Despesa, clique em escanear, envio de fixture de imagem, conferência dos campos preenchidos na interface, edição de um valor e submissão com sucesso.
