import { describe, expect, it } from 'vitest';
import {
  billClosingDate,
  billDueDate,
  billNoticeDays,
  billPurchaseWindow,
  billStateLabel,
  billStatusOf,
  cardBillMonth,
  cardBillOf,
  cardBills,
  cardLimitUse,
  DEFAULT_CARD_SETTINGS,
  dueLabel,
  lateBills,
  nextBankingDay,
  nextBillToPay,
  nextChargeDate,
  formatWeekdayDayMonth,
  nominalDueDate,
  openBillMonth,
  openBills,
  openCardDebt,
  UNASSIGNED_CARD_ID,
} from '../cards';
import type { CardBillPayment, CreditCard } from '../types';

function card(overrides: Partial<CreditCard> = {}): CreditCard {
  return {
    id: 'nubank',
    name: 'Nubank',
    dueDay: 10,
    dueMonth: 'next',
    notifyEnabled: true,
    notifyBeforeDays: 1,
    isDefault: true,
    order: 0,
    ...overrides,
  };
}

describe('vencimento da fatura', () => {
  it('a fatura leva o nome do mês em que vence', () => {
    expect(nominalDueDate(card(), '2026-10')).toBe('2026-10-10');
    // 10/10/2026 cai num sábado, então a fatura é paga na segunda.
    expect(billDueDate(card(), '2026-10')).toBe('2026-10-12');
    expect(billDueDate(card(), '2026-11')).toBe('2026-11-10');
    expect(formatWeekdayDayMonth('2026-10-12')).toBe('seg, 12/10');
  });

  it('usa o último dia quando o mês não tem o dia escolhido', () => {
    expect(nominalDueDate(card({ dueDay: 31 }), '2026-02')).toBe('2026-02-28');
  });

  it('vencimento no sábado vai para a segunda', () => {
    // 2026-08-01 é um sábado.
    expect(nextBankingDay('2026-08-01')).toBe('2026-08-03');
    expect(billDueDate(card({ dueDay: 1 }), '2026-08')).toBe('2026-08-03');
  });

  it('vencimento no domingo vai para a segunda', () => {
    // 2026-08-02 é um domingo.
    expect(nextBankingDay('2026-08-02')).toBe('2026-08-03');
  });

  it('não mexe num dia útil', () => {
    expect(nextBankingDay('2026-08-03')).toBe('2026-08-03');
    expect(nextBankingDay('2026-08-07')).toBe('2026-08-07');
  });

  it('o adiamento pode atravessar o mês sem mudar o nome da fatura', () => {
    // 2026-05-31 é um domingo: a fatura de maio passa a ser paga em 01/06.
    const bills = cardBills(
      [card({ dueDay: 31 })],
      [{ month: '2026-05', cardId: 'nubank', total: 500 }],
      [],
      '2026-05-20',
    );
    expect(bills[0].month).toBe('2026-05');
    expect(bills[0].postponedFrom).toBe('2026-05-31');
    expect(bills[0].dueDate).toBe('2026-06-01');
  });
});

describe('fatura "Não informado"', () => {
  const totals = [{ month: '2026-09', cardId: UNASSIGNED_CARD_ID, total: 300 }];

  it('não sai sozinha na virada do mês: continua em aberto até ser marcada como paga', () => {
    const before = cardBills([], totals, [], '2026-09-30');
    expect(before).toHaveLength(1);
    expect(before[0].cardId).toBe(UNASSIGNED_CARD_ID);
    expect(before[0].cardName).toBe('Não informado');
    expect(before[0].dueDate).toBeNull();
    expect(dueLabel(before[0])).toBe('sem data de vencimento');
    expect(openCardDebt(before)).toBe(-300);

    // A virada do mês não muda nada: nenhuma fatura sai sozinha no Capital.
    const after = cardBills([], totals, [], '2026-10-05');
    expect(after[0].paid).toBe(false);
    expect(openCardDebt(after)).toBe(-300);
  });

  it('duas competências sem marcar nada aparecem somadas, cada uma na sua linha', () => {
    const bills = cardBills(
      [],
      [
        { month: '2026-09', cardId: UNASSIGNED_CARD_ID, total: 300 },
        { month: '2026-10', cardId: UNASSIGNED_CARD_ID, total: 120 },
      ],
      [],
      '2026-10-20',
    );
    expect(bills.map((bill) => bill.month)).toEqual(['2026-09', '2026-10']);
    expect(openCardDebt(bills)).toBe(-420);
  });

  it('sai da dívida quando é marcada como paga, e volta quando desfaz', () => {
    const payments: CardBillPayment[] = [
      { cardId: UNASSIGNED_CARD_ID, month: '2026-09', amount: 300, paidAt: '2026-10-02T12:00:00Z' },
    ];
    const paid = cardBills([], totals, payments, '2026-10-05');
    expect(paid[0].paid).toBe(true);
    expect(dueLabel(paid[0])).toBe('paga em 02/10');
    expect(openCardDebt(paid)).toBe(-0);
    expect(openCardDebt(cardBills([], totals, [], '2026-10-05'))).toBe(-300);
  });

  it('as compras de um cartão que não existe mais entram nela', () => {
    const bills = cardBills(
      [],
      [
        { month: '2026-09', cardId: UNASSIGNED_CARD_ID, total: 100 },
        { month: '2026-09', cardId: 'apagado', total: 50 },
      ],
      [],
      '2026-09-15',
    );
    expect(bills).toHaveLength(1);
    expect(bills[0].total).toBe(150);
  });
});

