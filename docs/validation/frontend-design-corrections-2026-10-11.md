# Correções da auditoria de design — 11/10/2026

Branch: `codex/correcao-frontend-design`. Base: `a87c57e`.

## Alterações

1. A instalação do PWA ocupa espaço próprio após o conteúdo, com ação “Agora não”, e preserva espaço para a barra inferior. Não cobre os campos.
2. A despesa apresenta valor, descrição, categoria, data e pagamento antes de dois grupos opcionais expansíveis. Foto, voz, NF-e, fornecedor e observação continuam montados e são enviados mesmo com o grupo recolhido. Dados existentes e resultados de preenchimento automático aparecem expandidos.
3. O resumo usa linhas compactas por categoria no mobile e um estado vazio compacto em “A pagar”. A tabela desktop mantém sua estrutura e seus dados.
4. A navegação se agrupa em Finanças, Acompanhamento e Documentos e compras. “Mais” omite Resumo, Despesas e Orçamento, já presentes na barra inferior. A filtragem por papel e o dialog nativo permanecem.
5. O design system documenta os tokens azuis/marinho atuais, os contrastes calculados e as novas regras de composição.

## Validação

- `npm run lint`: aprovado.
- `npm run typecheck`: aprovado.
- `npm run test:unit`: 438 testes aprovados, 75 arquivos.
- `npm run build`: aprovado, Next.js 16.3.8.
- E2E: 45 casos distintos aprovados entre a rodada principal e as revalidações direcionadas. Incluem acessibilidade, temas, responsividade, criação/edição/exclusão de despesa, parcelas, foto, NF-e, voz, respostas atrasadas, offline, navegação por toque e papel lançador.
- A primeira rodada ampliada teve 40 aprovações e três falhas de roteiro: medição durante rolagem suave e foco deslocado pela abertura dos grupos opcionais. Os três casos foram revalidados; o evento sintético de instalação também passou a aguardar o registro do listener após a hidratação.
- O ambiente local padrão não tinha a RPC de resumo. Os testes usaram o stack exclusivo `construlink-navigation-gate`, sob lock, com fixtures descartáveis e encerramento ao final. Nenhum ambiente compartilhado foi migrado ou resetado.

Em 390 × 844, com seis categorias:

| Medida | Resultado |
|---|---:|
| Estado vazio “A pagar” | 50 px (antes: 106 px) |
| Linha de categoria | 86,83 px |
| Posição do botão “Salvar despesa” | 986,23 px no documento |
| Hit test no campo de orçamento, instalação disponível | Campo recebe o clique |

Capturas e métricas locais ficam em `.superpowers/design-corrections/`. O convite de instalação foi simulado para verificar apresentação, dispensa e sobreposição; instalar efetivamente o aplicativo no sistema operacional não faz parte deste teste.

## Entrega

Commit local, sem merge ou deploy destas correções. A identidade visual atual foi preservada. Durante o trabalho, `origin/main` avançou para `46d731b` com alterações sem sobreposição nos arquivos desta correção; a branch mantém a base auditada. A integração futura deve validar o estado final combinado.
