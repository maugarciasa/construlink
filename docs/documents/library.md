# Biblioteca privada de documentos

A biblioteca organiza arquivos gerais por obra e mantém versões antigas consultáveis. Ela cobre plantas, contratos, notas fiscais, comprovantes, fotografias, garantias e outros documentos. O título e a categoria são editáveis; cada nova versão recebe um número crescente e não substitui a anterior. Não existe exclusão pela interface.

## Privacidade e envio

Os arquivos usam o bucket privado `work-documents` e o fluxo de reserva, validação de bytes e confirmação descrito em [`src/modules/documents/README.md`](../../src/modules/documents/README.md). O servidor aceita PDF, JPEG, PNG e WebP até 15 MiB. O navegador recebe apenas metadados seguros e uma URL assinada de curta duração quando o proprietário solicita abrir um arquivo. O caminho do objeto e o hash não fazem parte do snapshot da biblioteca.

O envio só fica disponível quando `CONSTRULINK_DOCUMENT_VERIFIER_SECRET` está configurado no servidor como 64 caracteres hexadecimais e o hash SHA-256 UTF-8 correspondente foi provisionado em `app_private.document_verifier_config`. Use o procedimento seguro do guia de documentos; não coloque o segredo em migrations, arquivos versionados, build args ou logs. Sem a configuração, a página explica que o envio está offline e mantém disponíveis arquivos já cadastrados. As chamadas de envio também falham fechadas se o segredo e o hash não corresponderem.

## Metadados, filtros e garantias

Cada documento aceita vínculo opcional com etapa, ambiente e fornecedor/profissional da mesma obra, até 10 etiquetas de 32 caracteres, e datas de vigência e vencimento. As etiquetas são removidas de espaços, convertidas para minúsculas e deduplicadas. Datas inválidas ou vencimento anterior à vigência são rejeitados no formulário e no banco. A lista filtra por texto, categoria, etapa, ambiente, fornecedor/profissional e etiqueta; os controles permanecem empilhados e rotulados em telas estreitas.

Na categoria Garantia, fabricante/responsável e referência são opcionais. A data de vigência/vencimento também alimenta os campos históricos específicos da garantia, de modo que garantias já registradas continuam aparecendo. O alerta é calculado dentro da biblioteca e considera o dia da obra. A janela inicial é 30 dias, pode ser alterada por obra entre 0 e 365 dias; vencimento anterior ao dia atual é “vencida”, de hoje até o último dia configurado é “próxima”, e datas posteriores ficam “em dia”. Sem data de vencimento, não há status. Não há envio externo.

Cada item guarda versões numeradas em ordem decrescente, com nota opcional, data, nome/tipo/tamanho do arquivo. Repetir uma criação ou inclusão de versão com os mesmos dados retorna o registro já criado, para recuperar uma resposta perdida; tentar reutilizar o mesmo arquivo com metadados diferentes é rejeitado. O banco bloqueia alteração ou exclusão das versões por usuários da aplicação. A edição do título, categoria, observações e garantia não altera os arquivos já confirmados. A conta administrativa privilegiada pode remover fixtures de teste; essa capacidade não é exposta na aplicação.

## Banco e segurança

A migration `20260928045030_document_library.sql` adiciona `document_library_items` e `document_library_versions`; `20260928223549_document_library_metadata_alerts.sql` acrescenta metadados, índices e configuração de alertas sem alterar blobs nem histórico de versões. Tabelas de documentos e configurações mantêm RLS forçada. Donos autenticados leem somente dados da própria obra. Escritas passam por RPCs autenticadas que conferem ator, obra e arquivo confirmado. Foreign keys compostas impedem etapa, ambiente, fornecedor, item e arquivo de obras diferentes. Snapshots listam campos permitidos e não expõem caminhos do Storage nem hashes.

Para validar migrations em banco local isolado, use o ciclo padrão do projeto após revisar migrations precedentes e configurar o verificador. `supabase/tests/document_library_metadata_alerts.test.sql` cobre tags, isolamento por proprietário, vínculos da mesma obra, datas e janela 30/45 dias. `tests/integration/document-library.test.ts` usa Supabase local isolado e verificador privado. `e2e/document-library.spec.ts` percorre erros de data, versões, alertas expirados/próximos/em dia, janela ajustada e filtros em viewport móvel.

## Limites atuais

A biblioteca é independente do livro financeiro: guardar um documento não cria despesa, pagamento nem vínculo financeiro. Não há OCR, sincronização externa, notificações externas nem exclusão de histórico pela interface; os alertas de garantia aparecem somente dentro da biblioteca. O fluxo de validação confere assinatura e contêiner conforme as limitações documentadas pelo T10; ele não faz decodificação visual completa de imagens.
