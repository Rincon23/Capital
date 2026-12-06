---
name: capital-bancos
description: Módulo Bancos do Capital + (Open Finance pelo Meu Pluggy, módulo restrito) — conectar bancos com a chave da própria pessoa, a leitura de hora em hora, "Conferir o mês" (gastos e recebimentos do banco ao lado do que foi lançado), par forte, "Lançar", "Procurar nos gastos", cartões ligados, devolução de Reembolso por Pix, avisos no celular e a Reserva pelo saldo dos bancos. Use para qualquer pedido sobre bancos, Open Finance, Pluggy ou a conferência com o banco.
---

# Bancos (Open Finance)

Leia antes a skill `capital-base`. Não depende de nenhum módulo; "Conferir o mês" precisa de
Lançamentos. É o único módulo **restrito por padrão** (`vipByDefault`): só beta testers.

## O que é para a pessoa

`/bancos`: abertura ("Confira seus lançamentos com o banco": só lê, grátis, uns 10 minutos), depois
4 passos (conectar no meu.pluggy.ai, criar a chave no dashboard da Pluggy, colar Client ID/Secret,
"Trazer um banco"), cada um com "Ver como fazer" (vídeos em `public/videos/open-finance/`). Depois:
os bancos com "atualizado há 5 h", "Buscar novidades" e, no topo, **"Conferir gastos"** e
**"Conferir recebimentos"**. `/bancos/conferir` (`?tipo=gastos|recebimentos`, `?mes=`) mostra o mês
atual ou o anterior, em blocos por origem, com as listas **Falta no Capital**, **✓ Confere**,
**Deixados de fora** e **Ignorados**.

## Onde está no código

- Telas: `components/screens/BanksScreen.tsx`, `BankReviewScreen.tsx`; rotas `app/(app)/bancos/**`.
- Widget: `components/modules/home/BanksHomeCard.tsx`.
- Puro: `lib/banks/*` (`review.ts` — par forte, parcela do mês, `findSplit`, reembolso;
  `alerts.ts`, `health.ts` — "Parado" em 48 h, autorização 15 dias antes; `names.ts`, `format.ts`);
  categoria pelo texto em `lib/categoryText` (sem IA).
- Servidor: `lib/server/banks/*` — `pluggy.ts` (fetch na api.pluggy.ai, sem SDK), `service.ts`
  (chave, criar item, pendentes, desconectar), `repository.ts` (chave cifrada com `secretBox`,
  conexões, contas, investimentos, transações, `writeReserve`), `job.ts` (leitura de hora em hora),
  `review.ts` (`buildReview`, `applyReviewAction` — lança com as **mesmas funções dos formulários**,
  `source: 'import'`), `alerts.ts` (`syncAndNotify`), `access.ts` (o "Restrito").
- API: `app/api/v1/banks/**` (todas conferem o Restrito e têm limite de tentativas).
- Tabelas: `bank_keys`, `bank_connections`, `bank_accounts` (`capital_card_id`, `card_linked`,
  `feeds_reserve`), `bank_transactions` (`outcome`, `entry_id`), `bank_links`, `bank_category_memory`,
  `bank_settings`, `bank_investments`.
- Testes: `lib/banks/__tests__`, `lib/server/__tests__/(pluggy|banksSync|banksReview)`.
  Teste do servidor: `banksChecks` em `selfTest/checks/investing.ts`.
- Docs: README "Bancos" e "Open Finance pelo Meu Pluggy" (inclui o que a API da Pluggy faz de
  verdade), `docs/prompt-open-finance-pluggy.md` (F0–F6), `docs/plano-open-finance-conferencia.md` (C1–C7).

## Regras que não podem quebrar

- **Serve só para conferir** o que foi lançado. **Nenhum saldo, fatura, valor em aberto ou limite
  do banco** aparece — exceto os saldos das contas marcadas para a Reserva e o "No banco R$ X" ao
  lado da fatura de hoje no Cartão. Há teste garantindo que a resposta não leva esses valores.
- **Nada entra em Lançamentos nem paga fatura sem um toque** da pessoa (um por item, sem "Lançar
  todos"). Nenhuma fatura sai sozinha.
- **Restrito invisível**: quem não tem acesso nunca sabe que o módulo existe (fora da bandeja, da
  bandeja de widgets, da privacidade; rotas respondem 404 "Não encontrado." sem o nome).
- Cada pessoa usa **a própria chave** do Meu Pluggy (o servidor não tem chave). É a única exceção à
  regra "grátis e sem token" — não vale como precedente. Ninguém tem banco com papel fixo.
- Avisos no celular só quando a leitura traz algo **novo que falta no Capital**; nunca prometa
  "tempo real" no texto. Opção "Aviso silencioso".
- Par forte (mesmo valor ao centavo, até 1 dia, mesmo cartão quando os dois dizem, um candidato de
  cada lado) e plano são **calculados a cada leitura, nunca gravados**.
- Parcela do mês = mês da compra + (n − 1), venha como vier do banco.
- Um CPF nunca aparece; "Pix de Daniel Ferrari" (primeiro e último nome).
- Conferir investimentos **saiu** (foi para o Invest +).

## Decisões do dono e pendências

- 2026-10-20: Meu Pluggy, restrito, setup dentro do app; 2026-10-21: só conferir, por mês (C1–C7).
- 2026-11-10: nome do módulo **"Bancos"** ("Open Finance" é a tecnologia), "Autorizar de novo",
  "É este" / "É o mesmo".
- **Pendente**: a Pluggy no plano grátis recusa `POST /items` (`CREATE_ITEMS_API_FREE_DISABLED`), então
  "Trazer um banco" não funciona; precisa do **Connect Widget** da Pluggy (não feito). No Capital ainda
  aparece um erro genérico.
- **Pendente**: os termos do Meu Pluggy sobre amigos usando a própria chave dentro do app (e-mail
  para a Pluggy sem resposta registrada) — confira antes de abrir o módulo para quem não é beta tester.
- Dica de dev: o agendador de hora em hora continua com o código de quando o servidor subiu.
