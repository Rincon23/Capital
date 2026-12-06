// @vitest-environment node
import { randomBytes, randomUUID } from 'node:crypto';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FetchLike } from '../banks/pluggy';
import { PostgresBanksRepository } from '../banks/repository';
import { forgetPluggyKey, syncUser } from '../banks/service';
import * as schema from '../db/schema';
import type { Database } from '../db/types';

/**
 * "Ver tudo do banco" (2026-12-06): everything a bank sent, apart from the month's check. The sync
 * keeps what Pluggy sends besides balances (account numbers, card brand, rates) and the closed
 * bills; the screen gets it all, but never a CPF/CNPJ.
 */

type Answer = { status?: number; body: unknown };

function fakePluggy(routes: Record<string, Answer | ((path: string) => Answer)>) {
  const calls: string[] = [];
  const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const path = String(input).replace('https://api.pluggy.ai', '');
    calls.push(`${method} ${path}`);
    const route = routes[`${method} ${path}`] ?? routes[`${method} ${path.split('?')[0]}`];
    const answer = typeof route === 'function' ? route(path) : route;
    if (!answer) return new Response(JSON.stringify({ message: 'not found' }), { status: 404 });
    return new Response(JSON.stringify(answer.body), { status: answer.status ?? 200 });
  }) as unknown as FetchLike;
  return { fetchImpl, calls };
}

let db: Database;

beforeAll(async () => {
  const pglite = drizzle({ client: new PGlite(), schema });
  await migrate(pglite, { migrationsFolder: path.join(process.cwd(), 'drizzle') });
  db = pglite;
}, 60_000);

beforeEach(() => {
  vi.stubEnv('ENCRYPTION_KEY', randomBytes(32).toString('base64'));
});

afterEach(() => {
  vi.unstubAllEnvs();
});

async function newPerson() {
  const id = randomUUID();
  await db.insert(schema.user).values({ id, name: 'Pessoa', email: `${id}@teste.local` });
  forgetPluggyKey(id);
  return { id, banks: new PostgresBanksRepository(db, id) };
}

const ITEM = '6f1c2c3e-0000-4000-8000-0000000000d1';
const NOW = new Date('2026-10-20T15:00:00Z');
const UPDATED_AT = '2026-10-20T12:57:28.616Z';
const CPF = '526.496.198-05';

const accounts = {
  results: [
    {
      id: 'acc-1',
      type: 'BANK',
      subtype: 'CHECKING_ACCOUNT',
      number: '1234567-8',
      name: 'BTG Banking',
      balance: 1234.56,
      currencyCode: 'BRL',
      taxNumber: CPF,
      owner: 'Pessoa de Teste',
      bankData: { transferNumber: '208/0001/1234567-8', closingBalance: 1200, overdraftContractedLimit: 500 },
    },
    {
      id: 'acc-2',
      type: 'CREDIT',
      subtype: 'CREDIT_CARD',
      number: '9876',
      name: 'Cartão BTG GOLD',
      balance: 300,
      currencyCode: 'BRL',
      taxNumber: CPF,
      creditData: {
        creditLimit: 5000,
        availableCreditLimit: 4700,
        balanceDueDate: '2026-11-09T03:00:00.000Z',
        balanceCloseDate: '2026-11-02T03:00:00.000Z',
        brand: 'MASTERCARD',
        level: 'GOLD',
        minimumPayment: 45,
      },
    },
  ],
};

const bills = {
  page: 1,
  totalPages: 1,
  results: [
    {
      id: 'bill-1',
      dueDate: '2026-10-09T03:00:00.000Z',
      billClosingDate: '2026-10-02T03:00:00.000Z',
      totalAmount: 812.4,
      totalAmountCurrencyCode: 'BRL',
      minimumPaymentAmount: 81.24,
      allowsInstallments: true,
      financeCharges: [{ id: 'c1', type: 'IOF', amount: 3.21, currencyCode: 'BRL' }],
      payments: [{ id: 'p1', valueType: 'FULL_PAYMENT', paymentDate: '2026-10-08T03:00:00.000Z', amount: 812.4, paymentMode: 'DEBIT_ACCOUNT' }],
    },
  ],
};

