---
name: capital-administracao
description: A Administração do Capital + (tela só do dono do servidor) — servidor agora e alertas, módulos restritos e o "Acesso aos restritos" de cada conta (beta testers), a lista de contas, os testes automáticos do servidor ("Rodar agora", de hora em hora) e a edição das frases "Você sabia?", mais a proteção contra sobrecarga. Use para pedidos sobre a tela de Administração, módulos restritos, acesso de beta testers, os testes automáticos do servidor ou os avisos ao dono.
---

# Administração

Leia antes a skill `capital-base`. Não é um módulo: é a tela do dono do servidor (`OWNER_EMAIL`),
no menu ☰ da Início só para ele, com o selo dos avisos do servidor não lidos.

## O que é para o dono

`/admin` ("Só você vê esta tela"): **Testes automáticos** no topo (resultado de cada área, rodadas
recentes, "Rodar agora"); **Servidor agora** (carga, temperatura, bloqueios); **Alertas recentes**;
**Módulos restritos** (um switch "Restrito" por módulo); **Contas** (busca por e-mail, "Acesso aos
restritos" de cada uma); e o card das **frases "Você sabia?"** (editar, nova, apagar — a última não
pode ser apagada).

## Onde está no código

- Tela: `components/screens/AdminScreen.tsx`, `components/admin/(AdminCard|FactsCard).tsx`;
  rota `app/(app)/admin/page.tsx`.
- Servidor: `lib/server/adminRepository.ts` (`setModuleVip`, acesso das contas), `access.ts`
  (`requireNotVipLocked`: 404 "Não encontrado." sem o nome do módulo), `owner.ts`, `alerts.ts` e
  `notify.ts` (`notifyOwner`), `loadGuard.ts` (requisições por segundo, IP que exagera, temperatura
  da placa, "volte em instantes"), `rateLimit.ts`, `jobRuns.ts`.
- Restritos (puro): `lib/modules/flags.ts` (`isModuleHidden`, `mayUseModule`, `effectiveModules`),
  `components/modules/ModuleGate.tsx` (o "Página não encontrada"); `syncModules` regrava o que cada
  conta tem a cada subida e a cada mudança de acesso.
- Testes do servidor: `lib/server/selfTest/` — `runner.ts`, `check.ts` (`inScratch`: conta
  descartável numa transação sempre desfeita), `catalog.ts` (`SELF_CHECKS`, um `Record` por área: um
  módulo novo não compila sem teste), `checks/(month|wallet|assistant|investing|server).ts`. Rodadas
  em `self_test_runs` (100).
- Frases: `lib/server/factsRepository.ts`, rotas `app/api/v1/admin/facts/**`.
- API: `app/api/v1/admin/**` (`tests`, `modules/[key]/vip`, `users/[id]/vip`).
- Tabelas: `vip_users`, `module_access`, `self_test_runs`, `investing_facts`, `job_runs`.
- Testes: `lib/server/__tests__/(selfTest|moduleAccess|loadGuard|rateLimit|factsRepository)`,
  `lib/modules/__tests__/flags.test.ts`, `components/modules/__tests__/ModuleGate.test.tsx`,
  `components/admin/__tests__`.
- README: "Módulos restritos", "Testes automáticos no servidor", "Proteção contra sobrecarga".

## Regras que não podem quebrar

- **Restrito = grupo de beta testers**, não plano pago (nada no app é vendido; o projeto vive de
  financiamento coletivo). Nunca escreva "assinatura", "premium" ou "VIP" na tela: é "Restrito" e
  "Acesso aos restritos" (no código e no banco continua `vip`).
- **Quem não tem acesso nunca fica sabendo que o restrito existe**: fora do menu ☰ (grupo
  vazio some), da bandeja de widgets, da página de privacidade, das missões; endereço → "Página não
  encontrada"; API → 404 sem o nome. O mesmo para o que depende de um restrito.
- Virou restrito: some para quem não tem acesso, **nenhum dado é apagado** (a tela pede confirmação
  dizendo quantas contas usam). Deixou de ser: volta na hora para todos. O dono e a conta modelo
  sempre têm acesso.
- `OWNER_EMAIL` decide quem vê detalhes do servidor; **nunca libera uma funcionalidade**.
- Teste automático: cada módulo tem cenário real; num banco certo nada falha e nada sobra
  (`selfTest.test.ts` no PGlite). Serviço de fora que não responde é **aviso**, não falha. Teste que
  **passa a falhar** avisa o dono uma vez (sino e celular).

## Decisões do dono

- 2026-10-22: "VIP" virou "Restrito" e ninguém sem acesso pode saber que existe.
- 2026-10-27: testes automáticos de todos os módulos com aviso no painel.
- 2026-10-30: frases editáveis aqui.
