---
name: capital-missoes
description: Módulo Missões do Capital + — missões, XP e níveis (a árvore Semente → Floresta), a faixa das Missões no topo da Início com o "Resgatar" do XP do dia, o XP que voa até a árvore, o cartão de nível novo, a boas-vindas da conta nova e as frases "Você sabia?". Use para pedidos sobre gamificação, missões, XP, níveis ou as frases do dia.
---

# Missões e XP

Leia antes a skill `capital-base`. Não depende de nenhum módulo. Grupo "Seu progresso" (o
primeiro do menu ☰). **Não é widget**: é uma faixa fixa no topo da Início.

## O que é para a pessoa

Tarefas pequenas que dão XP, e o XP sobe o nível. A faixa (embaixo da saudação da Início) mostra a
árvore e o nível, a barra até o próximo, a próxima missão e, enquanto o XP de hoje não foi
resgatado, o botão **Resgatar** (+10 XP); some quando não há missão aberta. A tela `/missoes` tem o
nível em destaque, as missões por período ("Conhecer os módulos" recolhido) e o XP de cada mês.
Tocar numa missão leva ao lugar e destaca o único botão a tocar. A frase "Você sabia?" do dia fica
na faixa e no card de Missões da bandeja.

## Onde está no código

- Regras: `lib/gamification/missions.ts` (`MISSIONS`, períodos, `visitsForPath`) e `levels.ts`.
- UI: `components/missions/*` (`MissionsBar`, `MissionsCard`, `MissionsProvider`, `LevelUpCard`,
  `WelcomeCard`, `FactLine`, `xpFlight.ts`, `useMissionAction.ts`, `levelVisuals.tsx`);
  tela `components/screens/MissoesScreen.tsx`, rota `app/(app)/missoes/page.tsx`.
- Servidor: `lib/server/missionsRepository.ts`, rota `app/api/v1/missions/route.ts`
  (`POST` confere o que os dados mostram, grava, devolve nível, missões, XP por mês e o fato do dia).
- Frases: `lib/motivation/facts.ts` (`DEFAULT_FACTS`, `factOfDay`), `lib/server/factsRepository.ts`,
  `motivation.ts` (push semanal "Frase da semana", segundas 09:00 de São Paulo); edição na
  Administração (`components/admin/FactsCard.tsx`, rotas `api/v1/admin/facts/**`).
- Tabelas: `xp_events` (a chave primária garante "uma vez por período"), `investing_facts`.
- Testes: `lib/gamification/__tests__`, `lib/server/__tests__/(missions|motivation|factsRepository)`,
  `components/missions/__tests__`, `lib/motivation/__tests__`. Teste do servidor: `missionsChecks`
  em `selfTest/checks/assistant.ts`.
- README: "Missões e XP".

## Regras que não podem quebrar

- **XP nunca vem de mentira**: premia **usar** o app (lançar, conferir, visitar), nunca um
  **resultado** (quanto investiu, meta batida, sobra). Nunca crie missão por valor ou resultado.
- XP fixo por missão, **uma vez por período** pela data do servidor (São Paulo); lançar 50 gastos dá
  o mesmo que 1; apagar não tira XP. Sem ranking nem prêmio.
- Lançar gasto dá XP **por gasto, não por categoria**, uma vez por mês. "Conferir os bancos" uma vez
  por semana (só quem tem acesso a Bancos).
- O XP do dia vem só do botão **Resgatar** (`claimDay`, chave antiga `open-app`); abrir o app não dá.
- Missão de módulo restrito só existe para quem tem acesso; "Conhecer" de restrito nunca dá XP.
  A conta modelo não ganha XP. "Apagar todos os dados" zera o XP.
- **"Salvo" primeiro, XP depois, nível por último**: o aviso do XP entra na fila (`queued`) e o cartão
  de nível espera não haver aviso nem folha aberta (`isQuiet`, `hasOpenSheet`).
- O "+N XP" voa do último toque até a árvore quando ela está na tela; senão, um aviso. A barra só
  enche e o cartão de nível só aparece quando o XP chega.
- Nada abre sozinho; nenhuma tela extra ao abrir o app (não pode atrasar a abertura).
- Frases: **só fatos reais**; simulação diz a taxa (6% a.a. acima da inflação), "podem virar" e que
  é simulação. Fonte que não confirma, a frase sai. Todas editáveis na Administração.
- Níveis com nomes sem gênero: Semente, Broto, Muda, Arbusto, Árvore, Árvore florida, Árvore com
  frutos, Pomar, Bosque, Floresta.

## Decisões do dono

- 2026-10-26: módulos sempre ligados; Missões no lugar de "Primeiros passos"; XP só por uso.
- 2026-10-26: faixa no topo, não widget; boas-vindas com as primeiras missões e "Começar".
- 2026-10-28: XP do dia resgatado no botão; o XP voa até a "sementinha".
- 2026-10-30: frases "Você sabia?" na faixa e no card, push semanal, editáveis na Administração.
- 2026-11-09: Invest + não tem missões; as do Diagrama saíram do Capital + (XP ganho fica).
