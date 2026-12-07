import { describe, expect, it } from 'vitest';
import {
  billComposition,
  billLines,
  billLinesTotal,
  billTotalsOf,
  chargeBillMonth,
  futureInstallmentTotal,
  openBillMonthOf,
  plannedCharges,
  type BillEntry,
} from '../bill';
import { cardBills, openCardDebt, UNASSIGNED_CARD_ID } from '../cards';
import { installmentDebt, installmentExpense, upfrontExpense } from '../installments';
import type { CreditCard, Expense, InstallmentPlan } from '../types';

/**
 * The bill is what the bank charges; the budget is what eats a category. These tests pin the
 * difference down: a purchase in 1× is one instalment, an "à vista" plan is a single expense in
 * the category and an instalment on each bill, and a bill after the open one is not a bill to pay.
 * Each bill is named by the month it is due (2026-12-06).
 */

const CARD = 'nubank';

/** Fecha no dia 3, vence no dia 10 do mesmo mês. */
const nubank: CreditCard = {
  id: CARD,
  name: 'Nubank',
  dueDay: 10,
  dueMonth: 'next',
  closingDay: 3,
  notifyEnabled: true,
  notifyBeforeDays: 1,
  isDefault: true,
  order: 0,
};

function expense(overrides: Partial<Expense> & { id: string }): Expense {
  return {
    categoryKind: 'topic',
    topicId: 't1',
    description: 'Compra',
    amount: 100,
    date: '2026-09-10',
    singleInstallmentCard: true,
    cardId: CARD,
    ...overrides,
  };
}

function entry(item: Expense, month = item.date.slice(0, 7)): BillEntry {
  return { month, expense: item };
}

function plan(overrides: Partial<InstallmentPlan> = {}): InstallmentPlan {
  return {
    id: 'p1',
    name: 'Notebook',
    categoryKind: 'topic',
    topicId: 't1',
    firstDebitDate: '2026-09-10',
    count: 10,
    totalAmount: 1000,
    accounting: 'installment',
    cardId: CARD,
    ...overrides,
  };
}

function lines(entries: BillEntry[], plans: InstallmentPlan[], month: string, cards = [nubank]) {
  return billLines({ entries, plans, cards, month });
}

