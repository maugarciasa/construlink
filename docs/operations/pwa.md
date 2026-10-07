# PWA e uso sem conexão

O Construlink publica um manifesto em `/manifest.webmanifest` e registra `/sw.js` no escopo da aplicação. O app shell offline contém apenas a página genérica `/offline.html` e ícones próprios. O worker mantém esse conteúdo no cache `construlink-shell-v2`.

Navegações sempre tentam a rede e nunca são gravadas no CacheStorage. Se a rede falhar, o worker mostra a página genérica sem valores, nomes de obras, lançamentos ou documentos (mesmo em caso de contingência após logout através do fallback HTML embutido). Chamadas de API, Auth, Storage e requisições de documentos passam direto para a rede. O app não permite criar ou sincronizar lançamentos offline.

O botão “Instalar app” só aparece quando o navegador emite `beforeinstallprompt`. Navegadores sem esse evento não recebem um botão de instalação falso; no iOS, a instalação depende do fluxo nativo de compartilhamento do Safari. Instalação depende de HTTPS, manifesto válido e suporte do navegador.

O logout atual termina em uma navegação completa para `/entrar`. O service worker preserva o shell público corrente e limpa versões obsoletas (`construlink-shell-*`). A contingência offline continua assegurada para navegações públicas ou de erro de rede.

Verificações locais estão em `tests/unit/pwa.test.ts` e `e2e/pwa.spec.ts`. A E2E com usuário real do Supabase local cobre acesso privado offline e logout; ela fica ignorada se `CONSTRULINK_E2E_CONFIG` não estiver `valid`. Playwright local prova o shell offline e o comportamento do prompt simulado. Não prova instalação nativa em iOS, Android ou desktop.
