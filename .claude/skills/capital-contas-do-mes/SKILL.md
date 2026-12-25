---
name: capital-contas-do-mes
description: Módulo Contas do mês do Capital + (antigo "Gastos recorrentes") — as contas de todo mês (aluguel, luz, internet), o dia do vencimento, a lista "Falta lançar / Já lançadas", o "Lançar" e o "Já lancei este mês", a conta paga no cartão ou parcelada e o aviso no celular com "Lançar ✅". Use para pedidos sobre contas fixas mensais, recorrentes ou vencimentos de contas.
---

# Contas do mês

Leia antes a skill `capital-base`. Depende de Lançamentos. Grupo "Carteira".

## O que é para a pessoa

`/carteira/recorrentes`: no topo **"Falta lançar R$ 640"** com a barra de quantas já foram (ou
**"Tudo lançado ✓"**); embaixo o que falta, a próxima a vencer primeiro ("vence dia 10", "vence
hoje", "venceu dia 5" em vermelho), e as **Já lançadas**, com o dia. Mês troca deslizando. Tocar
numa conta que falta: **Lançar**, **Já lancei este mês** e **Editar conta**.

## Onde está no código

- Tela: `components/screens/RecorrentesScreen.tsx`; rota `app/(app)/carteira/recorrentes/page.tsx`.
- Widget: `RecurringHomeTile` em `components/modules/home/WalletCards.tsx`.
- Regras puras: `lib/budget/recurring.ts` (`recurringChecklist`, `recurringDueDate`,
  `recurringNoticeDays`, `RECURRING_LATE_NOTICE_DAYS`).
- Servidor: `walletRepository.ts` (`saveRecurring`, `deleteRecurring`, `launchRecurring`,
  `saveRecurringSettings`, `listRecurringExpenseLaunches`), `recurringBills.ts` (aviso no celular),
  `recurringActionToken.ts` (o "Lançar ✅" da notificação), `recurringLaunchLink.ts` (ligação única
  dos lançamentos antigos).
- API: `app/api/v1/wallet/recurring/**`.
- Tabelas: `recurring_expenses` (`due_day`, `installment_count`, `installment_accounting`,
  `tag_ids`), `recurring_settings`, `recurring_deliveries`; ligação em `expenses.recurring_id` e
  `installments.recurring_id`.
- Testes: `lib/budget/__tests__/recurring.test.ts`, `lib/server/__tests__/contasDoMes.test.ts`.
  Teste do servidor: `recurringChecks` em `selfTest/checks/wallet.ts`.
- README: "Carteira › Contas do mês".

## Regras que não podem quebrar

- **Lançar é lançar uma compra nova**: abre o **mesmo formulário de gasto** de sempre, preenchido,
  com a data de hoje, no mês da tela (com "À vista / Parcelado" se a conta é no cartão).
- **O que marca a conta como lançada é só o gasto apontar para ela** (`recurring_id`): nada fica
  guardado à parte; apagar o gasto devolve a conta para a lista.
- "Já lancei este mês" escolhe, entre os gastos do mês, qual foi essa conta (os da mesma categoria
  primeiro) e liga os dois.
- Dia do vencimento é **opcional** ("Não informar" é a primeira opção); 29–31 caem no último dia dos
  meses curtos.
- Conta cadastrada **depois** do vencimento do mês não está atrasada (`createdOn`): "todo dia 5", sem
  aviso no celular até o próximo vencimento. O formulário diz quando o app avisa, ou por que não
  (`components/settings/BillNoticeHint.tsx`); nunca prometa aviso sem aparelho ativado.
- Conta parcelada: guarda em quantas vezes e como entra no orçamento, **sem data** (a primeira
  cobrança vem do cartão no dia do lançamento). Tirar o cartão da conta apaga o parcelamento dela.
- Aviso: no dia do vencimento, no horário da engrenagem (padrão 09:00), e com "Lembrar de novo até
  lançar", uma vez por dia por até 3 dias. "Lançar ✅" lança sem abrir o app (token assinado; duas
  vezes é uma só), menos a parcelada. Só avisa de conta com vencimento; categoria "Contas do mês"
  desligável na Central de notificações.
- Lançamentos herdam as tags do modelo; mudar a tag do modelo não reescreve o que já foi lançado.

## Decisões do dono

- 2026-10-19: o antigo "Gastos recorrentes" virou "Contas do mês", com vencimento, checklist e
  "Lançar ✅".