const investments = {
  results: [
    {
      id: 'inv-1',
      name: 'CDB BTG',
      type: 'FIXED_INCOME',
      subtype: 'CDB',
      balance: 1050,
      quantity: 1,
      rate: 110,
      rateType: 'CDI',
      issuer: 'Banco BTG',
      issuerCNPJ: '30.306.294/0001-45',
      amountOriginal: 1000,
      amountProfit: 50,
      purchaseDate: '2026-01-10T03:00:00.000Z',
    },
    {
      // An open fund only the broker has: the quota's value and its day are what the Reserva needs.
      id: 'inv-fund',
      name: 'FUNDO ABERTO DA CORRETORA FIC FIM',
      type: 'MUTUAL_FUND',
      subtype: 'MULTIMARKET_FUND',
      code: '12.345.678/0001-90',
      isin: 'BRXXXXCTF001',
      quantity: 1520.123456,
      value: 1.876543,
      balance: 2852.51,
      amount: 2900.1,
      taxes: 47.59,
      date: '2026-10-19T03:00:00.000Z',
      annualRate: 11.2,
      lastMonthRate: 0.91,
      lastTwelveMonthsRate: 12.4,
      issuer: 'Gestora X',
      issuerCNPJ: '98.765.432/0001-10',
      owner: 'Pessoa de Teste',
      status: 'ACTIVE',
      currencyCode: 'BRL',
    },
  ],
};

const purchase = {
  id: 'tx-card',
  date: '2026-10-05T03:00:00.000Z',
  amount: 87.23,
  description: 'LOJA X',
  type: 'DEBIT',
  status: 'POSTED',
  category: 'Shopping',
  operationType: 'PAGAMENTO',
  creditCardMetadata: { installmentNumber: 2, totalInstallments: 10, purchaseDate: '2026-09-05T03:00:00.000Z', billId: 'bill-1' },
};

const pix = {
  id: 'tx-pix',
  date: '2026-10-19T03:00:00.000Z',
  amount: 50,
  description: `PIX RECEBIDO ${CPF}`,
  descriptionRaw: `Transferência Recebida|${CPF}`,
  type: 'CREDIT',
  status: 'POSTED',
  category: 'Transfer - PIX',
  operationType: 'PIX',
  paymentData: {
    paymentMethod: 'PIX',
    payer: { name: 'DANIEL CARLOS SOUSA FERRARI', documentNumber: { type: 'CPF', value: CPF } },
  },
};

async function syncedBank(routes: Record<string, Answer | ((path: string) => Answer)> = {}) {
  const { id, banks } = await newPerson();
  await banks.saveKey('id', 'segredo');
  await banks.addPending(ITEM, null);
  await banks.updateConnection(ITEM, { status: 'ok', lastUpdatedAt: new Date(UPDATED_AT) });
  const fake = fakePluggy({
    'POST /auth': { body: { apiKey: 'chave' } },
    [`GET /items/${ITEM}`]: { body: { id: ITEM, status: 'UPDATED', lastUpdatedAt: UPDATED_AT, consentExpiresAt: '2027-10-20T13:19:34.167Z' } },
    'GET /accounts': { body: accounts },
    'GET /investments': { body: investments },
    'GET /bills': { body: bills },
    'GET /v2/transactions': (path) => ({ body: { results: path.includes('accountId=acc-2') ? [purchase] : [pix], next: null } }),
    ...routes,
  });
  const results = await syncUser(banks, id, fake.fetchImpl, NOW);
  return { id, banks, results, ...fake };
}