describe('a fatura de um mês de vencimento', () => {
  it('a compra em 1× vai para a fatura que fecha depois dela', () => {
    // Comprou em 10/09, depois do fechamento de 03/09: fatura que fecha 03/10 e vence 10/10.
    const purchase = entry(expense({ id: 'e1', description: 'Mercado', amount: 230 }));
    expect(lines([purchase], [], '2026-09')).toEqual([]);
    const october = lines([purchase], [], '2026-10');
    expect(october.map((line) => line.description)).toEqual(['Mercado']);
    expect(october[0].budgetMonth).toBe('2026-09');
    expect(billLinesTotal(october)).toBe(230);
    expect(billComposition(october)).toEqual({ purchases: 230, installments: 0 });
  });

  it('a compra do dia do fechamento ainda entra nessa fatura; a do dia seguinte, na próxima', () => {
    const onClosing = entry(expense({ id: 'e1', date: '2026-10-03' }));
    const after = entry(expense({ id: 'e2', date: '2026-10-04' }));
    expect(lines([onClosing, after], [], '2026-10').map((line) => line.id)).toEqual(['e1']);
    expect(lines([onClosing, after], [], '2026-11').map((line) => line.id)).toEqual(['e2']);
  });

  it('a compra trocada de fatura à mão fica onde a pessoa pôs', () => {
    const moved = entry(expense({ id: 'e1', billMonth: '2026-11' }));
    expect(lines([moved], [], '2026-10')).toEqual([]);
    expect(lines([moved], [], '2026-11').map((line) => line.id)).toEqual(['e1']);
  });

  it('não conta um gasto que não foi no cartão', () => {
    expect(lines([entry(expense({ id: 'e1', singleInstallmentCard: false }))], [], '2026-10')).toEqual([]);
  });

  it('conta a parcela pela linha, na fatura da cobrança, inclusive quando ela foi ajustada na mão', () => {
    const series = plan();
    const line = { ...installmentExpense(series, 1, '2026-09-10'), amount: 90 };
    const result = lines([entry(line)], [series], '2026-09');
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ description: 'Notebook 1/10', amount: 90, virtual: false });
    expect(billComposition(result)).toEqual({ purchases: 0, installments: 90 });
  });

  it('conta a parcela de um mês que ninguém abriu, mesmo sem linha de gasto', () => {
    const result = lines([], [plan()], '2026-11');
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ description: 'Notebook 3/10', amount: 100, virtual: true });
  });

  it('numa compra à vista, o gasto único fica fora e a parcela fica dentro', () => {
    const series = plan({ accounting: 'upfront', purchaseDate: '2026-09-05' });
    const single = upfrontExpense(series);
    expect(single.installmentNumber).toBe(0);

    const result = lines([entry(single)], [series], '2026-09');
    // O gasto inteiro (R$ 1.000) é orçamento: na fatura entra só a parcela.
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ description: 'Notebook 1/10', amount: 100, virtual: true });
    expect(result[0].purchaseDate).toBe('2026-09-05');
    expect(billLinesTotal(result)).toBe(100);
  });

  it('a parcela sem cartão herda o cartão do parcelamento', () => {
    const series = plan();
    const line = { ...installmentExpense(series, 1, '2026-09-10'), cardId: undefined };
    expect(lines([entry(line)], [series], '2026-09')[0].cardId).toBe(CARD);
  });

  it('sem cartão em lugar nenhum, a linha vai para a fatura "Não informado" do mês da compra', () => {
    const result = lines([entry(expense({ id: 'e1', cardId: undefined }))], [], '2026-09');
    expect(result[0].cardId).toBe(UNASSIGNED_CARD_ID);
  });

  it('a compra parcelada e a compra em 1× do mesmo dia caem na mesma fatura', () => {
    // O defeito antigo: num cartão "mês seguinte", o parcelado ia uma fatura depois.
    const card: CreditCard = { ...nubank, closingDay: undefined };
    const day = '2026-09-10';
    const single = entry(expense({ id: 'e1', date: day }));
    const series = plan({ purchaseDate: day, firstDebitDate: '2026-10-10' });
    const october = lines([single], [series], '2026-10', [card]);
    expect(october.map((line) => line.description).sort()).toEqual(['Compra', 'Notebook 1/10']);
  });

  it('o parcelado antigo (bill_offset 1) fica uma fatura depois, onde estava', () => {
    const old = plan({ billOffset: 1 });
    expect(chargeBillMonth(old, 1)).toBe('2026-10');
    expect(plannedCharges([old])[0].month).toBe('2026-10');
  });
});

describe('as faturas de todos os meses (o lado do servidor)', () => {
  it('junta as linhas já lançadas com as parcelas que ainda não têm linha', () => {
    const series = plan({ count: 3, totalAmount: 300 });
    const totals = billTotalsOf({
      entries: [
        entry(installmentExpense(series, 1, '2026-09-10')),
        entry(expense({ id: 'e1', date: '2026-09-01', amount: 230 })),
      ],
      plans: [series],
      cards: [nubank],
    });
    const of = (month: string) => totals.find((row) => row.month === month)?.total;
    expect(of('2026-09')).toBe(330);
    expect(of('2026-10')).toBe(100);
    expect(of('2026-11')).toBe(100);
  });

  it('a fatura depois da aberta fica fora da dívida das faturas e dentro da dos parcelados', () => {
    const series = plan({ count: 3, totalAmount: 300, firstDebitDate: '2026-10-10' });
    const totals = billTotalsOf({ entries: [], plans: [series], cards: [nubank] });
    // Hoje, 15/09: a fatura aberta é a que fecha 03/10 e vence 10/10.
    const bills = cardBills([nubank], totals, [], '2026-09-15');
    expect(bills.map((bill) => [bill.month, bill.status])).toEqual([
      ['2026-10', 'open'],
      ['2026-11', 'next'],
      ['2026-12', 'next'],
    ]);
    const openOf = openBillMonthOf([nubank], '2026-09-15');
    expect(openCardDebt(bills)).toBe(-100);
    expect(installmentDebt([series], openOf)).toBe(-200);
    expect(futureInstallmentTotal([series], [nubank], '2026-09-15', CARD)).toBe(200);
  });

  it('cada real é contado uma vez só: faturas em aberto + parcelas futuras', () => {
    const series = plan({ count: 3, totalAmount: 300, firstDebitDate: '2026-10-10' });
    const open = 100;
    expect(open + Math.abs(installmentDebt([series], openBillMonthOf([nubank], '2026-09-15')))).toBe(300);
  });
});
