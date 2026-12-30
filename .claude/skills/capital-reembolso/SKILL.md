---
name: capital-reembolso
description: Módulo Reembolso do Capital + (antigo "A receber") — dinheiro que saiu por outra pessoa e que ela vai devolver, a categoria especial Reembolso, a aba "Ainda devem / Já me pagaram" em Lançamentos, o "Já me pagou" e o widget da Início. Use para pedidos sobre empréstimos, gastos de outra pessoa, quem ainda deve ou devoluções.
---

# Reembolso

Leia antes a skill `capital-base`. Depende só de Lançamentos (emprestar R$ 50 em dinheiro é a
mesma coisa que pagar no cartão por alguém). **Não tem tela própria**: vive numa aba de Lançamentos,
na categoria especial e num widget da Início.

## O que é para a pessoa

Um gasto lançado na categoria **Reembolso**: o dinheiro saiu, mas alguém vai devolver. Não entra em
nenhuma categoria, nem no rateio dos custos fixos, nem no gasto do mês. Se foi no cartão, entra na
fatura (`cardTotal` e `reimbursableTotal`); se não, é só um valor que alguém deve. Aba em
Lançamentos (`?aba=a-receber`) dividida em **"Ainda devem"** e **"Já me pagaram"**, com o total de
cada lado; o círculo de cada linha marca quem pagou. O widget da Início mostra o que ainda é seu a
receber.

## Onde está no código

- Aba: dentro de `components/screens/LancamentosScreen.tsx` (procure `a-receber`); widget nos
  cards da Início (`ReimbursableHomeTile` em `components/modules/home/MonthCards.tsx`).
- Categoria especial: `lib/budget/categories.ts` (`REIMBURSABLE_EXPLANATION`, `FORMER_SPECIAL_LABELS`,
  `resolveSpecialCategoryLabels`); o kind no código ainda é `reimbursable` (e `reimbursed` no
  histórico antigo).
- Servidor: `budgetRepository.ts` (`pendingReimbursables`, `receivedReimbursables`, `setReimbursed`),
  coluna `expenses.reimbursed_at`.
- API: `app/api/v1/reimbursables/route.ts`, `months/[month]/expenses/[id]/reimbursed/route.ts`.
- Hook: `lib/hooks/usePendingReimbursables.ts`.
- Testes: `lib/budget/__tests__/(reserve|fixtures)` (regras do Reembolso), `components/month/__tests__/ExpenseFormSheet.test.tsx`.
  Teste do servidor: `reimbursableChecks` em `selfTest/checks/month.ts`.
- README: "Dinheiro do mês › Reembolso".

## Regras que não podem quebrar

- Nome na interface: **"Reembolso"**, fixo (a pessoa só muda a cor). Nunca "Ressarcido"; "A
  receber" é o nome antigo, trocado na leitura sem regravar. Rotas e âncoras continuam `a-receber`.
- No formulário aparece com "Não recomendado" e uma linha curta; o resto num ⓘ.
- "Já me pagou" **não muda número nenhum** (o dinheiro saiu de qualquer jeito); só tira a linha do
  que ainda é seu a receber. Funciona até em mês fechado.
- Reembolso não pago **continua aparecendo nos meses seguintes**, só como informação ("de set/26"),
  e nunca vai para uma fatura de outro mês.
- A pergunta "a compra foi no cartão?" fica livre, como em qualquer gasto.
- A ligação com o banco (Pix que é a devolução de um Reembolso, sobra/falta, quem pagou) é do
  módulo Bancos: veja `capital-bancos`.

## Decisões do dono

- 2026-09-15: a categoria voltou (ele depende dela), com nome claro e explicação de uma linha.
- 2026-10-19: precisa só de Lançamentos, não do Cartão.
- 2026-11-10: nome **"Reembolso"** (módulo e categoria); categorias especiais sem renomear.
- 2026-12-30: **"Recebi parte"** em "Ainda devem": a parte vira um Reembolso já recebido e o resto continua devido.
  O Pix do mesmo valor, depois, confere sozinho quando não há dúvida (sem perguntar) e ganha do que ainda falta.
