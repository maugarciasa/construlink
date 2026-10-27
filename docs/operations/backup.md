# Backup e ensaio de restauração

## Backup da produção (rotina do dono)

A produção guarda dados reais desde a 0.2.0 e, até 2026-10-08, não tinha backup demonstrado. O backup gerenciado do Supabase cobre só o banco: as fotos do bucket `receipts` ficam de fora. O script local (`scripts/backup.mjs`, abaixo) recusa banco remoto de propósito, então a rotina de produção usa a CLI do Supabase do projeto (`node_modules/.bin/supabase`, 2.118).

1. **Backup gerenciado: não há.** Em 2026-10-09, `supabase backups list --project-ref rghklwmvjolbgjpsqaiv` respondeu `pitr_enabled: false` e nenhum backup físico. O plano atual não guarda cópia; a rotina abaixo é a única. Para ter backup diário gerenciado, mude o plano do projeto.
2. **Cópia externa, semanal e antes de toda migration em produção.** Atalho com cifragem (AES-256-GCM, chave por scrypt) e manifest com SHA-256: `BACKUP_ROOT=<pasta nova fora do repo> BACKUP_PASSPHRASE=<16+ caracteres> node scripts/backup-producao.mjs` faz os quatro comandos abaixo, cifra tudo em `cifrado/` e apaga o texto claro. Para ler de volta: `BACKUP_PASSPHRASE=... node scripts/backup-producao.mjs --decrypt <pasta-cifrada> <saida>` (confere o hash de cada arquivo). Guarde a frase-senha longe da pasta do backup. Passo a passo manual, sem cifragem: Num terminal protegido, numa pasta vazia fora do repositório (`$BACKUP_ROOT`), com a CLI autenticada e ligada ao projeto de produção (`supabase link --project-ref <ref>`; confira o ref no painel antes):

   ```powershell
   supabase db dump --linked --role-only -f "$BACKUP_ROOT/roles.sql"
   supabase db dump --linked -f "$BACKUP_ROOT/schema.sql"
   supabase db dump --linked --data-only --use-copy -f "$BACKUP_ROOT/data.sql"
   New-Item -ItemType Directory -Path "$BACKUP_ROOT/receipts" | Out-Null
   supabase --experimental storage cp --linked --recursive ss:///receipts "$BACKUP_ROOT/receipts" *> "$BACKUP_ROOT/storage-copy.log"
   ```

   `data.sql` inclui `auth.users`. Confira a contagem: `select count(*) from public.receipts` no SQL Editor deve bater com o número de arquivos em `$BACKUP_ROOT/receipts`. Criptografe a pasta inteira antes de levá-la a armazenamento externo e guarde a chave em outro lugar.
3. **Ensaio de restauração, uma vez e depois a cada mudança grande de schema**, num projeto Supabase novo e descartável (nunca a produção). Siga [backup e restore por CLI](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore) com os três `.sql`, copie as fotos de volta com `storage cp --project-ref <ref-do-ensaio> --recursive "$BACKUP_ROOT/receipts" ss:///receipts`, aponte um `next dev` local para o projeto de ensaio, entre com uma conta restaurada e abra uma despesa com foto. Registre data, duração e divergências em `environment-record.md` e apague o projeto de ensaio.

## Ensaio de restauração do banco de produção (2026-10-27)

`scripts/backup-producao.mjs` gerou o backup cifrado do projeto `rghklwmvjolbgjpsqaiv`; a decifragem devolveu os quatro arquivos com o SHA-256 do manifest. `roles.sql`, `schema.sql` e `data.sql` foram aplicados no Postgres do Supabase local (descartável, depois zerado com `db:reset:local`): voltaram 2 usuários Auth, 1 obra, 12 despesas e 3 recibos, os mesmos números de produção. Os erros do psql foram esperados no local (parâmetro de role sem permissão, chaves primárias repetidas porque o schema `app_private` já existia, bucket padrão e tabelas de vetores do Storage). Ficou sem prova: login após restore (GoTrue) e restore num projeto hospedado.

**Limite conhecido:** a CLI 2.118 lista o bucket (`storage ls`) mas responde `StorageUnsupportedOperationError` em `storage cp` para disco. O script grava o inventário das fotos (`receipts-inventario.json`) e avisa que as imagens não foram copiadas; os comandos `storage cp ... ss:///receipts <pasta>` acima não funcionam nessa versão. Copiar as fotos exige outra versão da CLI ou a Storage API com a chave de serviço, fora do alcance do agente.

## Limite do script local

