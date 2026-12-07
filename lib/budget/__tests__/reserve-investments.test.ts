import { describe, expect, it } from 'vitest';
import { summarizePlace, sumPlaces } from '../cash';
import {
  formatCnpj,
  marketKeyOf,
  normalizeCnpj,
  summarizeAsset,
  summarizeInvestments,
  type BankHolding,
} from '../investments';
import type { InvestmentBucket, PriceQuote, ReserveAsset } from '../types';

const NOW = new Date('2026-12-07T15:00:00.000Z');
const AUPO: ReserveAsset = { id: 'a1', name: 'AUPO11', ticker: 'AUPO11', quotas: 200 };
const FUND: ReserveAsset = { id: 'a2', name: 'Fundo Reserva', cnpj: '12345678000190', quotas: 1600 };
const AUPO_QUOTE: PriceQuote = { ticker: 'AUPO11', price: 112, fetchedAt: '2026-12-07T14:50:00.000Z', source: 'b3' };
const FUND_QUOTE: PriceQuote = {
  ticker: 'CVM:12345678000190',
  price: 2.5,
  fetchedAt: '2026-12-07T11:00:00.000Z',
  quoteDate: '2026-12-04',
  source: 'cvm',
};

function bank(patch: Partial<BankHolding> = {}): BankHolding {
  return {
    investmentId: 'inv-1',
    name: 'FUNDO RESERVA FIRF',
    bankName: 'Corretora',
    quantity: null,
    quotaValue: null,
    balance: null,
    date: null,
    readAt: '2026-12-07T13:00:00.000Z',
    ...patch,
  };
}

