import { describe, expect, it } from 'vitest';
import {
  bankInstallmentLabel,
  commonDay,
  compareBill,
  matchBill,
  type BillBankTransaction,
  type BillCapitalLine,
} from '../cardBill';

/** A fatura do Cartão ao lado da do banco (2026-12-06): nada muda sozinho, só se mostra. */

function tx(overrides: Partial<BillBankTransaction> & { id: string }): BillBankTransaction {
  return {
    date: '2026-11-10',
    amount: 100,
    description: 'COMPRA',
    billId: 'b-nov',
    installmentNumber: null,
    totalInstallments: null,
    purchaseDate: null,
    entryIds: [],
    ...overrides,
  };
}

function line(overrides: Partial<BillCapitalLine> & { id: string }): BillCapitalLine {
  return { date: '2026-11-10', amount: 100, description: 'Compra', ...overrides };
}

describe('juntar as compras do banco com as da fatura', () => {
  it('primeiro o que a pessoa ligou na conferência, mesmo com valor diferente', () => {
    const { pairs, missing, extra } = matchBill(
      [tx({ id: 't1', amount: 99, entryIds: ['e9'] })],
      [line({ id: 'e1' }), line({ id: 'e9', amount: 120 })],
    );
    expect(pairs).toEqual([['t1', 'e9']]);
    expect(missing).toEqual([]);
    expect(extra.map((item) => item.id)).toEqual(['e1']);
  });

  it('a parcela ligada ao parcelado acha a linha do mesmo número', () => {
    const { pairs } = matchBill(
      [tx({ id: 't1', installmentNumber: 3, totalInstallments: 10, entryIds: ['p1'] })],
      [
        line({ id: 'p1:2', installmentId: 'p1', installmentNumber: 2, installmentCount: 10 }),
        line({ id: 'p1:3', installmentId: 'p1', installmentNumber: 3, installmentCount: 10 }),
      ],
    );
    expect(pairs).toEqual([['t1', 'p1:3']]);
  });

  it('sem ligação: a mesma parcela da mesma compra, com até 5 centavos de diferença', () => {
    const { pairs } = matchBill(
      [tx({ id: 't1', amount: 83.34, installmentNumber: 2, totalInstallments: 12 })],
      [line({ id: 'x', amount: 83.33, installmentId: 'p1', installmentNumber: 2, installmentCount: 12 })],
    );
    expect(pairs).toEqual([['t1', 'x']]);
  });

  it('depois o mesmo valor até 3 dias de diferença, o dia mais perto primeiro', () => {
    const { pairs, missing } = matchBill(
      [tx({ id: 't1', date: '2026-11-12' }), tx({ id: 't2', date: '2026-11-20' })],
      [line({ id: 'e1', date: '2026-11-10' }), line({ id: 'e2', date: '2026-11-12' })],
    );
    expect(pairs).toEqual([['t1', 'e2']]);
    // A 2ª compra do banco fica a 10 dias da linha que sobrou: falta aqui.
    expect(missing.map((item) => item.id)).toEqual(['t2']);
  });

  it('pagamentos e estornos (negativos) não são compras da fatura', () => {
    const { missing } = matchBill([tx({ id: 't1', amount: -500 })], []);
    expect(missing).toEqual([]);
  });

  it('mostra a parcela do banco como "3/10"', () => {
    expect(bankInstallmentLabel({ installmentNumber: 3, totalInstallments: 10 })).toBe('3/10');
    expect(bankInstallmentLabel({ installmentNumber: null, totalInstallments: null })).toBeNull();
  });
});

describe('a fatura fechada do banco', () => {
  const dueDateOfBill = new Map([
    ['b-nov', '2026-11-30'],
    ['b-dez', '2026-12-30'],
  ]);

  it('confere quando tudo bate', () => {
    const check = compareBill({
      kind: 'closed',
      inBill: [tx({ id: 't1' }), tx({ id: 't2', amount: 50, date: '2026-11-15' })],
      around: [],
      lines: [line({ id: 'e1' }), line({ id: 'e2', amount: 50, date: '2026-11-15' })],
      bankTotal: 150,
      bankDueDate: '2026-11-30',
      dueDateOfBill,
      updatedAt: null,
    });
    expect(check).toMatchObject({ kind: 'closed', bankTotal: 150, count: 2, matched: 2, missing: [], elsewhere: [] });
  });

  it('lista o que falta aqui e o que o banco pôs em outra fatura', () => {
    const check = compareBill({
      kind: 'closed',
      inBill: [
        tx({ id: 't1' }),
        tx({ id: 't2', amount: 40, description: 'UBER', date: '2026-11-18' }),
        tx({ id: 't3', amount: 30, installmentNumber: 3, totalInstallments: 10 }),
      ],
      around: [tx({ id: 't9', amount: 75, billId: 'b-dez', date: '2026-11-25' })],
      lines: [line({ id: 'e1' }), line({ id: 'e7', amount: 75, description: 'Farmácia', date: '2026-11-24' })],
      bankTotal: 170,
      bankDueDate: '2026-11-30',
      dueDateOfBill,
      updatedAt: '2026-12-01T10:00:00Z',
    });
    expect(check.missing).toEqual([
      { id: 't2', date: '2026-11-18', description: 'UBER', amount: 40, installment: null },
      { id: 't3', date: '2026-11-10', description: 'COMPRA', amount: 30, installment: '3/10' },
    ]);
    expect(check.elsewhere).toEqual([
      { lineId: 'e7', description: 'Farmácia', amount: 75, bankDueDate: '2026-12-30' },
    ]);
    expect(check.matched).toBe(1);
  });

  it('uma parcela nunca é oferecida para mudar de fatura', () => {
    const check = compareBill({
      kind: 'closed',
      inBill: [],
      around: [tx({ id: 't9', billId: 'b-dez', installmentNumber: 2, totalInstallments: 5 })],
      lines: [line({ id: 'p1:2', installmentId: 'p1', installmentNumber: 2, installmentCount: 5 })],
      bankTotal: 0,
      bankDueDate: '2026-11-30',
      dueDateOfBill,
      updatedAt: null,
    });
    expect(check.elsewhere).toEqual([]);
  });
});

describe('a fatura aberta', () => {
  it('só conta: o banco não manda o total antes de fechar', () => {
    const check = compareBill({
      kind: 'open',
      inBill: [tx({ id: 't1', billId: null }), tx({ id: 't2', billId: null, amount: 20 })],
      around: [],
      lines: [line({ id: 'e1' })],
      bankTotal: null,
      bankDueDate: null,
      dueDateOfBill: new Map(),
      updatedAt: null,
    });
    expect(check).toMatchObject({ kind: 'open', bankTotal: null, count: 2, matched: 1 });
  });
});

describe('os dias do cartão pelo banco', () => {
  it('o dia que mais aparece; empate: o primeiro', () => {
    expect(commonDay(['2026-10-30', '2026-11-30', '2026-12-01', null])).toBe(30);
    expect(commonDay(['2026-10-05', '2026-11-06'])).toBe(5);
    expect(commonDay([])).toBeNull();
  });
});
