---
name: capital-base
description: Regras de todo chat do Capital + (o app de orçamento por categorias deste repositório) — arquitetura, como testar, como trabalhar ao lado dos outros chats de módulo no mesmo checkout, e quando fazer commit e deploy. Use sempre junto com a skill do módulo (capital-lancamentos, capital-cartao, capital-reserva…), antes de mexer em qualquer coisa do Capital +.
---

# Capital + — base de todo chat

Cada parte do app tem um chat próprio e uma skill própria (`capital-<parte>`). Esta skill é o que
vale para todos. Leia-a inteira antes de começar; depois, a do seu módulo.

## Quem é o dono e como ele trabalha

- **Responda sempre em português.** Chame o app de **"Capital + "** na interface (espaço sem quebra,
  U+00A0, antes do "+"); no código, pastas e banco continua "Capital".
- O dono é **um usuário entre vários** (amigos e beta testers usam o app): nada pode ser construído
  em volta dos hábitos dele. Valor pessoal vira configuração por conta, com padrão neutro.
- Ele quer um app que **não precise de curso**: pouco texto (uma linha curta de ajuda por tela, o
  resto num ⓘ), palavras do dia a dia (veja "Palavras da interface" no `README.md`).
- **Nada é obrigatório**: informação nova sempre tem "Não informar" e o vazio é um grupo de verdade
  ("Não informado", nunca "Sem cartão").
- Serviços de fora: **grátis e sem token/cadastro** (a única exceção aceita é o Meu Pluggy do
  módulo Bancos). IA paga, nunca.
- Decisões antigas dele estão na memória do projeto (`MEMORY.md`, carregada em todo chat) e na
  seção "Decisões do dono" de cada skill. Não reabra uma decisão já tomada.

## Arquitetura em uma tela

- Next.js **16** (App Router, React 19, Tailwind 4). **Não é o Next que você conhece**: antes de
  escrever código de framework, leia o guia em `node_modules/next/dist/docs/` (veja `AGENTS.md`).
  O antigo `middleware.ts` é `proxy.ts`.
- Telas: `app/(app)/…` (protegidas) compõem `components/screens/<Tela>Screen.tsx`.
- API: `app/api/v1/**/route.ts` é o único caminho até o banco (Zod em `lib/server/validation.ts`,
  helpers em `lib/server/http.ts`, sessão exigida em toda rota).
- Regras puras (sem React nem banco): `lib/budget`, `lib/reminders`, `lib/banks`, `lib/modules`,
  `lib/gamification`, `lib/categoryText`. Lógica nova de cálculo vai para lá, com teste.
- Servidor: `lib/server/*` (Drizzle sobre Postgres próprio no Orange Pi — nunca Supabase nem banco
  na nuvem). Repositórios principais: `budgetRepository.ts` (meses, gastos, rendas, tags,
  configurações) e `walletRepository.ts` (cartões, parcelamentos, contas do mês, reserva).
- Navegador fala com a API por `lib/storage/httpRepository.ts` / `apiClient.ts` (o `apiClient`
  dispara `capital:data-changed` depois de toda gravação).
- Ficha de cada módulo: `lib/modules/catalog.ts` (nome, grupo, dependências, tela, widget).
  Todo módulo está **sempre ligado** para todos; só os **restritos** somem para quem não tem acesso.
- O `README.md` é a documentação viva e detalhada de cada módulo: **atualize a seção do seu módulo**
  quando o comportamento mudar.

## Toda mudança de módulo leva junto

- **Tour** do módulo em `lib/modules/tours.ts`: no máximo 4 passos, uma linha cada, âncoras
  `data-tour` que existam na tela (um teste confere). O tour nunca começa sozinho, só pelo "?"
  (`ModuleHelpButton`).
- **Configuração do módulo** fica na engrenagem da tela dele, nunca em Configurações.
- **Teste automático do servidor** (`lib/server/selfTest/checks/*.ts`): funcionalidade grande nova
  ganha um cenário real ali.