describe('Ver tudo do banco', () => {
  it('shows every balance, limit, bill and investment the bank sent', async () => {
    const { banks, calls } = await syncedBank();
    // Bills only for the card, once per read with news.
    expect(calls.filter((call) => call.startsWith('GET /bills'))).toEqual(['GET /bills?accountId=acc-2&page=1']);

    const data = await banks.bankData(ITEM);
    expect(data.connection).toMatchObject({ itemId: ITEM, status: 'ok', consentExpiresAt: '2027-10-20T13:19:34.167Z' });
    expect(data.accounts).toEqual([
      expect.objectContaining({
        id: 'acc-1',
        kind: 'checking',
        balance: 1234.56,
        details: expect.objectContaining({ number: '1234567-8', closingBalance: 1200, overdraftContractedLimit: 500 }),
      }),
    ]);
    expect(data.cards).toEqual([
      expect.objectContaining({
        id: 'acc-2',
        balance: 300,
        creditLimit: 5000,
        availableCredit: 4700,
        dueDate: '2026-11-09',
        details: expect.objectContaining({ brand: 'MASTERCARD', level: 'GOLD', closeDate: '2026-11-02', minimumPayment: 45 }),
        bills: [
          {
            id: 'bill-1',
            dueDate: '2026-10-09',
            total: 812.4,
            minimumPayment: 81.24,
            currency: 'BRL',
            transactions: 1,
            details: {
              closingDate: '2026-10-02',
              allowsInstallments: true,
              charges: [{ type: 'IOF', amount: 3.21 }],
              payments: [{ date: '2026-10-08', amount: 812.4, valueType: 'FULL_PAYMENT', mode: 'DEBIT_ACCOUNT' }],
            },
          },
        ],
      }),
    ]);
    expect(data.investments).toEqual([
      expect.objectContaining({
        id: 'inv-fund',
        type: 'MUTUAL_FUND',
        subtype: 'MULTIMARKET_FUND',
        code: '12.345.678/0001-90',
        isin: 'BRXXXXCTF001',
        quantity: 1520.123456,
        balance: 2852.51,
        details: {
          value: 1.876543,
          amount: 2900.1,
          taxes: 47.59,
          date: '2026-10-19',
          annualRate: 11.2,
          lastMonthRate: 0.91,
          lastTwelveMonthsRate: 12.4,
          issuer: 'Gestora X',
          issuerDocument: '98.765.432/0001-10',
          status: 'ACTIVE',
          currency: 'BRL',
        },
      }),
      expect.objectContaining({
        id: 'inv-1',
        balance: 1050,
        details: expect.objectContaining({
          rate: 110,
          rateType: 'CDI',
          issuer: 'Banco BTG',
          issuerDocument: '30.306.294/0001-45',
          amountProfit: 50,
          purchaseDate: '2026-01-10',
        }),
      }),
    ]);
    expect(data.transactionMonths).toEqual(['2026-10']);
    expect(data.transactionCount).toBe(2);
  });

  it('lists the transactions of a month with everything but a CPF/CNPJ', async () => {
    const { banks } = await syncedBank();
    const { transactions } = await banks.bankDataTransactions(ITEM, '2026-10');
    expect(transactions.map((t) => t.id)).toEqual(['tx-pix', 'tx-card']);
    const [received, card] = transactions;
    expect(received).toMatchObject({
      description: 'PIX RECEBIDO •••',
      bankText: 'Transferência Recebida · •••',
      counterpart: 'Daniel Ferrari',
      paymentMethod: 'PIX',
      became: { label: 'Nada decidido na conferência', entries: [] },
    });
    expect(card).toMatchObject({
      accountKind: 'card',
      installment: { number: 2, total: 10, purchaseDate: '2026-09-05' },
      billDueDate: '2026-10-09',
    });
    // No person's CPF leaves the server, in any of the answers, nor the account holder's name (a
    // fund's or an issuer's CNPJ may: it is a company's).
    const everything = JSON.stringify([await banks.bankData(ITEM), transactions]);
    for (const digits of ['526.496.198-05', '52649619805']) {
      expect(everything).not.toContain(digits);
    }
    expect(everything).not.toContain('Pessoa de Teste');
  });

  it('says what each transaction became in the Capital', async () => {
    const { banks } = await syncedBank();
    expect(await banks.claim(['tx-card'])).toBe(true);
    await banks.settle(['tx-card'], 'ignored', null, null);
    const { transactions } = await banks.bankDataTransactions(ITEM, '2026-10');
    expect(transactions.find((t) => t.id === 'tx-card')?.became.label).toBe('Ignorado na conferência');
  });

  it('says when the check leaves a transaction out by itself', async () => {
    const billPayment = {
      id: 'tx-bill',
      date: '2026-10-08T03:00:00.000Z',
      amount: -812.4,
      description: 'PAGAMENTO FATURA',
      type: 'DEBIT',
      status: 'POSTED',
      category: 'Credit card payment',
      operationType: 'PAGAMENTO_FATURA',
    };
    const { banks } = await syncedBank({
      'GET /v2/transactions': (path) => ({
        body: { results: path.includes('accountId=acc-2') ? [purchase] : [pix, billPayment], next: null },
      }),
    });
    const { transactions } = await banks.bankDataTransactions(ITEM, '2026-10');
    expect(transactions.find((t) => t.id === 'tx-bill')?.became.label).toBe('Deixado de fora: Pagamento de fatura');
  });

  it('a card whose bills fail still has the rest read', async () => {
    const { banks, results } = await syncedBank({ 'GET /bills': { status: 500, body: { message: 'erro' } } });
    expect(results).toEqual([expect.objectContaining({ itemId: ITEM, changed: true, added: ['tx-pix', 'tx-card'] })]);
    const data = await banks.bankData(ITEM);
    expect(data.cards[0].bills).toEqual([]);
    expect(data.transactionCount).toBe(2);
  });

  it("another person's bank is not found", async () => {
    await syncedBank();
    const { banks } = await newPerson();
    await expect(banks.bankData(ITEM)).rejects.toMatchObject({ status: 404 });
    await expect(banks.bankDataTransactions(ITEM, '2026-10')).rejects.toMatchObject({ status: 404 });
  });
});
