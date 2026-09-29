# Assistente de rascunhos

## Estado e ativação

O assistente fica offline quando qualquer configuração obrigatória estiver ausente. No estado atual não há credencial, modelo, taxa vigente ou limite de gasto aprovado; portanto não há chamada real nem entrada visível na interface. Nunca preencha os valores de exemplo com credenciais fictícias.

Ative somente depois de aprovar fornecedor, tratamento dos dados, modelo e teto mensal. Configure no servidor, nunca no navegador:

- `SUPABASE_SECRET_KEY` (chave secreta Supabase server-only; necessária para que somente RPCs privilegiadas possam registrar reservas e uso)
- `OPENAI_API_KEY`
- `CONSTRULINK_AI_MODEL`
- `CONSTRULINK_AI_MONTHLY_BUDGET_USD`
- `CONSTRULINK_AI_INPUT_USD_PER_MILLION_TOKENS`
- `CONSTRULINK_AI_OUTPUT_USD_PER_MILLION_TOKENS`
- `CONSTRULINK_AI_MAX_INPUT_TOKENS`
- `CONSTRULINK_AI_MAX_OUTPUT_TOKENS`

O limite também precisa ser provisionado por usuário pelo operador do banco em `app_private.assistant_monthly_budgets`. Use o UUID do usuário autenticado e um valor igual ou menor que `CONSTRULINK_AI_MONTHLY_BUDGET_USD`. A função usa o menor teto e serializa reservas do mesmo usuário; cliente autenticado não tem permissão para executar RPCs de reserva/finalização. O servidor deriva `user_id` de `auth.getUser()` e usa a chave Supabase secreta somente no servidor; o banco também confirma que a obra pertence a esse usuário. Sem a chave, sem a linha privada ou sem os outros parâmetros, a entrada fica oculta e nenhuma chamada ocorre.

```sql
insert into app_private.assistant_monthly_budgets (user_id, monthly_budget_usd)
values ('<uuid-do-usuario>', <teto-mensal-aprovado>);
```

Use preço oficial vigente para o modelo configurado, expresso em USD por milhão de tokens e com até seis casas decimais. O orçamento mensal é aplicado por usuário, em mês UTC, e novas solicitações reservam o custo do envelope completo de tokens configurados sob bloqueio transacional antes da chamada. A entrada é limitada por estimativa conservadora baseada nos bytes UTF-8 mais espaço fixo para instruções; a saída usa o limite configurado pelo servidor. Ao concluir, a aplicação calcula o custo com os tokens reportados pelo provedor e libera o restante reservado. Uma resposta cujo uso é desconhecido, inclusive se a finalização do registro falhar, retém a reserva inteira até o fechamento do mês. Reservas sem conclusão também continuam contando após expirar o prazo de interface; isso prefere interromper novas gerações a subcontar uma possível chamada. Verifique termos e preços novamente antes de habilitar: [preços da API](https://developers.openai.com/api/docs/pricing) e [limites de gasto](https://developers.openai.com/api/docs/guides/spend-limits).

## Consentimento e dados enviados

Cada geração exige consentimento explícito. O servidor envia apenas a descrição curta digitada para aquela ação. ID da obra, IDs de etapas/categorias, dados financeiros, arquivos, comprovantes, CPF, dados bancários e dados de contato não entram no pedido ao provedor. A validação rejeita formatos comuns de CPF, identificadores numéricos longos, campos bancários nomeados e instruções de prompt injection conhecidas. Esse filtro não substitui cuidado humano: não digite informação pessoal ou bancária.

A API usa `store=false`, mas isso não desativa a retenção separada de logs de abuso, que pode chegar a 30 dias segundo a [política oficial de controles de dados](https://developers.openai.com/api/docs/guides/your-data). Essa retenção do provedor deve ser aceita antes da ativação.

## Saída, revisão e retenção local

A saída tem schema estrito com nome do item, categoria ampla, etapa sugerida, unidade e justificativa. Quantidade, medida, valor, identificador e comando financeiro não fazem parte do schema. A aplicação valida a resposta novamente com Zod; formato inválido é descartado. O rascunho fica apenas na memória da tela e não é salvo. O proprietário pode editar, copiar ou descartá-lo. Para persistir, deve abrir o orçamento e preencher os campos manualmente após verificar fontes e valores.

`assistant_requests` guarda somente metadados de uso: obra/usuário, provedor, modelo, estado, contagem de caracteres/tokens, custo reservado/real e horários. Não há coluna para texto do pedido nem para rascunho. RLS limita leitura ao proprietário; apenas funções transacionais autenticadas podem reservar ou finalizar registros. Esses metadados ficam disponíveis enquanto a obra/conta existir e não acionam tabelas financeiras.

## Garantias e limites

- A chave e os limites são lidos somente no servidor. Nenhuma configuração completa significa nenhuma chamada e nenhum botão decorativo.
- A chave Supabase secreta nunca é enviada ao navegador. As RPCs administrativas não são executáveis por `authenticated`; o teto recebido da configuração de ambiente só pode reduzir o teto privado provisionado no banco.
- A descrição passa por Zod antes da geração. Texto livre ainda pode tentar influenciar um modelo; as instruções o tratam como dado não confiável, e a saída só pode preencher os campos permitidos.
- Sugestões não são orientação técnica, medição, cotação ou orçamento validado. Confirme projeto, norma aplicável, quantidade, unidade e preço com profissionais/fontes antes de lançar.
- Não há persistência automática, comandos financeiros, upload, leitura de documentos ou chamada de ferramenta pelo modelo.
- Testes usam somente um provedor falso injetado. Eles não comprovam disponibilidade, preço real, política de retenção de uma conta específica ou resultado de modelo ao vivo.
