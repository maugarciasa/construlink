# PWA e uso sem conexão

O Construlink publica um manifesto em `/manifest.webmanifest` e registra `/sw.js` no escopo da aplicação. O app shell offline contém apenas a página genérica `/offline.html` e ícones próprios. O worker mantém esse conteúdo no cache `construlink-shell-v2`.

Navegações sempre tentam a rede e nunca são gravadas no CacheStorage. Se a rede falhar, o worker mostra a página genérica sem valores, nomes de obras, lançamentos ou documentos (mesmo em caso de contingência após logout através do fallback HTML embutido). Chamadas de API, Auth, Storage e requisições de documentos passam direto para a rede. O app não guarda dados de leitura offline.

## Rascunho de despesa sem sinal

Decisão: se o sinal cair na hora de salvar uma despesa nova, só os campos de texto (obra, categoria, data, valor, descrição, fornecedor, observação, pagamento) ficam em um rascunho no IndexedDB do aparelho (`construlink-drafts`, store `expenses`). Fotos e áudio nunca são guardados: com foto anexada o app não enfileira e pede para tirar a foto de novo quando houver sinal. Edição de despesa existente também não é enfileirada.

O rascunho é enviado por `saveExpenseAction` quando o aparelho volta a ter conexão (evento `online`, ao abrir o app ou ao voltar à aba) e é apagado do aparelho assim que o envio dá certo. Não há cache de listas, obras ou valores já salvos, nem Background Sync. Enquanto houver rascunho, uma faixa no topo do conteúdo avisa “N despesa(s) aguardando sinal”. O envio usa `confirmDuplicate`, então o aviso de duplicidade não trava o rascunho. Cada rascunho pertence ao usuário que o criou: outra conta no mesmo aparelho não os vê nem os envia. Ao sair da conta (botão Sair) os rascunhos desse usuário são apagados, com aviso antes se houver algum pendente. Se a sessão simplesmente expirar, eles ficam no aparelho até o mesmo usuário entrar de novo; limpar os dados do site também os apaga. Um rascunho rejeitado pelo servidor (por exemplo, valor inválido) não trava os demais: aparece na faixa com o motivo e o botão “Descartar”.

## Rascunho do formulário de nova despesa

Decisão: sair da tela, recarregar ou o sistema fechar o app não apaga o que foi digitado em Nova despesa. A cada mudança, os campos de texto e os produtos ficam no `localStorage` do aparelho (`construlink:nova-despesa:v1:<usuário>:<obra>`, ver `src/modules/expenses/expense-form-draft.ts`). Ao abrir o formulário de novo, eles voltam preenchidos com a faixa “Rascunho recuperado” e o botão “Descartar”. Fotos e áudio nunca são guardados.

Este rascunho é separado da fila sem sinal e nunca é enviado sozinho: só vira despesa quando a pessoa toca em Salvar. Ele é apagado ao salvar, ao entrar na fila sem sinal, em “Descartar”, em Cancelar, ao sair da conta e ao excluir a conta; com mais de 7 dias ele é descartado na próxima abertura do formulário. Se a sessão só expirar, ele espera o mesmo usuário voltar. Outra conta no mesmo aparelho não o vê.

O botão “Instalar app” só aparece quando o navegador emite `beforeinstallprompt`. Navegadores sem esse evento não recebem um botão de instalação falso; no iOS, a instalação depende do fluxo nativo de compartilhamento do Safari. Instalação depende de HTTPS, manifesto válido e suporte do navegador.

O logout atual termina em uma navegação completa para `/entrar`. O service worker preserva o shell público corrente e limpa versões obsoletas (`construlink-shell-*`). A contingência offline continua assegurada para navegações públicas ou de erro de rede.

Verificações locais estão em `tests/unit/pwa.test.ts` e `e2e/pwa.spec.ts`. A E2E com usuário real do Supabase local cobre acesso privado offline e logout; ela fica ignorada se `CONSTRULINK_E2E_CONFIG` não estiver `valid`. Playwright local prova o shell offline e o comportamento do prompt simulado. Não prova instalação nativa em iOS, Android ou desktop.
