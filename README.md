# Minha Obra

Aplicação independente para acompanhar a construção de uma residência. Este repositório contém a base Next.js; o domínio financeiro, o banco e as telas do MVP entram nas tarefas seguintes do [plano](docs/superpowers/plans/2026-09-28-minha-obra-implementation.md).

## Requisitos e versões fixadas

- Node.js 24.x para CI e futura imagem Docker (Node instalado durante a criação: 26.7.0). O runtime de produção deve usar a mesma linha 24.x.
- Next.js 16.3.6, React 19.3.0, Tailwind CSS 4.3.3, TypeScript 5.x, Vitest 5.0.2, Playwright 1.63.0 e Supabase CLI 2.118.0. As versões exatas resolvidas estão no `package-lock.json`.
- Docker é necessário para executar o Supabase local e os testes de banco/integração. A aplicação de produção terá sua imagem definida na tarefa de deploy.

As versões foram conferidas na [documentação do Next.js](https://nextjs.org/docs/app/getting-started/installation), na [instalação do Tailwind CSS](https://tailwindcss.com/docs/installation/framework-guides/nextjs) e no registro npm em 28/09/2026. O Next.js 16 exige Node >=20.9; Node 24 foi escolhido como runtime comum ao CI e à futura imagem.

## Iniciar

```sh
npm ci
cp .env.example .env.local
npm run dev
```

Atualize `.env.local` com URL e chave publicável do projeto Supabase próprio. `NEXT_PUBLIC_*` é incorporado ao JavaScript público; nunca coloque senha, service role ou secret key nessas variáveis. Segredos futuros ficam em módulos importados apenas pelo servidor. A página inicial mostra um aviso controlado quando a configuração pública está ausente ou inválida.

## Verificar

```sh
npm run lint
npm run typecheck
npm run test:unit
npm run build
```

O pipeline CI também executa `npm run test:e2e`. Após a adição de `supabase/config.toml` na tarefa de banco, executará `supabase start`, `npm run test:db` e `npm run test:integration`; essas suítes ficam separadas dos testes unitários puros. O teste E2E inicial verifica a página sem configuração; não requer credenciais reais.