`node scripts/backup.mjs` cria um dump PostgreSQL custom-format apenas quando `BACKUP_DATABASE_URL` aponta para loopback (`localhost`, `127.0.0.0/8` ou `::1`). Ele rejeita hosts remotos, parâmetros de conexão extras, destinos relativos, caminhos de rede explícitos e destinos dentro do repositório. A senha da URL é passada ao `pg_dump` por variável de ambiente do processo, nunca como argumento ou saída de log. O manifest local contém horário UTC, tamanho e SHA-256, sem host ou credenciais.

Defina `BACKUP_DATABASE_URL` e `BACKUP_DESTINATION` por um terminal protegido ou gerenciador de segredos. O destino deve ser uma pasta absoluta local fora do repositório; no POSIX, o programa cria uma subpasta exclusiva com modo `0700`. No Windows, o modo POSIX não garante ACL restrita: antes de usar, configure e confira a ACL NTFS para permitir acesso apenas à conta operacional. O dump é dado financeiro sem criptografia. Criptografe-o antes de copiar para armazenamento externo e mantenha a chave separada. Não sincronize uma pasta de backup local automaticamente com pastas de projeto ou histórico Git.

`pg_dump` compatível com a versão principal do PostgreSQL precisa estar no `PATH`. O app container não é um job de backup e não inclui cliente PostgreSQL ou chave administrativa.

A validação resolve o destino pelo ancestral existente antes de criar a pasta, rejeita qualquer componente de link simbólico e recusa caminhos internos ao repositório sem deixar diretório residual.

Esse script não copia o bucket `receipts`; a cópia de banco e a de objetos precisam integrar um único ponto de corte. Para o ensaio controlado de um projeto Supabase, pause lançamentos e envio de fotos, e use o CLI instalado/autenticado no ambiente de backup. Confira `supabase storage ls --help` e `supabase storage cp --help` antes do uso. Exemplo de cópia dos objetos privados do bucket:

```powershell
supabase --experimental storage ls --project-ref $SOURCE_PROJECT_REF --recursive ss:///receipts *> "$BACKUP_ROOT/source-storage-list.txt"
$storageRoot = Join-Path $BACKUP_ROOT 'storage'
if (Test-Path $storageRoot) { throw 'Storage backup destination already exists; use an empty backup directory.' }
New-Item -ItemType Directory -Path $storageRoot | Out-Null
supabase --experimental storage cp --project-ref $SOURCE_PROJECT_REF --recursive ss:///receipts $storageRoot *> "$BACKUP_ROOT/storage-copy.log"
```

Use uma pasta de trabalho com acesso restrito, fora do repositório, e inclua lista/log junto do dump apenas depois de verificar que não contêm credenciais. A listagem pode revelar caminhos; mantenha-a criptografada com os arquivos. Esse fluxo usa cópia direta do CLI; não cria nem registra URLs assinadas.

Depois da cópia, gere um inventário privado ordenado por caminho, com bucket, caminho relativo, tamanho e SHA-256 de cada arquivo. Compare a quantidade e os caminhos com a listagem da origem e compare caminho e tamanho com `receipts.storage_path` e `receipts.size_bytes` em uma consulta administrativa protegida. Arquivo ausente, path extra ou tamanho divergente reprova o backup. Armazene o inventário no mesmo conjunto criptografado; nunca o imprima no log compartilhado.

```powershell
$bucketRoot = Join-Path $BACKUP_ROOT 'storage'
$objects = @(Get-ChildItem $bucketRoot -File -Recurse | ForEach-Object {
  [pscustomobject]@{
    path = [IO.Path]::GetRelativePath($bucketRoot, $_.FullName).Replace('\', '/')
    bytes = $_.Length
    sha256 = (Get-FileHash $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
  }
} | Sort-Object path)
[pscustomobject]@{ version = 1; bucket = 'receipts'; objects = $objects } |
  ConvertTo-Json -Depth 5 |
  Set-Content (Join-Path $BACKUP_ROOT 'storage-manifest.json') -Encoding utf8
```

## Checagem do arquivo

```powershell
node scripts/restore-check.mjs <pasta-do-backup>/database.dump
```

O comando verifica o tamanho, o SHA-256 e a legibilidade do archive com `pg_restore --list`. Ele é deliberadamente offline: não recebe alvo de banco e não executa restauração. Sucesso comprova integridade do arquivo desde a criação do manifest, não comprova que migrations, Auth, Storage ou aplicação podem ser restaurados.

## Ensaio local de restauração executado

Em 29/09/2026, um usuário Auth sintético e um PDF privado foram criados no Supabase local isolado. O login desse usuário na origem passou. Um dump custom-format de 1.865.744 bytes foi restaurado em uma base temporária vazia com `pg_restore --exit-on-error --no-owner --no-acl`. Consultas à base restaurada confirmaram o usuário, um marcador de `raw_user_meta_data`, hash de senha presente sem revelar seu conteúdo, registro do objeto Storage e bucket privado. A base restaurada não foi conectada ao serviço GoTrue; isso comprova recuperação de metadados Auth, não login após restore.

