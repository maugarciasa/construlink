# Importação de referências de custo

O módulo guarda retratos versionados de SINAPI e CUB para consulta e comparação. Importar uma referência não publica nem altera orçamento, custo reconhecido, compromisso, conta ou pagamento.

## Origem e uso dos dados

- Obtenha o arquivo diretamente com o publicador ou por meio de uma licença que permita seu uso. A aplicação não faz scraping, download automático nem consulta paga.
- A CAIXA publica relatórios mensais do SINAPI em arquivos XLSX e mantém documentação técnica para interpretar insumos e composições. Consulte a [página oficial do SINAPI na CAIXA](https://www.caixa.gov.br/poder-publico/modernizacao-gestao/sinapi/Paginas/default.aspx). O SINAPI é produzido em parceria entre CAIXA e IBGE, com atribuições descritas pelo [IBGE](https://www.ibge.gov.br/estatisticas/economicas/precos-e-custos/9270-sistema-nacional-de-pesquisa-de-custos-e-indices-da-construcao-civil.html).
- O CUB é divulgado pelos Sinduscons estaduais. O [art. 54 da Lei 4.591/1964](https://www.planalto.gov.br/ccivil_03/leis/l4591compilado.htm) determina a divulgação mensal dos custos unitários; essa obrigação, por si só, não define permissão para republicar as tabelas em uma aplicação. O painel da [CBIC sobre custo da construção](https://cbic.org.br/hubdedados/custo-construcao/) apresenta séries e marca diversas tabelas como restritas. Por isso, cada linha CUB fica identificada como dado fornecido pelo usuário. A aplicação não preenche ou redistribui esses valores.
- Verificação das páginas oficiais em 29/09/2026 confirmou a publicação dos relatórios SINAPI pela CAIXA, mas não encontrou uma licença explícita que resolva armazenamento e redistribuição dentro deste produto. A disponibilidade para consulta não é tratada como autorização ampla. Até a confirmação dos termos para cada fonte, use arquivos fornecidos pelo usuário e não inclua datasets oficiais no repositório ou em uma instalação compartilhada.
- O módulo registra título, publicador informado, endereço HTTPS opcional, evidência/base de acesso ou licença declarada, competência, UF, desoneração, nome da planilha escolhida quando houver, nome e tamanho do arquivo original, além de SHA-256. Esses campos preservam proveniência declarada; o sistema não atesta autenticidade, licença ou correção técnica da fonte.
- O arquivo original fica em bucket privado, separado por usuário e obra. A URL de download é assinada por 60 segundos. Versões e itens são somente acréscimo; nenhuma atualização futura substitui o retrato anterior.
- Verifique os termos aplicáveis antes de enviar arquivos. Este módulo não é uma avaliação jurídica de direitos de uso ou redistribuição.

## CSV aceito

Use UTF-8, com cabeçalho e quatro colunas obrigatórias. Descrições aceitam até 500 caracteres para comportar composições SINAPI extensas:

> código;descrição;unidade;preço unitário  
> SINAPI-001;Exemplo fornecido pelo usuário;M3;1.234,56

O cabeçalho também reconhece code, codigo da composicao, codigo do insumo, description, descricao da composicao, unidade, unit e preco unitario. O separador pode ser vírgula ou ponto e vírgula; a aplicação o identifica pelo cabeçalho. Se o CSV usar vírgula como separador, valores com vírgula decimal devem estar entre aspas. Dinheiro deve usar o formato brasileiro com até duas casas decimais. A entrada 1,001 é rejeitada; 1.001 representa agrupamento de milhares no formato brasileiro.

Arquivo CSV: até 4 MiB e 10.000 itens. O parser rejeita cabeçalhos ambíguos, linhas com colunas faltantes/extras, código repetido, preço zero/negativo ou com fração menor que um centavo, textos com prefixos de fórmula e conteúdo fora do limite. Um arquivo com qualquer erro não grava linha alguma.

## XLSX aceito

O parser lê diretamente entradas ZIP/XML com `saxes` e os recursos nativos do Node; não materializa o workbook completo nem faz requisição externa. Limites: 15 MiB comprimidos, 160 MiB descompactados no total, 32 MiB por entrada, 512 entradas ZIP, 100 planilhas e, na planilha selecionada, 70.000 linhas, 128 colunas e 750.000 células preenchidas. A importação aceita até 10.000 linhas com preço válido.

O parser procura cabeçalhos compatíveis nas primeiras 40 linhas visíveis. Se houver várias planilhas compatíveis, escolha uma explicitamente. Células de preço numéricas só são aceitas quando representam até duas casas decimais; preços textuais seguem o formato brasileiro. Fórmulas nos campos importados são recusadas, exceto a fórmula de hyperlink de código específica publicada nas composições CAIXA: ela deve corresponder estritamente ao padrão conhecido, e o parser extrai o código numérico da expressão sem executar fórmula alguma. Fórmulas em colunas que não são importadas são ignoradas. Links externos só são aceitos nos materiais técnicos hospedados no domínio e caminho SINAPI da CAIXA; macros, referências externas de workbook, ZIP64 e estruturas ZIP fora dos limites são recusados. Linhas e planilhas ocultas não são importadas.

Além de cabeçalho plano, a seleção de UF reconhece os relatórios CAIXA de insumos (`ISD`, `ICD`, `ISE`) com colunas de preço por UF e os relatórios de composições (`CSD`, `CCD`, `CSE`) com cabeçalho de duas linhas, preço `Custo (R$)` e coluna `%AS`. A UF escolhida determina a coluna de preço; composições sem preço positivo nessa UF ficam fora da prévia e são contabilizadas como linhas sem preço. A estrutura completa do arquivo CAIXA de agosto de 2026 foi validada localmente nas seis planilhas para SP. Outras competências, UFs e permissões de uso ainda precisam de confirmação própria. Para outros formatos, exporte as colunas escolhidas para CSV UTF-8 e confira a prévia.

## Versionamento e precisão

Cada versão armazena a fonte, hash do arquivo, planilha escolhida quando houver, UF, competência e indicador de desoneração. Preços unitários entram como centavos inteiros (bigint); nenhuma conversão monetária usa ponto flutuante. Códigos repetidos ignorando maiúsculas/minúsculas são rejeitados. A busca de itens procura por código ou descrição e mantém o preço em centavos textuais até a apresentação.

Para atualizar dados, crie uma nova versão dentro da base existente. A repetição do mesmo arquivo, competência, UF, desoneração e planilha na mesma base retorna a versão já armazenada, sem duplicar itens. O fluxo padrão também reutiliza a base existente com o mesmo tipo e nome. Planilhas diferentes do mesmo XLSX têm identidades próprias, preservando os preços de cada seleção. Rótulo, competência, UF e desoneração podem se repetir quando a aba selecionada é diferente. A importação não associa referências automaticamente a itens de orçamento e não altera versões aprovadas.

Não existem linhas SINAPI ou CUB de demonstração em produção. Fixtures de teste usam descrições e valores artificiais exclusivamente no ambiente local.