describe('a fatura de cada compra', () => {
  it('sem o fechamento, segue a regra antiga do cartão', () => {
    expect(cardBillMonth(card(), '2026-09-28')).toBe('2026-10');
    expect(cardBillMonth(card({ dueMonth: 'same' }), '2026-09-28')).toBe('2026-09');
    expect(cardBillMonth(null, '2026-09-28')).toBe('2026-09');
    // Sem fechamento, as compras do mês todo são da fatura; a última delas, no último dia.
    expect(billClosingDate(card(), '2026-10')).toBe('2026-09-30');
  });

  it('fecha antes do vencimento, no mesmo mês: até o fechamento, a deste mês', () => {
    // Fecha dia 23, vence dia 30.
    const c = card({ closingDay: 23, dueDay: 30 });
    expect(cardBillMonth(c, '2026-11-23')).toBe('2026-11');
    expect(cardBillMonth(c, '2026-11-24')).toBe('2026-12');
    expect(billClosingDate(c, '2026-11')).toBe('2026-11-23');
    expect(billPurchaseWindow(c, '2026-11')).toEqual({ from: '2026-10-24', to: '2026-11-23' });
  });

  it('fecha no mês anterior ao vencimento: a compra vai para a fatura do mês seguinte', () => {
    // Fecha dia 28, vence dia 5: o que o dono via como "vence no fim do mês anterior".
    const c = card({ closingDay: 28, dueDay: 5 });
    expect(cardBillMonth(c, '2026-11-28')).toBe('2026-12');
    expect(cardBillMonth(c, '2026-11-29')).toBe('2027-01');
    expect(billClosingDate(c, '2026-12')).toBe('2026-11-28');
    expect(nextChargeDate(c, '2026-11-29')).toBe('2027-01-05');
  });

  it('o fechamento no dia 31 vira o último dia dos meses mais curtos', () => {
    const c = card({ closingDay: 31, dueDay: 8 });
    expect(billClosingDate(c, '2026-03')).toBe('2026-02-28');
    expect(cardBillMonth(c, '2026-02-28')).toBe('2026-03');
  });

  it('a fatura aberta é a da compra feita hoje', () => {
    expect(openBillMonth(card({ closingDay: 3 }), '2026-09-15')).toBe('2026-10');
    expect(openBillMonth(undefined, '2026-09-15')).toBe('2026-09');
  });
});

describe('o selo de cada fatura', () => {
  it('Paga, Próxima, Atrasada, Aberta e Fechada', () => {
    expect(billStatusOf({ month: '2026-09', paid: true, daysUntilDue: -3 }, '2026-10')).toBe('paid');
    expect(billStatusOf({ month: '2026-11', paid: false, daysUntilDue: 40 }, '2026-10')).toBe('next');
    expect(billStatusOf({ month: '2026-09', paid: false, daysUntilDue: -1 }, '2026-10')).toBe('late');
    expect(billStatusOf({ month: '2026-10', paid: false, daysUntilDue: 20 }, '2026-10')).toBe('open');
    expect(billStatusOf({ month: '2026-09', paid: false, daysUntilDue: 2 }, '2026-10')).toBe('closed');
  });

  it('a fatura vazia ainda tem os dias e o selo do cartão', () => {
    const c = card({ closingDay: 23, dueDay: 30 });
    const bill = cardBillOf([c], [], 'nubank', '2026-11', '2026-11-10');
    expect(bill).toMatchObject({ total: 0, status: 'open', dueDate: '2026-11-30', closingDate: '2026-11-23' });
    expect(billStateLabel(bill)).toBe('fecha em 23/11');
    const closed = cardBillOf([c], [], 'nubank', '2026-11', '2026-11-25');
    expect(closed.status).toBe('closed');
    expect(billStateLabel(closed)).toBe('fechada');
  });
});