Os bytes do PDF foram copiados para uma árvore local e depois enviados novamente ao objeto privado. A leitura posterior produziu o mesmo SHA-256 da cópia, `a69045d60028f78f4eebab480976bd25f5940c14cf8a7b2ce3e35ccbb6122fd3`. O Supabase CLI 2.118.0 retornou `StorageUnsupportedOperationError` ao tentar `storage cp --local` entre Storage e sistema de arquivos; o teste local de bytes usou a Storage API. Os exemplos CLI com `--project-ref` para projeto hospedado ainda precisam ser exercitados em staging.

O usuário sintético, o objeto, a base e o archive temporários foram removidos e a ausência foi verificada. A revisão automática bloqueou a remoção de arquivos de fixture sem segredo que restaram em `%TEMP%\construlink-storage-probe-8d5e4f7b-2342-47ca-a3a4-c61a88b8c9e7`. O ensaio local não mediu RPO/RTO nem coordenou um ponto de corte sob uploads concorrentes. Portanto, restore integral Supabase e login Auth após restore continuam não comprovados.
## Recuperação integral Supabase

O dump local e a checagem acima não são um backup integral validado de um projeto Supabase hospedado. Backups do banco não incluem os bytes dos objetos do Storage. Um restore real precisa preservar separadamente os dados Auth e suas configurações, migrations, funções/políticas, buckets e os arquivos reais. O método aceito varia com a versão e o plano do projeto. Não envie `database.dump` para um projeto hospedado usando `pg_restore` sem validar antes o procedimento suportado pela versão do Supabase; objetos gerenciados e ownership podem requerer dumps lógicos e etapas específicas.

Ensaio obrigatório em destino novo, isolado e descartável:

1. Registre o backup e o ponto de corte. Confirme visualmente o identificador do projeto de staging; não use produção como alvo do ensaio.
2. Siga o procedimento vigente do Supabase para restaurar banco/Auth no destino vazio, incluindo roles, schema e dados conforme aplicável. Preserve as configurações de Auth/SMTP/redirecionamentos por configuração segura; não copie tokens antigos para o relatório.
3. Restaure os buckets privados pelas migrations e confira `public = false`. Copie os bytes do conjunto criptografado para o bucket vazio do projeto de ensaio com o método suportado pela versão. Exemplo com CLI, após revisar `--help` e confirmar o projeto-alvo:

   ```powershell
   supabase --experimental storage cp --project-ref $RESTORE_PROJECT_REF --recursive "$BACKUP_ROOT/storage" ss:///receipts *> "$BACKUP_ROOT/storage-restore.log"
   $verifyRoot = [IO.Path]::GetFullPath($RESTORE_VERIFY_ROOT)
   if (Test-Path $verifyRoot) { throw 'Restore verification directory already exists; use an empty directory.' }
   New-Item -ItemType Directory -Path $verifyRoot | Out-Null
   supabase --experimental storage cp --project-ref $RESTORE_PROJECT_REF --recursive ss:///receipts $verifyRoot *> "$BACKUP_ROOT/storage-verify-download.log"
   ```

   Gere o mesmo inventário usando `$verifyRoot` como raiz dos objetos e compare os arrays `objects` dos manifests ordenados por `path`, sem escrever caminhos no log compartilhado. Confirme que toda linha de `receipts` tem o objeto referenciado com o tamanho esperado; valide a leitura com sessão autenticada de staging. Nunca torne o bucket público e não use/registre URL assinada. Metadados PostgreSQL sozinhos não recriam os arquivos.
4. Reaplique e confira as migrations/políticas próprias do Construlink. Faça login com a identidade restaurada, abra uma despesa com foto e valide RLS com outro usuário de staging.
5. Compare os totais por obra e categoria (`work_category_totals`, `work_month_totals`) com os valores registrados no ponto de corte. Registre tempo, divergências, RPO/RTO observados e elimine cópias temporárias por procedimento seguro.

O gate só passa depois de um restore integral demonstrado em staging com objetos e login. O script atual não gera manifest de objetos/contagens financeiras e não executa nem certifica esse ensaio. Nesta fase, portanto, restore integral Supabase permanece não comprovado.

Referências: [backups do banco Supabase](https://supabase.com/docs/guides/platform/backups) documentam que os objetos Storage não estão no backup do banco; [download/cópia de objetos](https://supabase.com/docs/guides/storage/management/download-objects) documenta CLI e endpoint S3 compatível; [backup e restore por CLI](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore) documenta passos específicos de migração do banco/Auth.
