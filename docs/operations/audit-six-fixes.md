# Correções da auditoria de 18/10/2026

## Escopo e regressões

- Cotações: lançamento transacional com lock obra → cotação → despesa. A RPC antiga de criação continua funcionando e vincula a cotação dentro da mesma transação; oferta obsoleta é rejeitada. Testes em `supabase/tests/quotes_atomic.test.sql`, `tests/integration/quotes.test.ts` e `tests/unit/quotes-launch.test.ts`.
- Medições: DELETE compartilha o advisory lock de INSERT/UPDATE e valida novamente etapas posteriores e liberação. Cascatas de obra/combinado/conta continuam permitidas. Testes em `supabase/tests/medicao_delete.test.sql`; prova concorrente opcional em `tests/database/medicao_delete_lock.sql`.
- Conta: limpa recibos/miniaturas e documentos/fotos de diário, paginados pelo proprietário da obra. Falha de Storage impede excluir a conta. A RPC exige autenticação por senha nos últimos cinco minutos (AMR assinado, não emissão/refresh do JWT), sessão existente/não expirada e ausência de todos os objetos sob o prefixo do dono nos dois buckets. O upload de metadados Storage compartilha um bloqueio da conta com a exclusão, impedindo a corrida entre o último upload e a remoção do usuário. Testes unitários, pgTAP e integração real Auth/Storage.
- Totais: leitura paginada e ordenada por obra/mês; erro em qualquer página impede apresentar soma parcial como completa.
- Logout: cancela a inscrição no provedor push antes de encerrar a sessão e fecha notificações já exibidas. Falha explícita ao cancelar impede alegar que a saída terminou. Dispositivos sem service worker não aguardam registro inexistente. O endpoint antigo no banco será removido pelo processamento normal de inscrições expiradas.

## Publicação e rollback

Aplicar as três migrations somente após backup externo de banco e dos dois buckets, antes da imagem. Não há limpeza retroativa de documentos órfãos, despesas duplicadas ou medições já inconsistentes; reconciliar esses casos exige análise e autorização próprias.

As assinaturas existentes são preservadas. No rollback para imagem anterior, as proteções de integridade permanecem no banco. **A exclusão de conta com arquivos em `work-files` fica indisponível na imagem anterior**, porque ela só sabe limpar recibos: a RPC falha fechada para não deixar documentos residuais. O fluxo anterior pode já ter removido recibos antes desse erro; não reverter a proteção para contornar a falha. Se necessário, publicar o serviço atualizado de limpeza sobre a imagem revertida. Não há reversão automática das migrations.

## Limites conhecidos

- AMR comprova autenticação recente, não consentimento exclusivo para uma operação. Um token roubado durante a janela recente ainda pode chamar a RPC se os arquivos estiverem removidos.
- Storage e SQL não formam uma transação única. Em falha posterior, arquivos já removidos não são restaurados; a repetição conclui a exclusão. Limpeza acima de cinco minutos exige repetir a autenticação.
- O serviço também enumera e remove objetos órfãos nos prefixos da própria conta quando o usuário solicita sua exclusão. Não executa limpeza retroativa de contas já removidas ou de caminhos históricos fora desse namespace.
- Cotações legadas que criaram uma despesa antes desta correção e perderam o vínculo podem requerer reconciliação, especialmente se a proposta escolhida mudou depois. Não há backfill destrutivo/automático desses gastos.
- O fence adiciona um trigger de validação em `storage.objects`, sem escrever metadados por SQL. Revalidar essa integração após upgrades do Storage; o schema é gerenciado pelo Supabase. Os testes confirmam serialização de metadados e limpeza pela API, não inspeção dos bytes físicos internos do provedor após upload rejeitado.
- A cópia externa de 18/10 usa ACL restrita e manifestos SHA-256; não equivale a ensaio de restauração integral nem a backup criptografado.