describe('vários investimentos na reserva', () => {
  it('cada um vale cotas × cota, e só o que está fora das partes conta na emergência', () => {
    const buckets: InvestmentBucket[] = [
      { id: 'b1', name: 'Viagem', topicId: 't1', assetId: 'a1', quotas: 50 },
      { id: 'b2', name: 'Curso', topicId: 't2', assetId: 'a2', quotas: 400 },
    ];
    const summary = summarizeInvestments(
      [AUPO, FUND],
      buckets,
      new Map([
        ['AUPO11', AUPO_QUOTE],
        ['CVM:12345678000190', FUND_QUOTE],
      ]),
      new Map(),
      NOW,
    );
    const [aupo, fund] = summary.assets;
    expect(aupo.value).toBe(22400);
    expect(aupo.freeValue).toBe(16800);
    expect(fund.value).toBe(4000);
    expect(fund.freeValue).toBe(3000);
    expect(fund.priceSource).toBe('cvm');
    expect(fund.priceAt).toBe('2026-12-04');
    expect(fund.stale).toBe(false);
    expect(summary.totalValue).toBe(26400);
    expect(summary.freeValue).toBe(19800);
    expect(summary.buckets.map((bucket) => [bucket.assetName, bucket.value])).toEqual([
      ['AUPO11', 5600],
      ['Fundo Reserva', 1000],
    ]);
  });

  it('sem a cota da CVM, o fundo vale pela cota do banco e, sem banco, pela digitada', () => {
    const fromBank = summarizeAsset(
      { ...FUND, bankInvestmentId: 'inv-1' },
      [],
      null,
      bank({ quantity: 1600, quotaValue: 2.5 }),
      NOW,
    );
    expect(fromBank.waitingMarket).toBe(true);
    expect(fromBank.priceSource).toBe('bank');
    expect(fromBank.heldQuotas).toBe(1600);
    expect(fromBank.quotasFromBank).toBe(true);
    expect(fromBank.value).toBe(4000);
    expect(fromBank.bankName).toBe('Corretora');

    const typed = summarizeAsset(
      { ...FUND, manualPrice: 2, manualAt: '2026-12-01T10:00:00.000Z' },
      [],
      null,
      null,
      NOW,
    );
    expect(typed.priceSource).toBe('manual');
    expect(typed.value).toBe(3200);
    expect(typed.stale).toBe(false);

    const nothing = summarizeAsset(FUND, [], null, null, NOW);
    expect(nothing.hasValue).toBe(false);
    expect(nothing.price).toBeNull();
    expect(nothing.value).toBe(0);
  });

  it('a cota da bolsa vence a do banco, mas as cotas vêm do banco', () => {
    const asset = summarizeAsset(
      { ...AUPO, bankInvestmentId: 'inv-1' },
      [],
      AUPO_QUOTE,
      bank({ quantity: 120, quotaValue: 9.45 }),
      NOW,
    );
    expect(asset.price).toBe(112);
    expect(asset.priceSource).toBe('b3');
    expect(asset.heldQuotas).toBe(120);
  });

  it('sem cotas informadas, é só o saldo: conta inteiro e não recebe partes', () => {
    const typed = summarizeAsset(
      { id: 'a3', name: 'Previdência', quotas: null, manualValue: 5000, manualAt: '2026-12-01T10:00:00.000Z' },
      [],
      null,
      null,
      NOW,
    );
    expect(typed.heldQuotas).toBeNull();
    expect(typed.value).toBe(5000);
    expect(typed.freeValue).toBe(5000);
    expect(typed.priceSource).toBe('manual');

    const fromBank = summarizeAsset(
      { id: 'a3', name: 'Previdência', quotas: null, bankInvestmentId: 'inv-1' },
      [],
      null,
      bank({ balance: 5200.5 }),
      NOW,
    );
    expect(fromBank.value).toBe(5200.5);
    expect(fromBank.priceSource).toBe('bank');
  });

  it('avisa quando a cota está velha', () => {
    const oldFund = summarizeAsset(FUND, [], { ...FUND_QUOTE, quoteDate: '2026-11-20' }, null, NOW);
    expect(oldFund.stale).toBe(true);
    const oldB3 = summarizeAsset(AUPO, [], { ...AUPO_QUOTE, fetchedAt: '2026-12-07T10:00:00.000Z' }, null, NOW);
    expect(oldB3.stale).toBe(true);
    const oldBank = summarizeAsset(
      { ...FUND, bankInvestmentId: 'inv-1' },
      [],
      null,
      bank({ quotaValue: 2.5, readAt: '2026-12-04T10:00:00.000Z' }),
      NOW,
    );
    expect(oldBank.stale).toBe(true);
  });

  it('lê o CNPJ com ou sem pontuação', () => {
    expect(normalizeCnpj('12.345.678/0001-90')).toBe('12345678000190');
    expect(normalizeCnpj('1234')).toBeNull();
    expect(formatCnpj('12345678000190')).toBe('12.345.678/0001-90');
    expect(marketKeyOf({ ticker: 'aupo11' })).toBe('AUPO11');
    expect(marketKeyOf({ cnpj: '12345678000190' })).toBe('CVM:12345678000190');
    expect(marketKeyOf({})).toBeNull();
  });
});

describe('onde está a sua reserva', () => {
  it('o valor digitado, o do banco, e o último que veio quando o banco saiu', () => {
    const typed = summarizePlace({ id: 'p1', name: 'Caixinha', amount: 3000 }, null);
    expect(typed).toMatchObject({ value: 3000, source: 'typed', bankGone: false });

    const linked = { id: 'p2', name: 'Nubank', amount: 900, bankAccountId: 'acc-1' };
    const fromBank = summarizePlace(linked, {
      bankName: 'Nubank',
      name: 'Conta',
      balance: 1250.4,
      readAt: '2026-12-07T13:00:00.000Z',
    });
    expect(fromBank).toMatchObject({ value: 1250.4, source: 'bank', bankName: 'Nubank', bankGone: false });

    const gone = summarizePlace(linked, null);
    expect(gone).toMatchObject({ value: 900, source: 'bank', bankGone: true });

    const notInformed = summarizePlace({ id: 'p3', name: 'Em casa', amount: null }, null);
    expect(notInformed.value).toBeNull();
    expect(sumPlaces([typed, fromBank, notInformed])).toBe(4250.4);
  });
});
