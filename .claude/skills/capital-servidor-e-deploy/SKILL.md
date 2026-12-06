---
name: capital-servidor-e-deploy
description: Servidor, banco e publicação do Capital + — o Postgres próprio no Orange Pi, Drizzle e migrações, Docker e o update.sh, o deploy no Pi, o túnel Cloudflare e o HTTPS, a agenda em segundo plano (jobs de minuto e de hora), os backups (dumps e Syncthing), as variáveis do .env, o serviço de cotações compartilhado com o Invest + e o banco de desenvolvimento. Use para pedidos sobre infraestrutura, deploy, banco de dados, migrações, Docker, agenda de jobs ou backups.
---

# Servidor, banco e deploy

Leia antes a skill `capital-base`. Não é um módulo: é onde todos rodam. Os detalhes de rede e
acesso (endereços, SSH, o que já deu errado) estão nas memórias do projeto — leia
`capital-deploy-orange-pi`, `capital-backup-syncthing`, `capital-first-access-test-account` e
`invest-plus-split` antes de mexer.

## Onde está no código

- Banco: `lib/server/db/schema.ts` (todas as tabelas), `db/index.ts` (`getDb`), `db/migrate.ts`,
  `drizzle/*.sql` + `drizzle/meta` (gerados por `npm run db:generate`), `scripts/db-migrate.ts`;
  as migrações são aplicadas ao subir (`instrumentation.ts`).
- Migrações de dados únicas, marcadas em `job_runs`: `lib/server/*Migration.ts` (ex.:
  `fixedTopicsMigration`, `carryOnCloseMigration`, `modulesAlwaysOnMigration`, `reserveModuleMigration`).
- Agenda: `lib/server/scheduler.ts` (a cada minuto, 5 s depois da virada: lembretes, faturas, contas
  do mês; de hora em hora: bancos, novidades, testes automáticos; `SCHEDULER=off` desliga),
  `jobRuns.ts` (recupera o que ficou para trás depois de um deploy, sem mandar duas vezes).
- HTTP: `lib/server/http.ts`, `httpError.ts`, `origins.ts` (`APP_ALLOWED_ORIGINS`), `clientIp.ts`
  (`cf-connecting-ip`), `loadGuard.ts`, `rateLimit.ts`, `appUrl.ts`; portão `proxy.ts`.
- Segredos: `lib/server/secretBox.ts` (`ENCRYPTION_KEY`; sem ela os segredos guardados não abrem),
  `.env.example` (todas as variáveis, com os comandos para gerar). **Nunca** mostre valores do
  `.env.local` no chat.
- Cotações: `lib/server/quotes.ts` pede ao serviço do **Invest +** (`QUOTES_SERVICE_URL`, padrão
  `http://invest:3000` pela rede Docker, com `QUOTES_SERVICE_TOKEN` igual nos dois apps);
  `investApp.ts` (`INVEST_URL`).
- Docker e deploy: `Dockerfile`, `docker-compose.yml` (porta 3000 só em `127.0.0.1` ou
  `CAPITAL_BIND`; `APP_ALLOWED_ORIGINS` também é build arg — reconstrua quando mudar), `update.sh`
  (`git pull --ff-only`, `docker compose up -d --build`, limpa imagens, mostra status e logs; recusa
  rodar sem o banco no ar).
- Banco no Pi: `deploy/postgres/*` (Postgres 17, backup diário `backup.sh`, `restore.sh`,
  `add-invest.sh` para os bancos do Invest +, rede Docker `capital-db`, container `capital-postgres`).
- Testes: o repositório roda contra PGlite em memória (`lib/server/__tests__`); `vitest.config.mts`
  exclui `.claude/**`.
- README: "Como rodar", "Publicar no Orange Pi", "Arquitetura", "Agenda em segundo plano",
  "Camada de dados", "Proteção contra sobrecarga".

## Regras que não podem quebrar

- **Banco próprio no Orange Pi**, só alcançado pelo servidor do app. Nada de Supabase, BaaS ou banco
  na nuvem (as skills `supabase*` instaladas não se aplicam ao Capital +).
- Desenvolvimento usa o banco `capital_dev` do Pi; produção `capital` (o usuário de dev não lê a
  produção, e ler a produção pede o OK do dono). Sem acesso ao Pi, o plano B é PGlite local —
  sempre revertido antes do commit.
- Deploy: commit e push, depois `./update.sh` no Pi em segundo plano, com o log em
  `~/capitalapp/logs/`. **Nunca escreva nada na home (`~`) do Pi.** Nunca rode o build do Capital +
  e do Invest + ao mesmo tempo. Depois, confira `docker ps`, os logs do container e, com migração,
  as tabelas novas. O Pi pode ter commits que não estão no GitHub: confira `git status -sb` lá.
- Só HTTPS de ponta a ponta (cookie `Secure`, instalação do PWA): túnel Cloudflare até a porta 3000.
  Não troque o domínio (perde a instalação no celular).
- Toda escrita num mês roda em transação com trava por usuário (`pg_advisory_xact_lock`) e
  recalcula em cascata os meses seguintes.
- Tabelas do Diagrama e `gmail_*` continuam no banco, sem uso: apagar (fase F7 do Invest +) só com
  o OK do dono.

## Decisões do dono e pendências

- 2026-09-15: sair do Supabase para Postgres próprio no Pi, com autenticação própria.
- 2026-11-02: backups vão ao "Servidor" pelo Syncthing — o aceite no lado do servidor estava
  pendente (confira o `remoteState` antes de supor que sincroniza).
- 2026-11-04: nada de arquivos soltos na home do Pi.
- 2026-11-10: Invest + no ar, com o serviço de cotações único para os dois apps.
- Pedido para desligar o PC ao terminar à noite: veja a memória `overnight-run-shutdown-watchdog`.