describe('fatura depois da aberta', () => {
  it('não é fatura a pagar: é o que já está comprometido adiante', () => {
    // Hoje, 15/09, num cartão sem fechamento que vence no mês seguinte: a aberta vence em outubro.
    const bills = cardBills(
      [card()],
      [
        { month: '2026-10', cardId: 'nubank', total: 200 },
        { month: '2026-12', cardId: 'nubank', total: 80 },
      ],
      [],
      '2026-09-15',
    );
    expect(bills.find((bill) => bill.month === '2026-12')?.future).toBe(true);
    expect(bills.find((bill) => bill.month === '2026-12')?.status).toBe('next');
    expect(openBills(bills).map((bill) => bill.month)).toEqual(['2026-10']);
    expect(openCardDebt(bills)).toBe(-200);
  });
});

describe('limite do cartão', () => {
  it('desconta as faturas em aberto e as parcelas que ainda vão cair', () => {
    const use = cardLimitUse(5000, 1200, 320);
    expect(use.used).toBe(1520);
    expect(use.available).toBe(3480);
    expect(use.over).toBe(false);
    expect(use.usedPct).toBeCloseTo(0.304, 6);
  });

  it('estourado, diz quanto passou e enche a barra', () => {
    const use = cardLimitUse(1000, 900, 340);
    expect(use.available).toBe(-240);
    expect(use.over).toBe(true);
    expect(use.usedPct).toBe(1);
  });
});

describe('próxima cobrança do cartão', () => {
  it('é o vencimento da fatura em que a compra cai', () => {
    // Vence dia 10 do mês seguinte: a compra de 15/09 é cobrada em 10/10.
    expect(nextChargeDate(card(), '2026-09-15')).toBe('2026-10-10');
  });

  it('nunca antes da compra, mesmo num cartão "no mesmo mês" sem fechamento', () => {
    expect(nextChargeDate(card({ dueMonth: 'same' }), '2026-09-15')).toBe('2026-10-10');
  });
});

describe('fatura de cartão cadastrado', () => {
  // A fatura que vence em outubro (10/10 é sábado: paga em 12/10).
  const totals = [{ month: '2026-10', cardId: 'nubank', total: 1200 }];

  it('continua em aberto depois do vencimento, até marcar como paga', () => {
    const bills = cardBills([card()], totals, [], '2026-10-15');
    expect(bills[0].paid).toBe(false);
    expect(bills[0].daysUntilDue).toBeLessThan(0);
    expect(lateBills(bills)).toHaveLength(1);
    expect(openCardDebt(bills)).toBe(-1200);
    expect(dueLabel(bills[0])).toBe('atrasada há 3 dias');
  });

  it('sai da dívida quando é marcada como paga', () => {
    const payments: CardBillPayment[] = [
      { cardId: 'nubank', month: '2026-10', amount: 1200, paidAt: '2026-10-09T12:00:00Z' },
    ];
    const bills = cardBills([card()], totals, payments, '2026-10-15');
    expect(bills[0].paid).toBe(true);
    expect(openCardDebt(bills)).toBe(-0);
    expect(nextBillToPay(bills)).toBeNull();
  });

  it('soma as competências que ficaram em aberto ao mesmo tempo', () => {
    const bills = cardBills(
      [card()],
      [
        { month: '2026-09', cardId: 'nubank', total: 800 },
        { month: '2026-10', cardId: 'nubank', total: 1200 },
      ],
      [],
      '2026-10-05',
    );
    expect(bills.map((bill) => bill.month)).toEqual(['2026-09', '2026-10']);
    expect(openCardDebt(bills)).toBe(-2000);
    expect(nextBillToPay(bills)?.month).toBe('2026-09');
  });

  it('não mostra fatura zerada', () => {
    expect(cardBills([card()], [{ month: '2026-09', cardId: 'nubank', total: 0 }], [], '2026-09-10')).toEqual([]);
  });
});

describe('dias de aviso', () => {
  it('conta o aviso antecipado a partir do vencimento já adiado', () => {
    // 2026-08-01 (sábado) vira 2026-08-03; "1 dia antes" é o domingo 02.
    const days = billNoticeDays(card({ dueDay: 1, notifyBeforeDays: 1 }), '2026-08', DEFAULT_CARD_SETTINGS);
    expect(days.due).toBe('2026-08-03');
    expect(days.advance).toBe('2026-08-02');
    expect(days.late[0]).toBe('2026-08-04');
    expect(days.late).toHaveLength(7);
  });

  it('sem aviso antecipado quando a pessoa escolheu só no dia', () => {
    expect(billNoticeDays(card({ notifyBeforeDays: 0 }), '2026-09', DEFAULT_CARD_SETTINGS).advance).toBeNull();
  });

  it('não insiste quando a pessoa desligou a insistência', () => {
    const days = billNoticeDays(card(), '2026-09', { ...DEFAULT_CARD_SETTINGS, repeatUntilPaid: false });
    expect(days.late).toEqual([]);
  });
});
