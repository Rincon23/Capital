---
name: capital-lancamentos
description: Módulo Lançamentos do Capital + — os gastos e as rendas de cada mês, o formulário de gasto e de renda, a lista com busca e filtros, as tags, o gasto atrasado lançado num mês passado e o "Desfazer". Use quando o pedido for sobre lançar, editar, apagar, filtrar ou buscar gastos e rendas, sobre o formulário de gasto/renda ou sobre tags.
---

# Lançamentos

Leia antes a skill `capital-base`. Este módulo é a base de quase todos: Categorias, Cartão,
Reembolso, Histórico e Contas do mês dependem dele (`dependsOn: ['expenses']`).

## O que é para a pessoa

`/mes/[mês]/lancamentos` — os gastos e as rendas do mês. Abre em **Gastos** (todos); as categorias
são um botão **Filtrar**, não abas. Busca pela descrição (e pelo nome da tag). Botões flutuantes
**Lançar gasto** e **Renda**. Troca de mês deslizando (`MonthSwipe`) ou com ‹ ›. Vazio, a lista diz
o que fazer ("Lançar o primeiro gasto"). Custos Fixos e Imprevistos aparecem juntos, cada linha
dizendo qual é. A aba do Reembolso (`?aba=a-receber`) é do módulo Reembolso. "Apagar os lançamentos
de {mês}" fica na engrenagem.

## Onde está no código

- Tela: `components/screens/LancamentosScreen.tsx`; rota `app/(app)/mes/[month]/lancamentos/page.tsx`;
  casca do mês `components/month/MonthShell.tsx` (transforma `?lancar=gasto` no formulário aberto) e
  `MonthContext.tsx`.
- Formulários: `components/month/ExpenseFormSheet.tsx` (o formulário de gasto de todo o app — também
  usado por Cartão, Contas do mês e Bancos) e `IncomeFormSheet.tsx`; valor com `components/ui/AmountInput.tsx`
  (digitação estilo banco, dos centavos para cima), categoria com `components/ui/CategoryPicker.tsx`
  (as primeiras são as `quickCategories` da pessoa, o resto em "Outras").
- Retorno ao salvar: `lib/budget/feedback.ts` (`expenseFeedback`: "R$ 45 em Prazeres · ainda dá
  R$ 320 este mês", com Desfazer).
- Gasto atrasado: `lateExpenseDestination` em `lib/budget/rollover.ts`; servidor `saveNewExpense` /
  `undoLateExpense` em `lib/server/budgetRepository.ts`; rota `api/v1/months/[month]/late-destination`
  e `expenses/[id]/undo` (Desfazer só por 10 min).
- Tags: regras em `lib/budget/tags.ts`; UI em `components/tags/*` (`TagPicker`, `TagPills`,
  `TagsSettings`); rotas `api/v1/tags/*` e `months/[month]/(expenses|incomes)/[id]/tags`;
  servidor `saveTag`/`deleteTag`/`restoreTag`/`setEntryTags` em `budgetRepository.ts`.
- API do mês: `app/api/v1/months/[month]/(expenses|incomes)/**`, `ensure`, `peek`.
- Hooks: `lib/hooks/useMonthData.ts`, `useAllMonths.ts`.
- Testes: `components/month/__tests__/ExpenseFormSheet.test.tsx`, `components/tags/__tests__`,
  `lib/budget/__tests__/tags.test.ts`, `lib/server/__tests__/budgetRepository.test.ts`, `tags.test.ts`.
  Teste do servidor: `expensesChecks` em `lib/server/selfTest/checks/month.ts`.
- README: "Dinheiro do mês › Lançamentos", "Tags", "Lançar um gasto" (dentro de "O módulo Cartão").

## Regras que não podem quebrar

- Gasto sem descrição leva o nome da categoria. Investimentos vira "Registrar investimento".
- "Fora do orçamento" (`categoryKind: 'uncounted'`) e "Reembolso" aparecem com "Não recomendado" e
  uma linha curta; o resto num ⓘ. "Fora do orçamento" só ganha filtro depois que o mês tem um.
- Renda "Para quais categorias": "Todas, pelas %" (Recomendado, padrão) ou "Uma categoria só" (Não
  recomendado) — `Income.topicId`.
- **Renda que repete todo mês** (`Income.repeatId`, `lib/budget/incomes.ts`; `followRepeatIn` em
  `budgetRepository.ts`): o mês novo nasce com ela (`buildMonth`) e ela já aparece nos meses que não
  existem. Mudar vale daquele mês em diante; desligar ou excluir para dali em diante; cópia mudada à
  mão num mês seguinte não é tocada. `repeatId` ausente ao salvar = mantém; `null` = não repete.
- **Mês fechado**: o formulário recusa ("O mês … está fechado"), exceto as tags e o "Já me pagou".
  Mas um gasto **novo** com data num mês anterior **já usado** vai para aquele mês mesmo fechado
  (a cascata recalcula a sobra); mês nunca usado, data futura e edições seguem o comportamento antigo.
- **Tag ≠ categoria**: tag é só rótulo, não muda número nenhum (nenhum cálculo de `lib/budget` lê
  tag; há teste comparando o mesmo mês com e sem tags). Duas listas (gasto e renda), até 10 por
  lançamento, 100 por lista, 1–30 letras, sem repetir, nunca com o nome de uma das 4 categorias.
  Tags vivem em `budget_settings.tags` e só mudam pelas rotas `/api/v1/tags`. Filtro: "ou" dentro de
  tags, "ou" dentro de categorias, "e" entre os dois.
- Lançar um gasto em ≤ 3 toques além do valor. O botão "Cartão" ao lado do valor tem rótulo
  acessível "A compra foi no cartão?" (nunca "Cartão 1x?").

## Decisões do dono

- Lançamentos abre em todos os gastos; categorias são filtro (out/2026).
- Gasto atrasado vai para o mês dele, mesmo fechado; a tela daquele mês continua recusando (2026-11-03).
- "Apagar os lançamentos de {mês}" na engrenagem, não embaixo da lista (2026-11-10).
- 2027-01-01: mês fechado no meio do lançamento nunca faz perder o que foi digitado: o formulário
  oferece **"Abrir, salvar e fechar de novo"** (`useReopenMonths`; fecha com a mesma resposta da sobra). Antes do toque, o aviso diz qual é o mês,
  que ele abre e fecha, e se a sobra que foi levada muda o mês em uso.
- XP de lançar gasto é **uma vez por mês**, seja qual for a categoria (ver `capital-missoes`).