- **Edição** sempre numa `BottomSheet` com `<form>` (o "Salvar as alterações?" e o botão voltar do
  celular vêm de graça). Tela com mês usa `MonthSwipe`.
- **Missões**: se a mudança cria um "lugar novo para ir", veja a skill `capital-missoes` (XP só por
  uso, nunca por resultado).
- Migração de banco: edite `lib/server/db/schema.ts` e rode `npm run db:generate` (gera o próximo
  `drizzle/00NN_*.sql`; o servidor aplica ao subir). Dados de antes se ajeitam com uma migração de
  código única marcada em `job_runs` (veja as `*Migration.ts` em `lib/server`).

## Vários chats, um checkout só

Os chats de módulo trabalham **na mesma pasta e no mesmo branch** (`claude/blissful-heisenberg-3t8luw`).
Por isso:

1. Ao começar, rode `git status --short`. Arquivo alterado que não é da sua parte **é de outro
   chat**: não reverta, não formate, não inclua no seu commit.
2. Commit só com os seus arquivos (`git add <caminhos>`), **nunca** `git add -A` / `git add .`.
3. Arquivos compartilhados (`catalog.ts`, `tours.ts`, `schema.ts`, `drizzle/`, `README.md`,
   `globals.css`, `components/ui`): mude o mínimo e releia o arquivo logo antes de editar. Se
   dois chats precisarem de migração ao mesmo tempo, o segundo espera o primeiro gerar a dele.
4. Mudança que é de outra parte (ex.: o Cartão precisa de algo em Lançamentos): faça só se for
   pequena e necessária, e diga ao dono qual chat cuida daquilo.

## Como conferir

- Testes: `npm test -- --maxWorkers=4` (com falhas de worker do PGlite, `--maxWorkers=2`). Um
  teste do `OnboardingWizard` pode estourar o tempo sob carga: rode de novo antes de culpar a mudança.
  Também `npm run lint` e `npx tsc --noEmit`.
- Mudança visual: suba o servidor com o preview `capital-dev` (`.claude/launch.json`) e **use a tela
  você mesmo** no navegador embutido, em 375×812, claro e escuro. Não mande screenshots ao dono.
- Login: a conta é do dono. Ao cair na tela de login, peça para ele entrar — ou use a conta de
  teste `.test` do `.env.local` (zera a cada login; nunca escreva a senha no chat). Detalhes e o
  plano B sem banco (PGlite) na memória `capital-first-access-test-account`.

## Commit e deploy

- **Sem commit nem deploy até o dono aprovar** (ele costuma querer ver no localhost primeiro).
  Várias rodadas de ajuste viram um commit só. Mensagem em português, no estilo do `git log`.
- Deploy: push e depois `./update.sh` no Orange Pi — o passo a passo (rede, SSH, logs só em
  `~/capitalapp/logs`, nunca escrever na home do Pi) está na memória `capital-deploy-orange-pi`.
  Nunca rode o `update.sh` do Capital + e do Invest + ao mesmo tempo. Depois do deploy, confira os
  logs do container (e as tabelas novas, se houve migração).

## Mantenha a sua skill viva

Quando o dono decidir algo novo sobre o seu módulo, acrescente em "Decisões do dono" da skill do
módulo (`.claude/skills/capital-<parte>/SKILL.md`), com a data, além da memória do projeto. Se um
arquivo citado na skill mudou de nome ou sumiu, corrija a skill. **Se a edição da skill for
bloqueada** (a permissão automática costuma barrar `.claude/`), não insista: termine a sua resposta
com o texto exato a mudar em cada skill, que o chat central aplica.

## Quem manda os pedidos

O dono faz os pedidos num chat central, que escolhe o chat certo, ajusta modelo e esforço e manda o
pedido já explicado. Termine cada tarefa com um resumo curto (o que mudou, como conferir, o que
ficou pendente): o chat central lê esse resumo e leva ao dono. Se o dono responder direto aqui,
siga o que ele disser.
