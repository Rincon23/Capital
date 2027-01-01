import { describe, expect, it } from 'vitest';
import { bankBillTotals, bankDebtNow, cardDebts, withBankTotals, type BankCardFigures } from '../bankCards';
import { cardBills, type CardBillTotal } from '../cards';
import type { CreditCard, InstallmentPlan } from '../types';

const amazon: CreditCard = {
  id: 'amazon',
  name: 'Amazon',
  dueDay: 8,
  closingDay: 23,
  dueMonth: 'next',
  notifyEnabled: false,
  notifyBeforeDays: 0,
  isDefault: true,
  order: 0,
};
const nubank: CreditCard = { ...amazon, id: 'nubank', name: 'Nubank', isDefault: false, order: 1 };
const today = '2027-01-01';

const figures = (extra: Partial<BankCardFigures> = {}): BankCardFigures => ({
  cardId: 'amazon',
  balance: 858.47,
  limit: 2530,
  updatedAt: '2026-12-31T20:00:00.000Z',
  bills: [
    { accountId: 'a', dueDate: '2026-12-08', total: 1547.21 },
    { accountId: 'a', dueDate: '2027-01-08', total: 1712.46 },
  ],
  payments: [],
  ...extra,
});
const totals: CardBillTotal[] = [
  { cardId: 'amazon', month: '2027-01', total: 1352.9 },
  { cardId: 'amazon', month: '2027-02', total: 708.18 },
];
const plan: InstallmentPlan = {
  id: 'prime',
  name: 'Prime',
  categoryKind: 'unforeseen',
  firstDebitDate: '2026-12-09',
  purchaseDate: '2026-12-09',
  count: 4,
  totalAmount: 40,
  accounting: 'upfront',
  cardId: 'amazon',
};
describe('a fatura fechada vale o total do banco', () => {
  it('troca a soma do que foi lançado e guarda as duas', () => {
    const bills = cardBills([amazon], withBankTotals(totals, [amazon], [figures()], today), [], today);
    expect(bills.map((bill) => [bill.month, bill.total, bill.launchedTotal])).toEqual([
      ['2027-01', 1712.46, 1352.9],
      ['2027-02', 708.18, undefined],
    ]);
  });

  it('sem nada lançado, só entra a que ainda vai vencer: as antigas não viram atraso', () => {
    expect(withBankTotals([], [amazon], [figures()], today)).toEqual([
      { cardId: 'amazon', month: '2027-01', total: 0, bankTotal: 1712.46 },
    ]);
  });

  it('dois cartões do banco no mesmo cartão: espera os dois fecharem', () => {
    const second = { accountId: 'b', dueDate: '2026-12-08', total: 100 };
    const waiting = figures({ bills: [...figures().bills, second] });
    expect([...bankBillTotals(amazon, waiting)]).toEqual([['2026-12', 1647.21]]);
  });

  it('sem total, ou longe do vencimento daqui, fica a soma', () => {
    const unknown = figures({ bills: [{ accountId: 'a', dueDate: '2027-01-08', total: null }] });
    expect(bankBillTotals(amazon, unknown).size).toBe(0);
    const far = figures({ bills: [{ accountId: 'a', dueDate: '2027-01-20', total: 10 }] });
    expect(bankBillTotals(amazon, far).size).toBe(0);
  });
});

describe('a dívida do cartão pelo banco', () => {
  const billsPaidAt = (paidAt: string | null) =>
    cardBills(
      [amazon],
      withBankTotals(totals, [amazon], [figures()], today),
      paidAt ? [{ cardId: 'amazon', month: '2027-01', amount: 0, paidAt }] : [],
      today,
    );
  const debt = (extra: Partial<BankCardFigures>, paidAt: string | null = null) =>
    bankDebtNow(figures(extra), billsPaidAt(paidAt), today)?.debt;

  it('é o saldo do banco, sem somar nada, e o pagamento que ele já recebeu não sai de novo', () => {
    expect(debt({})).toBe(858.47);
    expect(debt({ payments: [{ date: '2026-12-28', amount: 1712.46 }] }, '2026-12-29T04:04:12.000Z')).toBe(858.47);
  });

  it('marcada como paga, sai da dívida mesmo que o banco ainda não tenha recebido', () => {
    expect(debt({ balance: 2570.93 }, '2027-01-01T10:00:00.000Z')).toBe(858.47);
    expect(debt({ balance: 2570.93 }, '2026-12-21T16:57:00.000Z')).toBe(858.47);
  });

  it('uma semana depois do vencimento, o saldo já sabe', () => {
    const old = bankDebtNow(figures(), billsPaidAt('2026-12-29T04:04:12.000Z'), '2027-01-20');
    expect(old?.debt).toBe(858.47);
  });

  it('a aberta marcada como paga: qualquer pagamento que não seja de uma fechada é o dela', () => {
    const bills = cardBills(
      [amazon],
      withBankTotals(totals, [amazon], [figures()], today),
      [{ cardId: 'amazon', month: '2027-02', amount: 0, paidAt: '2026-12-30T12:00:00.000Z' }],
      today,
    );
    const of = (amount: number) =>
      bankDebtNow(figures({ payments: [{ date: '2026-12-29', amount }] }), bills, today)?.debt;
    expect(of(600)).toBe(858.47);
    expect(of(1712.46)).toBe(150.29);
  });

  it('saldo antigo continua valendo; sem saldo nenhum, não há número do banco', () => {
    expect(debt({ updatedAt: '2026-12-01T12:00:00.000Z' })).toBe(858.47);
    expect(debt({ updatedAt: null })).toBe(858.47);
    expect(debt({ balance: null })).toBeUndefined();
  });
});

describe('cardDebts: cada real uma vez', () => {
  const both = [...totals, { cardId: 'nubank', month: '2027-01', total: 100 }];
  const bills = cardBills([amazon, nubank], both, [], today);

  it('o cartão do banco deve o que o banco diz; o outro, as faturas em aberto', () => {
    const byBank = [{ cardId: 'amazon', debt: 858.47, limit: null, updatedAt: '' }];
    const debts = cardDebts({ bills, plans: [plan], cards: [amazon, nubank], byBank, today });
    // As parcelas do Amazon já estão no saldo do banco.
    expect(debts).toEqual({ card: -958.47, installments: 0 });
  });
});
