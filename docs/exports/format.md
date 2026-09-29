# Exportação de dados da obra

A exportação exige sessão válida e propriedade da obra. A rota usa o cliente autenticado, verifica a obra no banco e lê tabelas sob RLS. A consulta PostgreSQL produz um snapshot consistente em uma única instrução; valores numéricos viram texto decimal antes da resposta PostgREST para preservar centavos e inteiros grandes.

O ZIP contém `data.json`, um CSV por tabela e `manifest.json`. O JSON inclui os registros estruturados da obra. Os CSV usam UTF-8 com BOM, ponto e vírgula e CRLF. Campos textuais iniciados por `=`, `+`, `-` ou `@` recebem apóstrofo para impedir execução como fórmula em planilhas. Valores de colunas numéricas mantêm sua representação exata.

Anexos prontos entram em `attachments/`, com nome iniciado pelo identificador do documento. O manifesto registra nome original, MIME, tamanho e SHA-256. O caminho privado de Storage não é exportado como metadado. Antes de compor o ZIP, o servidor baixa cada objeto por URL assinada de curta duração e compara tamanho e hash com o registro. URLs assinadas não são incluídas. Anexos pendentes ficam de fora e são contados no manifesto. Se um objeto pronto estiver ausente ou divergente, a rota falha sem entregar um ZIP parcial.

O arquivo é composto em diretório temporário privado no host da aplicação e removido após o envio, inclusive quando o fluxo é encerrado. A rota não persiste cópia do conteúdo em `export_snapshots`; essa tabela permanece sem uso pelo fluxo atual. O manifesto registra o instante do snapshot do banco. A exportação cobre dados da obra e bytes dos anexos; não exporta contas Auth, chaves, configurações de infraestrutura ou migrations, e não substitui backup.

Cada tabela está limitada a 100.000 linhas pela validação do contrato. A aplicação rejeita o payload acima desse limite; não trunca silenciosamente. O limite de armazenamento temporário do host também restringe a geração de arquivos muito grandes.
