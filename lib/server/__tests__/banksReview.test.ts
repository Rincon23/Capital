// @vitest-environment node
import { randomBytes, randomUUID } from 'node:crypto';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { and, eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BankCardDebt, BankReview } from '@/lib/banks';
import { billDueDate, billPurchaseWindow, type CreditCard, type InstallmentPlan } from '@/lib/budget';
import { addDays } from '@/lib/reminders/time';
import { PostgresBanksRepository, type StoredTransaction } from '../banks/repository';
import { applyReviewAction, buildReview, reviewCounts } from '../banks/review';
import { PostgresBudgetRepository } from '../budgetRepository';
import * as schema from '../db/schema';
import type { Database } from '../db/types';
import { PostgresWalletRepository } from '../walletRepository';

/**
 * The month's check of Open Finance (F5, then C2). The transactions are stored as the sync stores
 * them; the check sorts the month's, and each decision goes through the same functions the forms
 * use. Today is fixed, so the turn of the month is always the same.
 */

let db: Database;

beforeAll(async () => {
  const pglite = drizzle({ client: new PGlite(), schema });
  await migrate(pglite, { migrationsFolder: path.join(process.cwd(), 'drizzle') });
  db = pglite;
}, 60_000);

beforeEach(() => {
  vi.stubEnv('ENCRYPTION_KEY', randomBytes(32).toString('base64'));
  // No quote is ever fetched here.
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('sem rede nos testes')));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const TODAY = '2026-10-21';
const day = (offset: number) => addDays(TODAY, offset);

type Deps = Parameters<typeof buildReview>[0];

/** The month's check as of TODAY (this month by default). */
function check(deps: Deps, month?: string): Promise<BankReview> {
  return buildReview(deps, { today: TODAY, month });
}


async function newPerson() {
  const id = randomUUID();
  await db.insert(schema.user).values({ id, name: 'Pessoa', email: `${id}@teste.local` });
  const repo = new PostgresBudgetRepository(db, id);
  const wallet = new PostgresWalletRepository(db, id, repo);
  const banks = new PostgresBanksRepository(db, id);
  await banks.addPending('item', null);
  await banks.updateConnection('item', { status: 'ok', suggestedName: 'Nubank' });
  await banks.replaceAccounts('item', [
    { accountId: 'conta', kind: 'checking', name: 'Conta Nubank', balance: 100, currency: 'BRL' },
    { accountId: 'cartao', kind: 'card', name: 'Cartão Gold', balance: 300, currency: 'BRL' },
  ]);
  await wallet.saveCard({
    id: 'nubank',
    name: 'Nubank',
    dueDay: 10,
    dueMonth: 'next',
    notifyEnabled: false,
    notifyBeforeDays: 0,
    isDefault: true,
    order: 0,
  });
  return { id, repo, wallet, banks, deps: { banks, repo, wallet } };
}

let seq = 0;
function tx(overrides: Partial<StoredTransaction>): StoredTransaction {
  seq += 1;
  return {
    transactionId: `tx-${seq}`,
    accountId: 'conta',
    date: day(-1),
    amount: -10,
    currency: 'BRL',
    description: 'ALGO',
    descriptionRaw: null,
    type: 'DEBIT',
    status: 'POSTED',
    category: null,
    operationType: null,
    paymentMethod: null,
    payerName: null,
    payerDocument: null,
    receiverName: null,
    receiverDocument: null,
    merchantName: null,
    installmentNumber: null,
    totalInstallments: null,
    purchaseDate: null,
    billId: null,
    ...overrides,
  };
}

async function outcomeOf(transactionId: string) {
  const [row] = await db
    .select({ outcome: schema.bankTransactions.outcome, entryId: schema.bankTransactions.entryId })
    .from(schema.bankTransactions)
    .where(eq(schema.bankTransactions.transactionId, transactionId));
  return row;
}

describe("the month's check", () => {
  it('sorts what arrived: what to launch, a split purchase in one line, and what is left out', async () => {
    const { banks, deps } = await newPerson();
    const instalments = Array.from({ length: 10 }, (_, index) =>
      tx({
        transactionId: `parc-${index + 1}`,
        accountId: 'cartao',
        description: `LOJA ${index + 1}/10`,
        amount: index === 0 ? 87.29 : 87.23,
        date: day(-2),
        purchaseDate: day(-2),
        installmentNumber: index + 1,
        totalInstallments: 10,
      }),
    );
    await banks.upsertTransactions([
      tx({ transactionId: 'compra', accountId: 'cartao', amount: 45.9, description: 'IFOOD', category: 'Food delivery' }),
      tx({ transactionId: 'pix-in', amount: 50, type: 'CREDIT', paymentMethod: 'PIX', payerName: 'João' }),
      tx({ transactionId: 'fatura', amount: -1200, category: 'Credit card payment', description: 'PAGAMENTO FATURA' }),
      tx({ transactionId: 'minha', amount: -500, category: 'Same person transfer' }),
      tx({ transactionId: 'antiga', amount: -99, date: day(-30) }),
      ...instalments,
    ]);

    const review = await check(deps);
    expect(review).toMatchObject({ month: '2026-10', months: ['2026-09', '2026-10'] });
    // Money out apart from money in; newest first, and on the same day the bigger amount first.
    expect(review.expenses.missing.map((item) => [item.key, item.kind, item.amount])).toEqual([
      ['compra', 'expense', 45.9],
      ['parc-1', 'plan', 87.29],
    ]);
    expect(review.incomes.missing.map((item) => [item.key, item.kind, item.amount])).toEqual([['pix-in', 'income', 50]]);
    // The split purchase is one line, the instalment of the month, and a tap takes all of them.
    const split = review.expenses.missing.find((item) => item.kind === 'plan')!;
    expect(split.transactionIds).toHaveLength(10);
    expect(split.installments).toMatchObject({ number: 1, count: 10, total: 872.36 });
    // Left out by the app, asking for nothing.
    expect(review.expenses.leftOut.map((item) => [item.key, item.leftOut?.reason])).toEqual([
      ['fatura', 'bill_payment'],
      ['minha', 'own_transfer'],
    ]);
    // Another month's purchase is that month's: September shows it, October doesn't.
    expect(Object.values(review.expenses).flat().some((item) => item.key === 'antiga')).toBe(false);
    expect((await check(deps, '2026-09')).expenses.missing.map((item) => item.key)).toEqual(['antiga']);
    expect(await reviewCounts(deps, { today: TODAY })).toEqual({
      month: '2026-10',
      expenses: 2,
      incomes: 1,
      cards: {},
      linked: [],
    });
    expect(review.cards).toEqual([
      { accountId: 'cartao', name: 'Cartão Gold', bankName: 'Nubank', cardId: null, linked: false },
    ]);
  });

  it('launches through the same save the form uses, once, and remembers the category', async () => {
    const { repo, banks, deps } = await newPerson();
    await banks.linkCard('cartao', 'nubank');
    await banks.upsertTransactions([
      tx({ transactionId: 'mercado', accountId: 'cartao', amount: 87.96, description: 'ASSAI ATACADISTA 123', date: day(-1) }),
    ]);
    const [item] = (await check(deps)).expenses.missing;
    expect(item).toMatchObject({ onCard: true, cardId: 'nubank', category: null });

    const settings = await repo.getSettings();
    const diversos = settings.topics.find((topic) => topic.name === 'Prazeres')!.id;
    const month = item.date.slice(0, 7);
    const expense = {
      id: randomUUID(),
      categoryKind: 'topic' as const,
      topicId: diversos,
      description: 'Mercado',
      bankDescription: 'Assai Atacadista',
      amount: item.amount,
      date: item.date,
      singleInstallmentCard: true,
      cardId: 'nubank',
    };
    await applyReviewAction(deps, { action: 'expense', transactionIds: item.transactionIds, month, expense });

    // An edit that does not send the bank's name never loses it.
    await repo.saveExpense(month, { ...expense, bankDescription: undefined, source: 'import' });
    const saved = (await repo.getMonth(month))!.expenses.find((entry) => entry.id === expense.id);
    expect(saved).toMatchObject({ description: 'Mercado', bankDescription: 'Assai Atacadista', amount: 87.96, cardId: 'nubank', singleInstallmentCard: true, source: 'import' });
    expect(await outcomeOf('mercado')).toEqual({ outcome: 'expense', entryId: expense.id });
    // Launched, it confers: "✓ Lançado: Mercado".
    expect((await check(deps)).expenses.matched).toEqual([
      expect.objectContaining({ key: 'mercado', match: { kind: 'decided', outcome: 'expense', description: 'Mercado' } }),
    ]);

    // A second tap (or another device) never makes a second entry.
    await expect(
      applyReviewAction(deps, { action: 'expense', transactionIds: ['mercado'], month, expense: { ...expense, id: randomUUID() } }),
    ).rejects.toMatchObject({ code: 'ALREADY_REVIEWED' });
    expect((await repo.getMonth(month))!.expenses).toHaveLength(1);

    // The next purchase that reads the same comes with the category chosen.
    await banks.upsertTransactions([
      tx({ transactionId: 'mercado-2', accountId: 'cartao', amount: 30, description: 'ASSAI ATACADISTA 456', date: TODAY }),
    ]);
    const [next] = (await check(deps)).expenses.missing;
    expect(next.category).toMatchObject({ categoryKind: 'topic', topicId: diversos });
    // And with what the person called it, as the entry says it now.
    expect(next.usedName).toBe('Mercado');
    await repo.saveExpense(month, { ...expense, description: 'Compras da semana', source: 'import' });
    expect((await check(deps)).expenses.missing[0].usedName).toBe('Compras da semana');
    // Back to the bank's own name: nothing to suggest.
    await repo.saveExpense(month, { ...expense, description: 'Assai Atacadista', source: 'import' });
    expect((await check(deps)).expenses.missing[0].usedName).toBeNull();
  });

  it('spots the entry the person already made, and "É o mesmo" ties them', async () => {
    const { repo, banks, deps } = await newPerson();
    const month = day(-2).slice(0, 7);
    const settings = await repo.getSettings();
    await repo.saveExpense(month, {
      id: 'manual',
      categoryKind: 'topic',
      topicId: settings.topics[0].id,
      description: 'Pizza',
      amount: 60,
      date: day(-2),
    });
    // Two days apart: only a weak pair, "Parece que você já lançou isso".
    await banks.upsertTransactions([tx({ transactionId: 'pizza', amount: -60, description: 'PIX PIZZARIA', date: day(0) })]);

    const [item] = (await check(deps)).expenses.missing;
    expect(item.duplicate).toMatchObject({ entryId: 'manual', description: 'Pizza', amount: 60 });
    await applyReviewAction(deps, { action: 'linked', transactionIds: ['pizza'], month, entryId: 'manual' });
    expect(await outcomeOf('pizza')).toEqual({ outcome: 'linked', entryId: 'manual' });
    expect((await repo.getMonth(month))!.expenses).toHaveLength(1);
    expect((await check(deps)).expenses.matched[0].match).toEqual({
      kind: 'decided',
      outcome: 'linked',
      description: 'Pizza',
    });
  });

  it('a strong pair confers without a tap, and nothing is stored; a weak one still asks', async () => {
    const { repo, banks, deps } = await newPerson();
    const topicId = (await repo.getSettings()).topics[0].id;
    const spent = (id: string, description: string, amount: number, date: string) =>
      repo.saveExpense(date.slice(0, 7), { id, categoryKind: 'topic', topicId, description, amount, date });
    await spent('mercado', 'Mercado', 87.96, '2026-10-12');
    await spent('cafe', 'Café', 8, '2026-10-15');
    await spent('uber-1', 'Uber', 23.5, '2026-10-16');
    await spent('uber-2', 'Uber de volta', 23.5, '2026-10-16');
    await banks.upsertTransactions([
      // The same amount to the cent, a day apart, one candidate: "✓ Confere com 'Mercado' de 12/10".
      tx({ transactionId: 'assai', amount: -87.96, description: 'ASSAI', date: '2026-10-13' }),
      // Two equal coffees and one entry: neither is sure, both ask.
      tx({ transactionId: 'cafe-1', amount: -8, description: 'CAFE', date: '2026-10-15' }),
      tx({ transactionId: 'cafe-2', amount: -8, description: 'CAFE', date: '2026-10-15' }),
      // One Uber and two entries of that amount: not sure either.
      tx({ transactionId: 'uber', amount: -23.5, description: 'UBER', date: '2026-10-16' }),
    ]);

    const review = await check(deps);
    expect(review.expenses.matched).toEqual([
      expect.objectContaining({
        key: 'assai',
        match: { kind: 'pair', month: '2026-10', entryId: 'mercado', description: 'Mercado', date: '2026-10-12' },
      }),
    ]);
    // Each still asks; the coffee entry is offered to one of the coffees only.
    expect(review.expenses.missing.map((item) => item.key).sort()).toEqual(['cafe-1', 'cafe-2', 'uber']);
    expect(review.expenses.missing.map((item) => item.duplicate?.entryId ?? null).sort()).toEqual([
      'cafe',
      null,
      'uber-1',
    ]);
    // Calculated, never stored: the transaction is still undecided.
    expect(await outcomeOf('assai')).toEqual({ outcome: null, entryId: null });
    expect(await reviewCounts(deps, { today: TODAY })).toMatchObject({ expenses: 3 });
  });

  it('"Procurar nos gastos" lists the month\'s entries, with what is already tied to a bank line', async () => {
    const { repo, banks, deps } = await newPerson();
    const topicId = (await repo.getSettings()).topics[0].id;
    const spent = (id: string, description: string, amount: number, date: string) =>
      repo.saveExpense(date.slice(0, 7), { id, categoryKind: 'topic', topicId, description, amount, date });
    await spent('pizza', 'Pizza', 60, '2026-10-10');
    await spent('padaria', 'Padaria', 23.4, '2026-10-09');
    await spent('mercado', 'Mercado', 230, '2026-10-05');
    await spent('setembro', 'Setembro', 10, '2026-09-20');
    await banks.upsertTransactions([
      // A strong pair: the pizza is taken.
      tx({ transactionId: 'pix-pizza', amount: -60, date: '2026-10-10' }),
      // Three days off: no pair, so it is tied by hand.
      tx({ transactionId: 'pix-padaria', amount: -23.4, date: '2026-10-12' }),
    ]);

    const review = await check(deps);
    expect(review.entries.expenses.map((entry) => [entry.id, entry.tied?.date ?? null])).toEqual([
      ['pizza', '2026-10-10'],
      ['padaria', null],
      ['mercado', null],
    ]);
    const [padaria] = review.expenses.missing;
    await applyReviewAction(deps, { action: 'linked', transactionIds: padaria.transactionIds, month: '2026-10', entryId: 'padaria' });
    const after = await check(deps);
    expect(after.expenses.missing).toEqual([]);
    expect(after.entries.expenses.find((entry) => entry.id === 'padaria')?.tied).toMatchObject({
      bankName: 'Nubank',
      date: '2026-10-12',
    });
  });

  it('a R$ 200 purchase entered as two "Reembolso" of R$ 100: suggested, tied, undone, and in part', async () => {
    const { repo, banks, deps } = await newPerson();
    await repo.saveSettings({ ...(await repo.getSettings()), modules: { expenses: true, reimbursable: true } });
    const owe = (id: string, description: string, amount: number) =>
      repo.saveExpense('2026-10', { id, categoryKind: 'reimbursable', description, amount, date: '2026-10-20' });
    await owe('joao', 'Jogo — João', 100);
    await owe('pedro', 'Jogo — Pedro', 100);
    await banks.upsertTransactions([tx({ transactionId: 'jogos', accountId: 'cartao', amount: 200, date: '2026-10-20' })]);

    const [line] = (await check(deps)).expenses.missing;
    expect(line.split?.map((entry) => entry.entryId).sort()).toEqual(['joao', 'pedro']);

    // "São estes": tied, and it confers.
    await applyReviewAction(deps, { action: 'link', transactionIds: ['jogos'], entries: line.split! });
    let review = await check(deps);
    expect(review.expenses.missing).toEqual([]);
    expect(review.expenses.matched[0].match).toMatchObject({ kind: 'links', entries: [{ amount: 100 }, { amount: 100 }] });
    expect(review.entries.expenses.filter((entry) => entry.tied?.transactionId === 'jogos')).toHaveLength(2);
    // Nothing else changed: the "Reembolso" are still open, the transaction undecided.
    expect((await repo.pendingReimbursables('2026-10')).map((pending) => pending.expense.id).sort()).toEqual(['joao', 'pedro']);
    expect(await outcomeOf('jogos')).toEqual({ outcome: null, entryId: null });

    // "Desfazer", then tied to one only: in part, R$ 100 still missing.
    await applyReviewAction(deps, { action: 'unlink', transactionIds: ['jogos'] });
    await applyReviewAction(deps, { action: 'link', transactionIds: ['jogos'], entries: [{ month: '2026-10', entryId: 'joao' }] });
    review = await check(deps);
    expect(review.expenses.missing[0].partial).toEqual({
      entries: [{ month: '2026-10', entryId: 'joao', description: 'Jogo — João', amount: 100 }],
      remaining: 100,
    });

    // "Lançar o resto": the rest is launched, and the line confers with both.
    const topicId = (await repo.getSettings()).topics[0].id;
    await applyReviewAction(deps, {
      action: 'expense',
      transactionIds: ['jogos'],
      month: '2026-10',
      expense: { id: 'resto', categoryKind: 'topic', topicId, description: 'Jogo meu', amount: 100, date: '2026-10-20' },
    });
    expect((await check(deps)).expenses.matched[0].match).toEqual({
      kind: 'decided',
      outcome: 'expense',
      description: 'Jogo — João + Jogo meu',
    });
  });

  it('an entry tied to one bank line is not tied to another', async () => {
    const { repo, banks, deps } = await newPerson();
    const topicId = (await repo.getSettings()).topics[0].id;
    await repo.saveExpense('2026-10', { id: 'mercado', categoryKind: 'topic', topicId, description: 'Mercado', amount: 90, date: '2026-10-03' });
    await banks.upsertTransactions([
      tx({ transactionId: 'pix-a', amount: -40, date: '2026-10-08' }),
      tx({ transactionId: 'pix-b', amount: -50, date: '2026-10-09' }),
    ]);
    await applyReviewAction(deps, { action: 'link', transactionIds: ['pix-a'], entries: [{ month: '2026-10', entryId: 'mercado' }] });
    await expect(
      applyReviewAction(deps, { action: 'link', transactionIds: ['pix-b'], entries: [{ month: '2026-10', entryId: 'mercado' }] }),
    ).rejects.toMatchObject({ code: 'ENTRY_TAKEN' });
    // An entry that is not there.
    await expect(
      applyReviewAction(deps, { action: 'link', transactionIds: ['pix-b'], entries: [{ month: '2026-10', entryId: 'nada' }] }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('a salary that repeats is already in a month nobody wrote in: the deposit confers with it', async () => {
    const { repo, banks, deps } = await newPerson();
    await repo.saveIncome('2026-09', { id: 'sal', source: 'Salário', amount: 3000, date: '2026-09-15', repeatId: 'sal' });
    // Marking it in a month long over opens today's month: here, October is still untouched.
    await repo.deleteMonth('2026-10');
    await banks.upsertTransactions([
      tx({ transactionId: 'deposito', type: 'CREDIT', amount: 3000, date: '2026-10-15', description: 'SALARIO' }),
    ]);
    const review = await check(deps);
    expect(await repo.getMonth('2026-10')).toBeUndefined();
    expect(review.incomes.missing).toEqual([]);
    expect(review.incomes.matched).toHaveLength(1);
  });

  it('a Pix for a "Reembolso" already marked as received: confers, or asks, and the list offers it', async () => {
    const { repo, banks, deps } = await newPerson();
    await repo.saveSettings({ ...(await repo.getSettings()), modules: { expenses: true, reimbursable: true } });
    const owe = (id: string, description: string, amount: number) =>
      repo.saveExpense('2026-10', { id, categoryKind: 'reimbursable', description, amount, date: '2026-10-10' });
    await owe('joao', 'Jogo — João', 100);
    await owe('pedro', 'Jogo — Pedro', 80);
    await owe('aberto', 'Cinema — Ana', 30);
    // The friends paid and the person marked it right away, before the bank told.
    await repo.setReimbursed('2026-10', 'joao', '2026-10-15T12:00:00.000Z');
    await repo.setReimbursed('2026-10', 'pedro', '2026-10-15T12:00:00.000Z');
    await banks.upsertTransactions([
      tx({ transactionId: 'pix-jogo-joao', type: 'CREDIT', amount: 100, date: '2026-10-15', paymentMethod: 'PIX' }),
      tx({ transactionId: 'pix-jogo-pedro', type: 'CREDIT', amount: 78, date: '2026-10-17', paymentMethod: 'PIX' }),
    ]);

    const review = await check(deps);
    // The same amount, marked the same day, the only one: confers with no tap.
    expect(review.incomes.matched).toEqual([
      expect.objectContaining({ key: 'pix-jogo-joao', match: { kind: 'received', entry: expect.objectContaining({ entryId: 'joao' }) } }),
    ]);
    // Two reais off and two days later: asked ("É sim" ties them).
    const [pedro] = review.incomes.missing;
    expect(pedro).toMatchObject({ key: 'pix-jogo-pedro', received: { entryId: 'pedro', amount: 80 } });
    await applyReviewAction(deps, { action: 'link', transactionIds: ['pix-jogo-pedro'], entries: [pedro.received!] });
    expect((await check(deps)).incomes.missing).toEqual([]);

    // "Procurar nas rendas" offers the "Reembolso", open and received.
    expect(
      review.entries.incomes.map((entry) => [entry.id, entry.kind, entry.reimbursable]).sort(),
    ).toEqual([
      ['aberto', 'expense', 'open'],
      ['joao', 'expense', 'received'],
      ['pedro', 'expense', 'received'],
    ]);
  });

  it('a pair across the turn of the month is the same in both months', async () => {
    const { repo, banks, deps } = await newPerson();
    const topicId = (await repo.getSettings()).topics[0].id;
    await repo.saveExpense('2026-10', { id: 'pizza', categoryKind: 'topic', topicId, description: 'Pizza', amount: 60, date: '2026-10-01' });
    await banks.upsertTransactions([tx({ transactionId: 'pix-30', amount: -60, date: '2026-09-30' })]);

    // The Pix of 30/09 is September's, and pairs with the pizza entered on 01/10.
    const september = await check(deps, '2026-09');
    expect(september.expenses.matched.map((item) => [item.key, item.match?.kind])).toEqual([['pix-30', 'pair']]);
    expect(Object.values((await check(deps)).expenses).flat()).toEqual([]);

    // A second Pix of 60 on 01/10 makes both unsure, whichever month is looked at.
    await banks.upsertTransactions([tx({ transactionId: 'pix-01', amount: -60, date: '2026-10-01' })]);
    expect((await check(deps, '2026-09')).expenses.matched).toEqual([]);
    expect((await check(deps)).expenses.matched).toEqual([]);
  });

  it('shows this month and the one before; older months and next month are refused', async () => {
    const { deps } = await newPerson();
    await expect(check(deps, '2026-09')).resolves.toMatchObject({ month: '2026-09' });
    await expect(check(deps, '2026-08')).rejects.toMatchObject({ code: 'MONTH_OUT_OF_RANGE' });
    await expect(check(deps, '2026-11')).rejects.toMatchObject({ code: 'MONTH_OUT_OF_RANGE' });
    // On the 1st of January, December is the month before.
    await expect(buildReview(deps, { today: '2027-01-01', month: '2026-12' })).resolves.toMatchObject({
      months: ['2026-12', '2027-01'],
    });
  });

  it('each way banks send the instalments gives the instalment of the month', async () => {
    const { banks, deps } = await newPerson();
    // As the dev database has them: one a month, dated on the bill (Nubank)…
    const nubank = [
      ['2026-06-12', 1, 87.29],
      ['2026-07-02', 2, 87.23],
      ['2026-08-02', 3, 87.23],
      ['2026-09-02', 4, 87.23],
      ['2026-10-02', 5, 87.23],
    ].map(([date, number, amount]) =>
      tx({
        transactionId: `nu-${number}`,
        accountId: 'cartao',
        description: 'Escolas Padre Anchieta',
        date: date as string,
        amount: amount as number,
        purchaseDate: '2026-06-12',
        installmentNumber: number as number,
        totalInstallments: 10,
      }),
    );
    // …or all at once, dated the day after the purchase (BTG), as far as the bank sent them.
    const btg = [1, 2, 3, 4, 5].map((number) =>
      tx({
        transactionId: `btg-${number}`,
        accountId: 'cartao',
        description: 'Unianchieta',
        date: number === 1 ? '2026-05-10' : '2026-05-11',
        amount: number === 1 ? 87.29 : 87.23,
        purchaseDate: '2026-05-10',
        installmentNumber: number,
        totalInstallments: 10,
      }),
    );
    await banks.upsertTransactions([...nubank, ...btg]);

    const line = (review: BankReview, key: string) => review.expenses.missing.find((item) => item.key === key)!;
    const october = await check(deps);
    expect(line(october, 'nu-1')).toMatchObject({ date: '2026-10-02', amount: 87.23, installments: { number: 5 } });
    // The 6th never came (the date says May for all of them): it is October's all the same.
    expect(line(october, 'btg-1')).toMatchObject({ date: '2026-10-10', amount: 87.23, installments: { number: 6 } });
    const september = await check(deps, '2026-09');
    expect(line(september, 'nu-1')).toMatchObject({ date: '2026-09-02', installments: { number: 4 } });
    expect(line(september, 'btg-1')).toMatchObject({ date: '2026-09-10', installments: { number: 5 } });
    // One line per purchase, whatever month.
    expect(october.expenses.missing).toHaveLength(2);
  });

  it('a split purchase becomes a plan, and then confers by the count of the Capital', async () => {
    const { wallet, banks, deps, repo } = await newPerson();
    await banks.linkCard('cartao', 'nubank');
    // Bought in September; the bank sends the 2nd instalment on October's bill.
    const instalment = (number: number, date: string) =>
      tx({
        transactionId: `curso-${number}`,
        accountId: 'cartao',
        description: `CURSO 0${number}/03`,
        amount: 100,
        date,
        purchaseDate: '2026-09-15',
        installmentNumber: number,
        totalInstallments: 3,
      });
    await banks.upsertTransactions([instalment(1, '2026-09-15'), instalment(2, '2026-10-02')]);
    const [item] = (await check(deps)).expenses.missing;
    expect(item.installments).toMatchObject({ number: 2, count: 3 });
    expect(item.transactionIds.sort()).toEqual(['curso-1', 'curso-2']);

    const settings = await repo.getSettings();
    const plan: InstallmentPlan = {
      id: randomUUID(),
      name: 'Curso',
      categoryKind: 'topic',
      topicId: settings.topics[0].id,
      // On this card the purchase of 15/09 is first charged on 10/10.
      firstDebitDate: '2026-10-10',
      purchaseDate: item.installments!.purchaseDate,
      count: 3,
      totalAmount: item.installments!.total,
      accounting: 'upfront',
      cardId: 'nubank',
    };
    await applyReviewAction(deps, { action: 'plan', transactionIds: item.transactionIds, plan });
    expect((await wallet.listInstallments()).map((saved) => saved.id)).toEqual([plan.id]);

    // In the Capital its first charge is October's: "✓" with the Capital's number, and nothing in
    // September, where the Capital has no charge of it.
    const october = await check(deps);
    expect(october.expenses.missing).toEqual([]);
    expect(october.expenses.matched).toEqual([
      expect.objectContaining({
        key: 'curso-1',
        date: '2026-10-10',
        installments: expect.objectContaining({ number: 1 }),
        match: { kind: 'plan', planId: plan.id, description: 'Curso' },
      }),
    ]);
    expect(Object.values((await check(deps, '2026-09')).expenses).flat()).toEqual([]);

    // The 3rd instalment arrives later, undecided: still the same purchase in the Capital.
    await banks.upsertTransactions([instalment(3, '2026-11-02')]);
    expect((await check(deps)).expenses.matched.map((line) => line.match?.kind)).toEqual(['plan']);
  });

  it('a split purchase the person entered by hand confers with it, nothing stored', async () => {
    const { wallet, banks, deps, repo } = await newPerson();
    const settings = await repo.getSettings();
    await wallet.saveInstallment({
      id: 'tv',
      name: 'TV',
      categoryKind: 'topic',
      topicId: settings.topics[0].id,
      firstDebitDate: '2026-08-10',
      purchaseDate: '2026-07-20',
      count: 10,
      totalAmount: 2000,
      accounting: 'installment',
      cardId: 'nubank',
    });
    await banks.upsertTransactions([
      tx({
        transactionId: 'tv-4',
        accountId: 'cartao',
        description: 'MAGAZINE 04/10',
        amount: 200,
        date: '2026-10-02',
        purchaseDate: '2026-07-20',
        installmentNumber: 4,
        totalInstallments: 10,
      }),
    ]);
    const [line] = (await check(deps)).expenses.matched;
    expect(line).toMatchObject({ installments: { number: 3 }, match: { kind: 'plan', planId: 'tv' } });
    expect(await outcomeOf('tv-4')).toEqual({ outcome: null, entryId: null });
  });

  it('what the person ignored goes to Ignorados, with its reason when the app had one', async () => {
    const { banks, deps } = await newPerson();
    await banks.upsertTransactions([
      tx({ transactionId: 'taxa', amount: -9.9, description: 'TARIFA' }),
      tx({ transactionId: 'fatura', amount: -500, category: 'Credit card payment' }),
    ]);
    await applyReviewAction(deps, { action: 'ignore', transactionIds: ['taxa'] });
    await applyReviewAction(deps, { action: 'ignore', transactionIds: ['fatura'] });
    const review = await check(deps);
    expect(review.expenses.ignored.map((item) => [item.key, item.leftOut?.reason ?? null])).toEqual([
      ['fatura', 'bill_payment'],
      ['taxa', null],
    ]);
    expect(review.expenses.missing).toEqual([]);
    expect(review.expenses.leftOut).toEqual([]);

    // "Voltar para conferir": back where it was, the bill payment to Deixados de fora.
    await applyReviewAction(deps, { action: 'restore', transactionIds: ['taxa'] });
    await applyReviewAction(deps, { action: 'restore', transactionIds: ['fatura'] });
    expect(await outcomeOf('taxa')).toEqual({ outcome: null, entryId: null });
    const back = await check(deps);
    expect(back.expenses.missing.map((item) => item.key)).toEqual(['taxa']);
    expect(back.expenses.leftOut.map((item) => item.key)).toEqual(['fatura']);
    expect(back.expenses.ignored).toEqual([]);
  });

  it('"Voltar para conferir" takes only what was ignored', async () => {
    const { banks, deps } = await newPerson();
    await banks.upsertTransactions([
      tx({ transactionId: 'ignorada', amount: -5 }),
      tx({ transactionId: 'aberta', amount: -6 }),
    ]);
    await applyReviewAction(deps, { action: 'ignore', transactionIds: ['ignorada'] });
    // One of them was never ignored: nothing changes.
    await expect(
      applyReviewAction(deps, { action: 'restore', transactionIds: ['ignorada', 'aberta'] }),
    ).rejects.toMatchObject({ code: 'ALREADY_REVIEWED' });
    expect(await outcomeOf('ignorada')).toEqual({ outcome: 'ignored', entryId: null });
    await expect(applyReviewAction(deps, { action: 'restore', transactionIds: ['aberta'] })).rejects.toMatchObject({
      code: 'ALREADY_REVIEWED',
    });
  });

  it('a Pix that pays back a "Reembolso" is offered as such, and marking it uses the same "Já me pagou"', async () => {
    const { repo, banks, deps } = await newPerson();
    // The "Reembolso" module on, and an open one: dinner paid for João.
    await repo.saveSettings({ ...(await repo.getSettings()), modules: { expenses: true, reimbursable: true } });
    const month = day(-3).slice(0, 7);
    await repo.saveExpense(month, {
      id: 'jantar',
      categoryKind: 'reimbursable',
      description: 'Jantar — João',
      amount: 50,
      date: day(-3),
    });
    await banks.upsertTransactions([
      tx({ transactionId: 'pix-joao', amount: 50, type: 'CREDIT', paymentMethod: 'PIX', payerName: 'JOAO SILVA' }),
    ]);

    const [item] = (await check(deps)).incomes.missing;
    expect(item).toMatchObject({
      kind: 'income',
      reimbursement: { expenseId: 'jantar', description: 'Jantar — João', amount: 50, month },
    });

    await applyReviewAction(deps, { action: 'reimbursed', transactionIds: ['pix-joao'], month, expenseId: 'jantar' });
    expect(await outcomeOf('pix-joao')).toEqual({ outcome: 'reimbursed', entryId: 'jantar' });
    expect((await repo.pendingReimbursables(month)).map((pending) => pending.expense.id)).toEqual([]);
    // Nothing else was launched: no income, the dinner is just marked as paid back.
    expect((await repo.getMonth(month))!.incomes).toEqual([]);
    // Received, the Pix confers.
    expect((await check(deps)).incomes.matched[0].match).toMatchObject({ kind: 'decided', outcome: 'reimbursed' });
  });

  it('a "Reembolso" takes both its purchase and its payback: one bank line out, one in', async () => {
    const { repo, banks, deps } = await newPerson();
    await repo.saveSettings({ ...(await repo.getSettings()), modules: { expenses: true, reimbursable: true } });
    await banks.upsertTransactions([
      // Dinner paid for João by Pix, and his Pix back two days later.
      tx({ transactionId: 'pix-jantar', amount: -100, date: '2026-10-10', paymentMethod: 'PIX', description: 'RESTAURANTE' }),
      tx({ transactionId: 'pix-volta', type: 'CREDIT', amount: 100, date: '2026-10-12', paymentMethod: 'PIX', payerName: 'JOAO SILVA' }),
    ]);
    // "Conferir gasto": the purchase becomes the "Reembolso".
    await applyReviewAction(deps, {
      action: 'expense',
      transactionIds: ['pix-jantar'],
      month: '2026-10',
      expense: { id: 'jantar', categoryKind: 'reimbursable', description: 'Jantar — João', amount: 100, date: '2026-10-10' },
    });

    const review = await check(deps);
    // Tied to the purchase, it is still the payback's: offered on the Pix in…
    expect(review.incomes.missing).toEqual([
      expect.objectContaining({ key: 'pix-volta', reimbursement: expect.objectContaining({ expenseId: 'jantar', amount: 100 }) }),
    ]);
    // …and free in "Procurar nas rendas", while "Procurar nos gastos" shows it tied to the purchase.
    expect(review.entries.incomes.find((entry) => entry.id === 'jantar')).toMatchObject({ reimbursable: 'open', tied: null });
    expect(review.entries.expenses.find((entry) => entry.id === 'jantar')?.tied).toMatchObject({ date: '2026-10-10' });

    await applyReviewAction(deps, { action: 'reimbursed', transactionIds: ['pix-volta'], month: '2026-10', expenseId: 'jantar' });
    const after = await check(deps);
    expect(after.expenses.missing).toEqual([]);
    expect(after.incomes.missing).toEqual([]);
    expect(after.incomes.matched[0]).toMatchObject({ key: 'pix-volta', match: { kind: 'decided', outcome: 'reimbursed' } });
    expect((await repo.getMonth('2026-10'))!.incomes).toEqual([]);
  });

  it('the other way round: the payback first, then the purchase still pairs with the "Reembolso"', async () => {
    const { repo, banks, deps } = await newPerson();
    await repo.saveSettings({ ...(await repo.getSettings()), modules: { expenses: true, reimbursable: true } });
    await repo.saveExpense('2026-10', { id: 'show', categoryKind: 'reimbursable', description: 'Show — Ana', amount: 80, date: '2026-10-05' });
    await banks.upsertTransactions([
      tx({ transactionId: 'pix-ana', type: 'CREDIT', amount: 80, date: '2026-10-07', paymentMethod: 'PIX', payerName: 'ANA LIMA' }),
    ]);
    await applyReviewAction(deps, { action: 'reimbursed', transactionIds: ['pix-ana'], month: '2026-10', expenseId: 'show' });
    // The purchase only arrives later (another bank, a slower sync): the same amount, the next day.
    await banks.upsertTransactions([tx({ transactionId: 'ingresso', amount: -80, date: '2026-10-06', description: 'TICKETS' })]);

    const review = await check(deps);
    expect(review.expenses.matched).toEqual([
      expect.objectContaining({ key: 'ingresso', match: expect.objectContaining({ kind: 'pair', entryId: 'show' }) }),
    ]);
  });

  it('by hand too: a "Reembolso" tied to its purchase takes a Pix in, but never a second line of a side', async () => {
    const { repo, banks, deps } = await newPerson();
    await repo.saveSettings({ ...(await repo.getSettings()), modules: { expenses: true, reimbursable: true } });
    await repo.saveExpense('2026-10', { id: 'viagem', categoryKind: 'reimbursable', description: 'Viagem — Bia', amount: 300, date: '2026-10-03' });
    await banks.upsertTransactions([
      tx({ transactionId: 'passagem', amount: -300, date: '2026-10-03' }),
      tx({ transactionId: 'outra-compra', amount: -300, date: '2026-10-04' }),
      // Bia paid in two Pix: neither is close enough to be suggested.
      tx({ transactionId: 'bia-1', type: 'CREDIT', amount: 150, date: '2026-10-08', paymentMethod: 'PIX' }),
      tx({ transactionId: 'bia-2', type: 'CREDIT', amount: 150, date: '2026-10-09', paymentMethod: 'PIX' }),
    ]);
    const viagem = [{ month: '2026-10', entryId: 'viagem' }];
    await applyReviewAction(deps, { action: 'link', transactionIds: ['passagem'], entries: viagem });
    // Money in: free.
    await applyReviewAction(deps, { action: 'link', transactionIds: ['bia-1'], entries: viagem });
    // A second line of a side it already has: refused, out and in.
    await expect(applyReviewAction(deps, { action: 'link', transactionIds: ['outra-compra'], entries: viagem })).rejects.toMatchObject({
      code: 'ENTRY_TAKEN',
    });
    await expect(applyReviewAction(deps, { action: 'link', transactionIds: ['bia-2'], entries: viagem })).rejects.toMatchObject({
      code: 'ENTRY_TAKEN',
    });
    const review = await check(deps);
    expect(review.expenses.matched.map((item) => item.key)).toEqual(['passagem']);
    expect(review.incomes.matched.map((item) => item.key)).toEqual(['bia-1']);
  });

  it('a Pix a little off settles a "Reembolso": the rest becomes income, what was missing Imprevistos', async () => {
    const { repo, banks, deps } = await newPerson();
    await repo.saveSettings({ ...(await repo.getSettings()), modules: { expenses: true, reimbursable: true } });
    const month = day(-3).slice(0, 7);
    const owe = (id: string, description: string, amount: number) =>
      repo.saveExpense(month, { id, categoryKind: 'reimbursable', description, amount, date: day(-3) });
    await owe('jantar', 'Jantar — João', 35.67);
    await owe('cinema', 'Cinema — Maria', 52.4);
    await banks.upsertTransactions([
      tx({ transactionId: 'pix-36', amount: 36, type: 'CREDIT', paymentMethod: 'PIX', payerDocument: '***111***' }),
      tx({ transactionId: 'pix-50', amount: 50, type: 'CREDIT', paymentMethod: 'PIX', payerDocument: '***222***' }),
    ]);

    const review = await check(deps);
    const byId = (id: string) => review.incomes.missing.find((item) => item.transactionIds[0] === id)!;
    expect(byId('pix-36').reimbursement).toMatchObject({ expenseId: 'jantar', difference: 0.33, others: [] });
    expect(byId('pix-50').reimbursement).toMatchObject({ expenseId: 'cinema', difference: -2.4 });

    await applyReviewAction(deps, { action: 'reimbursed', transactionIds: ['pix-36'], month, expenseId: 'jantar' });
    await applyReviewAction(deps, { action: 'reimbursed', transactionIds: ['pix-50'], month, expenseId: 'cinema' });
    expect((await repo.pendingReimbursables(month)).map((pending) => pending.expense.id)).toEqual([]);
    const pixMonth = day(-1).slice(0, 7);
    const data = (await repo.getMonth(pixMonth))!;
    expect(data.incomes).toEqual([
      expect.objectContaining({ source: 'Devolução a mais: Jantar — João', amount: 0.33, date: day(-1) }),
    ]);
    expect(data.expenses.filter((expense) => expense.categoryKind === 'unforeseen')).toEqual([
      expect.objectContaining({ description: 'Faltou na devolução: Cinema — Maria', amount: 2.4, date: day(-1) }),
    ]);

    // Next time the same CPF sends a Pix, the "Reembolso" that speaks of João comes first.
    await owe('uber-maria', 'Uber — Maria', 20);
    await owe('uber-joao', 'Uber — João', 21);
    await banks.upsertTransactions([
      tx({ transactionId: 'pix-20', amount: 20, type: 'CREDIT', paymentMethod: 'PIX', payerDocument: '***111***' }),
    ]);
    const [again] = (await check(deps)).incomes.missing;
    expect(again.reimbursement).toMatchObject({
      expenseId: 'uber-joao',
      difference: -1,
      others: [expect.objectContaining({ expenseId: 'uber-maria', difference: 0 })],
    });
  });

  it('a Pix says who it came from, by the name another bank told for the CPF, and finds the "Reembolso"', async () => {
    const { repo, banks, deps } = await newPerson();
    await repo.saveSettings({ ...(await repo.getSettings()), modules: { expenses: true, reimbursable: true } });
    const owe = (id: string, description: string, date: string) =>
      repo.saveExpense(date.slice(0, 7), { id, categoryKind: 'reimbursable', description, amount: 30, date });
    await owe('uber-ana', 'Uber — Ana', '2026-10-03');
    // Spent after the Pix: it can't be what the Pix paid back.
    await owe('cinema', 'Cinema', '2026-10-12');
    const own = { receiverDocument: '526.496.198-05' };
    await banks.upsertTransactions([
      // Last month, a bank that names the person.
      tx({
        transactionId: 'nu-ana',
        type: 'CREDIT',
        amount: 12,
        date: '2026-09-05',
        description: 'Transferência Recebida',
        descriptionRaw: 'Transferência Recebida|ANA LIMA SOUZA',
        paymentMethod: 'PIX',
        payerDocument: '248.795.238-52',
        ...own,
      }),
      // This month, a bank that sends only the CPF.
      tx({
        transactionId: 'btg-ana',
        type: 'CREDIT',
        amount: 31,
        date: '2026-10-08',
        description: 'Pix',
        paymentMethod: 'PIX',
        payerDocument: '248.795.238-52',
        ...own,
      }),
      // Money between the person's own accounts, same CPF on both sides: never asked about.
      tx({
        transactionId: 'minha',
        type: 'CREDIT',
        amount: 30,
        date: '2026-10-09',
        description: 'Pix',
        category: 'Transfer - PIX',
        paymentMethod: 'PIX',
        payerDocument: '526.496.198-05',
        ...own,
      }),
    ]);

    const review = await check(deps);
    expect(review.incomes.missing).toEqual([
      expect.objectContaining({
        key: 'btg-ana',
        counterpart: 'Ana Souza',
        payer: 'Ana Lima Souza',
        reimbursement: expect.objectContaining({ expenseId: 'uber-ana', difference: 1, others: [] }),
      }),
    ]);
    expect(review.incomes.leftOut).toEqual([
      expect.objectContaining({ key: 'minha', reimbursement: null, leftOut: expect.objectContaining({ reason: 'own_transfer' }) }),
    ]);
  });

  it('refuses a "Reembolso" too far from the Pix, and launches nothing', async () => {
    const { repo, banks, deps } = await newPerson();
    await repo.saveSettings({ ...(await repo.getSettings()), modules: { expenses: true, reimbursable: true } });
    const month = day(-3).slice(0, 7);
    await repo.saveExpense(month, { id: 'viagem', categoryKind: 'reimbursable', description: 'Viagem', amount: 300, date: day(-3) });
    await banks.upsertTransactions([tx({ transactionId: 'pix-10', amount: 10, type: 'CREDIT', paymentMethod: 'PIX' })]);
    await expect(
      applyReviewAction(deps, { action: 'reimbursed', transactionIds: ['pix-10'], month, expenseId: 'viagem' }),
    ).rejects.toMatchObject({ code: 'TOO_FAR' });
    expect(await outcomeOf('pix-10')).toEqual({ outcome: null, entryId: null });
    expect((await repo.pendingReimbursables(month)).map((pending) => pending.expense.id)).toEqual(['viagem']);
  });

  it('"Foi um reembolso" creates the purchase already received, and the bank\'s purchase confers with it', async () => {
    const { repo, banks, deps } = await newPerson();
    await repo.saveSettings({ ...(await repo.getSettings()), modules: { expenses: true, reimbursable: true } });
    await banks.upsertTransactions([
      tx({ transactionId: 'pix-vini', amount: 16.11, type: 'CREDIT', paymentMethod: 'PIX', payerName: 'VINICIUS RODRIGUES' }),
      tx({ transactionId: 'lanche', accountId: 'cartao', amount: 16.11, date: day(-6), description: 'LANCHE' }),
    ]);
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${TODAY}T15:00:00Z`) });
    try {
      await applyReviewAction(deps, {
        action: 'payback',
        transactionIds: ['pix-vini'],
        expense: { id: 'compra-vini', categoryKind: 'reimbursable', description: 'Compra para Vinícius', amount: 16.11, date: day(-6) },
      });
    } finally {
      vi.useRealTimers();
    }
    expect(await outcomeOf('pix-vini')).toEqual({ outcome: 'reimbursed', entryId: 'compra-vini' });
    expect(await repo.pendingReimbursables('2026-10')).toEqual([]);
    const data = (await repo.getMonth('2026-10'))!;
    expect(data.incomes).toEqual([]);
    expect(data.expenses).toEqual([expect.objectContaining({ id: 'compra-vini', categoryKind: 'reimbursable', amount: 16.11 })]);
    const review = await check(deps);
    expect(review.incomes.matched[0]).toMatchObject({ key: 'pix-vini', match: { kind: 'decided', outcome: 'reimbursed' } });
    expect(review.expenses.matched[0]).toMatchObject({ key: 'lanche', match: { kind: 'pair', entryId: 'compra-vini' } });
  });

  it('"Foi um reembolso" of a purchase in a closed month goes there; what is refused leaves nothing', async () => {
    const { repo, banks, deps } = await newPerson();
    await repo.saveSettings({ ...(await repo.getSettings()), modules: { expenses: true, reimbursable: true } });
    await repo.saveExpense('2026-09', { id: 'outro', categoryKind: 'unforeseen', description: 'X', amount: 5, date: '2026-09-10' });
    await repo.closeMonth('2026-09');
    await banks.upsertTransactions([
      tx({ transactionId: 'pix-set', amount: 40, type: 'CREDIT', paymentMethod: 'PIX' }),
      tx({ transactionId: 'saida', amount: -40 }),
    ]);
    const expense = { id: 'show', categoryKind: 'reimbursable' as const, description: 'Show', amount: 40, date: '2026-09-20' };
    const payback = (transactionId: string, changes = {}) =>
      applyReviewAction(deps, { action: 'payback', transactionIds: [transactionId], expense: { ...expense, ...changes } });
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${TODAY}T15:00:00Z`) });
    try {
      await expect(payback('pix-set', { categoryKind: 'unforeseen' })).rejects.toMatchObject({ code: 'NOT_REIMBURSABLE' });
      await expect(payback('saida')).rejects.toMatchObject({ code: 'NOT_MONEY_IN' });
    } finally {
      vi.useRealTimers();
    }
    // Real clock here: taking the entry back compares with the database's own `created_at`.
    await expect(payback('pix-set', { amount: 400 })).rejects.toMatchObject({ code: 'TOO_FAR' });
    expect((await repo.getMonth('2026-09'))!.expenses.map((entry) => entry.id)).toEqual(['outro']);
    expect(await outcomeOf('pix-set')).toEqual({ outcome: null, entryId: null });

    vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${TODAY}T15:00:00Z`) });
    try {
      await payback('pix-set');
    } finally {
      vi.useRealTimers();
    }
    expect((await repo.getMonth('2026-09'))!.expenses.map((entry) => entry.id).sort()).toEqual(['outro', 'show']);
    expect(await outcomeOf('pix-set')).toEqual({ outcome: 'reimbursed', entryId: 'show' });
  });

  it('one card purchase for two people: each Pix takes its part, and the bank\'s purchase still confers', async () => {
    const { repo, banks, deps } = await newPerson();
    const settings = await repo.getSettings();
    await repo.saveSettings({ ...settings, modules: { expenses: true, reimbursable: true } });
    const month = '2026-10';
    const launch = (id: string, date: string) =>
      repo.saveExpense(month, {
        id,
        categoryKind: 'topic',
        topicId: settings.topics[0].id,
        description: 'Mercado',
        amount: 40,
        date,
        singleInstallmentCard: true,
        cardId: 'nubank',
      });
    await launch('mercado', '2026-10-15');
    await banks.upsertTransactions([
      tx({ transactionId: 'compra', accountId: 'cartao', amount: 40, date: '2026-10-15' }),
      tx({ transactionId: 'pix-amigo', amount: 16.11, type: 'CREDIT', paymentMethod: 'PIX', date: '2026-10-16' }),
      tx({ transactionId: 'pix-mae', amount: 23.89, type: 'CREDIT', paymentMethod: 'PIX', date: '2026-10-17' }),
      tx({ transactionId: 'pix-grande', amount: 99, type: 'CREDIT', paymentMethod: 'PIX', date: '2026-10-17' }),
    ]);
    await applyReviewAction(deps, { action: 'link', transactionIds: ['compra'], entries: [{ month, entryId: 'mercado' }] });
    expect((await check(deps)).entries.purchases.map((entry) => entry.id)).toEqual(['mercado']);
    const from = (transactionId: string) =>
      applyReviewAction(deps, { action: 'paybackFrom', transactionIds: [transactionId], month, entryId: 'mercado', description: 'Mercado — Amigo' });

    await expect(from('pix-grande')).rejects.toMatchObject({ code: 'TOO_FAR' });
    expect(await outcomeOf('pix-grande')).toEqual({ outcome: null, entryId: null });

    await from('pix-amigo');
    const split = (await repo.getMonth(month))!.expenses;
    expect(split).toHaveLength(2);
    expect(split.find((entry) => entry.id === 'mercado')).toMatchObject({ amount: 23.89, categoryKind: 'topic' });
    expect(split.find((entry) => entry.id !== 'mercado')).toMatchObject({
      amount: 16.11,
      categoryKind: 'reimbursable',
      description: 'Mercado — Amigo',
      date: '2026-10-15',
      cardId: 'nubank',
      reimbursedAt: expect.any(String),
    });
    expect((await check(deps)).expenses.matched.map((item) => item.key)).toEqual(['compra']);

    // The mother's Pix is the whole of what was left: that entry becomes the "Reembolso".
    await from('pix-mae');
    const both = (await repo.getMonth(month))!;
    expect(both.expenses.map((entry) => entry.categoryKind)).toEqual(['reimbursable', 'reimbursable']);
    expect(both.expenses.reduce((sum, entry) => sum + entry.amount, 0)).toBeCloseTo(40, 2);
    expect(both.incomes).toEqual([]);
    expect(await repo.pendingReimbursables(month)).toEqual([]);
    const review = await check(deps);
    expect(review.expenses.matched.map((item) => item.key)).toEqual(['compra']);
    expect(review.incomes.matched.map((item) => item.key).sort()).toEqual(['pix-amigo', 'pix-mae']);
  });

  it('"Recebi parte" marked by hand, then the Pix of that amount: recognised, and asked when it comes days later', async () => {
    const { repo, banks, deps } = await newPerson();
    await repo.saveSettings({ ...(await repo.getSettings()), modules: { expenses: true, reimbursable: true } });
    const month = '2026-10';
    const owe = (id: string, amount: number) =>
      repo.saveExpense(month, { id, categoryKind: 'reimbursable', description: id, amount, date: '2026-10-05' });
    await owe('Fazendinha', 21.9);
    await owe('Irmãos', 117.47);
    await repo.splitReimbursed(month, 'Fazendinha', { id: 'parte-10', amount: 10, reimbursedAt: '2026-10-15T15:00:00.000Z' });
    await repo.splitReimbursed(month, 'Irmãos', { id: 'parte-60', amount: 60, reimbursedAt: '2026-10-15T15:00:00.000Z' });
    await banks.upsertTransactions([
      tx({ transactionId: 'pix-10', amount: 10, type: 'CREDIT', paymentMethod: 'PIX', date: '2026-10-15' }),
      tx({ transactionId: 'pix-60', amount: 60, type: 'CREDIT', paymentMethod: 'PIX', date: '2026-10-18' }),
    ]);

    const review = await check(deps);
    // The same day and to the cent: it confers by itself ("Não é este" undoes it).
    expect(review.incomes.matched).toEqual([
      expect.objectContaining({ key: 'pix-10', match: { kind: 'received', entry: expect.objectContaining({ entryId: 'parte-10' }) } }),
    ]);
    // Days later: "É a devolução de…, que você já marcou como recebido?".
    expect(review.incomes.missing).toEqual([
      expect.objectContaining({ key: 'pix-60', received: expect.objectContaining({ entryId: 'parte-60', amount: 60 }) }),
    ]);
    await applyReviewAction(deps, { action: 'link', transactionIds: ['pix-60'], entries: [{ month, entryId: 'parte-60' }] });
    const after = await check(deps);
    expect(after.incomes.missing).toEqual([]);
    expect((await repo.getMonth(month))!.incomes).toEqual([]);
    expect((await repo.pendingReimbursables(month)).map(({ expense }) => expense.amount).sort((a, b) => a - b)).toEqual([11.9, 57.47]);
  });

  it('a launch that fails gives the transaction back to the list', async () => {
    const { repo, banks, deps } = await newPerson();
    await banks.upsertTransactions([tx({ transactionId: 'fechado', amount: -20, date: day(-1) })]);
    const month = day(-1).slice(0, 7);
    await repo.closeMonth(month);
    const settings = await repo.getSettings();
    await expect(
      applyReviewAction(deps, {
        action: 'expense',
        transactionIds: ['fechado'],
        month,
        expense: {
          id: randomUUID(),
          categoryKind: 'topic',
          topicId: settings.topics[0].id,
          description: 'X',
          amount: 20,
          date: day(-1),
        },
      }),
    ).rejects.toThrow();
    expect(await outcomeOf('fechado')).toEqual({ outcome: null, entryId: null });

    await applyReviewAction(deps, { action: 'ignore', transactionIds: ['fechado'] });
    expect(await outcomeOf('fechado')).toEqual({ outcome: 'ignored', entryId: null });
  });
});

describe('the cards: what the bank card has that the Capital does not', () => {
  /** A person with the Cartão on, two cards, and the bank card tied to "nubank" (or not, or "Não informar"). */
  async function withCards(link: 'nubank' | 'none' | 'unlinked' = 'nubank') {
    const person = await newPerson();
    await person.repo.saveSettings({
      ...(await person.repo.getSettings()),
      modules: { expenses: true, card: true },
    });
    await person.wallet.saveCard({
      id: 'amazon',
      name: 'Amazon',
      dueDay: 5,
      dueMonth: 'next',
      notifyEnabled: false,
      notifyBeforeDays: 0,
      isDefault: false,
      order: 1,
    });
    if (link !== 'unlinked') await person.banks.linkCard('cartao', link === 'nubank' ? 'nubank' : null);
    const topicId = (await person.repo.getSettings()).topics[0].id;
    const spent = (id: string, amount: number, date: string, card: { cardId?: string; singleInstallmentCard?: boolean } = {}) =>
      person.repo.saveExpense(date.slice(0, 7), { id, categoryKind: 'topic', topicId, description: id, amount, date, ...card });
    return { ...person, spent };
  }
  const purchase = (id: string, amount: number, date: string) =>
    tx({ transactionId: id, accountId: 'cartao', amount, description: id.toUpperCase(), date });

  it('a purchase entered by Pix/débito is "fora do cartão", and "Pôr no Nubank" moves it by the form\'s save', async () => {
    const { repo, banks, deps, spent } = await withCards();
    await spent('padaria', 23.4, '2026-10-12');
    await banks.upsertTransactions([purchase('padaria-1', 23.4, '2026-10-12')]);

    const [line] = (await check(deps)).expenses.missing;
    expect(line.misplaced).toMatchObject({
      entry: 'expense',
      month: '2026-10',
      entryId: 'padaria',
      where: 'account',
      cardId: 'nubank',
      tied: false,
    });
    const counted = await reviewCounts(deps, { today: TODAY });
    expect(counted.cards).toEqual({ nubank: { missing: 1, matched: 0 } });
    // The Capital card tied to a bank card is told apart from the ones nothing checks.
    expect(counted.linked).toEqual(['nubank']);

    await applyReviewAction(deps, {
      action: 'card',
      transactionIds: line.transactionIds,
      entry: 'expense',
      month: '2026-10',
      entryId: 'padaria',
      cardId: 'nubank',
    });
    const saved = (await repo.getMonth('2026-10'))!.expenses.find((expense) => expense.id === 'padaria');
    expect(saved).toMatchObject({ cardId: 'nubank', singleInstallmentCard: true, amount: 23.4 });
    expect(await outcomeOf('padaria-1')).toEqual({ outcome: 'linked', entryId: 'padaria' });
    const after = await check(deps);
    expect(after.expenses.missing).toEqual([]);
    expect(after.expenses.matched.map((item) => item.key)).toEqual(['padaria-1']);
    expect((await reviewCounts(deps, { today: TODAY })).cards).toEqual({ nubank: { missing: 0, matched: 1 } });
  });

  it('a purchase on another card says which, and a closed month refuses to move it', async () => {
    const { repo, banks, deps, spent } = await withCards();
    await spent('livro', 59.9, '2026-09-20', { cardId: 'amazon', singleInstallmentCard: true });
    await banks.upsertTransactions([purchase('livro-1', 59.9, '2026-09-21')]);

    const [line] = (await check(deps, '2026-09')).expenses.missing;
    expect(line.misplaced).toMatchObject({ where: 'otherCard', otherCardId: 'amazon', cardId: 'nubank' });

    await repo.closeMonth('2026-09');
    await expect(
      applyReviewAction(deps, {
        action: 'card',
        transactionIds: line.transactionIds,
        entry: 'expense',
        month: '2026-09',
        entryId: 'livro',
        cardId: 'nubank',
      }),
    ).rejects.toThrow();
    expect((await repo.getMonth('2026-09'))!.expenses[0]).toMatchObject({ cardId: 'amazon' });
    expect(await outcomeOf('livro-1')).toEqual({ outcome: null, entryId: null });
  });

  it('on the right card it confers; a purchase with nothing alike is missing, with the card for "Lançar"', async () => {
    const { banks, deps, spent } = await withCards();
    await spent('cinema', 40, '2026-10-10', { cardId: 'nubank', singleInstallmentCard: true });
    await banks.upsertTransactions([purchase('cinema-1', 40, '2026-10-10'), purchase('nova', 12, '2026-10-11')]);
    const review = await check(deps);
    expect(review.expenses.matched.map((item) => [item.key, item.match?.kind])).toEqual([['cinema-1', 'pair']]);
    expect(review.expenses.missing).toEqual([
      expect.objectContaining({ key: 'nova', cardId: 'nubank', misplaced: null, upfront: null }),
    ]);
  });

  it('a split purchase entered "à vista" says so, and "Trocar por parcelado" puts the plan in its place', async () => {
    const { repo, wallet, banks, deps, spent } = await withCards();
    await spent('notebook', 872.3, '2026-09-13', { cardId: 'nubank', singleInstallmentCard: true });
    await banks.upsertTransactions(
      [1, 2].map((number) =>
        tx({
          transactionId: `note-${number}`,
          accountId: 'cartao',
          description: 'LOJA NOTE',
          amount: 87.23,
          date: number === 1 ? '2026-09-13' : '2026-10-02',
          purchaseDate: '2026-09-13',
          installmentNumber: number,
          totalInstallments: 10,
        }),
      ),
    );
    const [line] = (await check(deps)).expenses.missing;
    expect(line).toMatchObject({
      kind: 'plan',
      installments: { number: 2, count: 10 },
      upfront: { month: '2026-09', entryId: 'notebook', amount: 872.3, date: '2026-09-13' },
    });

    const topicId = (await repo.getSettings()).topics[0].id;
    const plan: InstallmentPlan = {
      id: 'plano-note',
      name: 'Notebook',
      categoryKind: 'topic',
      topicId,
      firstDebitDate: '2026-10-10',
      purchaseDate: '2026-09-13',
      count: 10,
      totalAmount: 872.3,
      accounting: 'upfront',
      cardId: 'nubank',
    };
    await applyReviewAction(deps, {
      action: 'plan',
      transactionIds: line.transactionIds,
      plan,
      replaces: { month: '2026-09', entryId: 'notebook' },
    });
    // The "à vista" expense left, the plan came: never both, never none.
    expect((await wallet.listInstallments()).map((saved) => saved.id)).toEqual(['plano-note']);
    const september = (await repo.getMonth('2026-09'))!.expenses;
    expect(september.some((expense) => expense.id === 'notebook')).toBe(false);
    expect((await check(deps)).expenses.matched.map((item) => item.match?.kind)).toEqual(['plan']);
  });

  it('a bank card not tied yet compares with any card, and "Não informar" confers with a card not said', async () => {
    const unlinked = await withCards('unlinked');
    await unlinked.spent('pizza', 60, '2026-10-05');
    await unlinked.banks.upsertTransactions([purchase('pizza-1', 60, '2026-10-05')]);
    const open = await check(unlinked.deps);
    expect(open.expenses.matched.map((item) => item.key)).toEqual(['pizza-1']);
    expect(open.cards).toEqual([expect.objectContaining({ accountId: 'cartao', linked: false, cardId: null })]);

    const none = await withCards('none');
    await none.spent('bar', 30, '2026-10-06', { singleInstallmentCard: true });
    await none.spent('posto', 150, '2026-10-07');
    await none.banks.upsertTransactions([purchase('bar-1', 30, '2026-10-06'), purchase('posto-1', 150, '2026-10-07')]);
    const review = await check(none.deps);
    expect(review.expenses.matched.map((item) => item.key)).toEqual(['bar-1']);
    expect(review.expenses.missing).toEqual([
      expect.objectContaining({ key: 'posto-1', misplaced: expect.objectContaining({ where: 'account', cardId: null }) }),
    ]);
    await applyReviewAction(none.deps, {
      action: 'card',
      transactionIds: ['posto-1'],
      entry: 'expense',
      month: '2026-10',
      entryId: 'posto',
      cardId: null,
    });
    const posto = (await none.repo.getMonth('2026-10'))!.expenses.find((expense) => expense.id === 'posto');
    expect(posto).toMatchObject({ singleInstallmentCard: true });
    expect(posto?.cardId).toBeUndefined();
  });

  it('no answer carries a total from the bank: bill, balance or limit', async () => {
    const { banks, deps, spent } = await withCards();
    await banks.replaceAccounts('item', [
      { accountId: 'conta', kind: 'checking', name: 'Conta Nubank', balance: 4321.09, currency: 'BRL' },
      {
        accountId: 'cartao',
        kind: 'card',
        name: 'Cartão Gold',
        balance: 1987.65,
        currency: 'BRL',
        creditLimit: 8000,
        availableCredit: 6012.35,
        dueDate: '2026-11-10',
      },
    ]);
    await spent('mercado', 87.96, '2026-10-12');
    await banks.upsertTransactions([purchase('mercado-1', 87.96, '2026-10-12'), tx({ transactionId: 'pix', amount: -20 })]);
    // `cardDebts()` is not listed on purpose: that total leaves the server now, for the Cartão.
    const answers = JSON.stringify([
      await check(deps),
      await check(deps, '2026-09'),
      await reviewCounts(deps, { today: TODAY }),
      await banks.listConnections(),
    ]);
    for (const leak of ['balance', 'creditLimit', 'availableCredit', 'dueDate', '4321.09', '1987.65', '8000', '6012.35']) {
      expect(answers).not.toContain(leak);
    }
  });

  describe('cardDebts: what the bank says is owed on each Capital card', () => {
    const sortedByCard = (debts: BankCardDebt[]) =>
      [...debts].sort((a, b) => a.cardId.localeCompare(b.cardId));

    it('a bank card with a balance, tied to a Capital card, shows up with the balance and when the bank sent it', async () => {
      const { banks } = await withCards();
      const sentAt = new Date('2026-10-20T10:00:00.000Z');
      await banks.replaceAccounts('item', [
        { accountId: 'conta', kind: 'checking', name: 'Conta Nubank', balance: 4321.09, currency: 'BRL' },
        {
          accountId: 'cartao',
          kind: 'card',
          name: 'Cartão Gold',
          balance: 1987.65,
          currency: 'BRL',
          balanceAt: sentAt,
        },
      ]);

      const gold = {
        cardId: 'nubank',
        amount: 1987.65,
        updatedAt: '2026-10-20T10:00:00.000Z',
        creditLimit: null,
        dueDay: null,
        closingDay: null,
      };
      expect(await banks.cardDebts()).toEqual([gold]);

      // The read of another person, with the same card tied the same way, never comes in.
      const other = await newPerson();
      await other.banks.linkCard('cartao', 'nubank');
      expect(await banks.cardDebts()).toEqual([gold]);
      expect(await other.banks.cardDebts()).toMatchObject([{ cardId: 'nubank', amount: 300, updatedAt: null }]);
    });

    it('two bank cards tied to the same Capital card add up, as old as the oldest read; another Capital card stays apart', async () => {
      const { banks } = await withCards();
      const card = (accountId: string, balance: number | null, balanceAt: Date | null) => ({
        accountId,
        kind: 'card' as const,
        name: accountId,
        balance,
        currency: 'BRL',
        balanceAt,
      });
      const newer = new Date('2026-10-20T10:00:00.000Z');
      const older = new Date('2026-10-18T08:30:00.000Z');
      await banks.replaceAccounts('item', [
        card('cartao', 100.1, newer),
        card('cartao-2', 200.2, older),
        card('cartao-3', 50, newer),
      ]);
      await banks.linkCard('cartao-2', 'nubank');
      await banks.linkCard('cartao-3', 'amazon');

      // 100.10 + 200.20 is 300.29999999999995 in floating point: the sum is rounded to cents.
      expect(sortedByCard(await banks.cardDebts())).toMatchObject([
        { cardId: 'amazon', amount: 50, updatedAt: '2026-10-20T10:00:00.000Z' },
        { cardId: 'nubank', amount: 300.3, updatedAt: '2026-10-18T08:30:00.000Z' },
      ]);

      // A read with no date makes the sum undated, whichever of the two comes first.
      await banks.replaceAccounts('item', [card('cartao', 100.1, null), card('cartao-2', 200.2, older)]);
      expect(await banks.cardDebts()).toMatchObject([{ cardId: 'nubank', amount: 300.3, updatedAt: null }]);
      await banks.replaceAccounts('item', [card('cartao', 100.1, newer), card('cartao-2', 200.2, null)]);
      expect(await banks.cardDebts()).toMatchObject([{ cardId: 'nubank', amount: 300.3, updatedAt: null }]);
    });

    it('a bank card not tied or tied to "não informado" is not there; one with no balance is, without the amount', async () => {
      const unlinked = await withCards('unlinked');
      expect(await unlinked.banks.cardDebts()).toEqual([]);

      const none = await withCards('none');
      expect(await none.banks.cardDebts()).toEqual([]);

      // Tied, but the bank sent no balance for it; a balance of zero is still a balance.
      const noBalance = await withCards();
      await noBalance.banks.replaceAccounts('item', [
        { accountId: 'cartao', kind: 'card', name: 'Cartão Gold', balance: null, currency: 'BRL' },
        { accountId: 'cartao-2', kind: 'card', name: 'Cartão Zero', balance: 0, currency: 'BRL' },
      ]);
      await noBalance.banks.linkCard('cartao-2', 'amazon');
      // Still listed: the Cartão needs to know the card is checked by a bank.
      expect(sortedByCard(await noBalance.banks.cardDebts())).toMatchObject([
        { cardId: 'amazon', amount: 0, updatedAt: null },
        { cardId: 'nubank', amount: null, updatedAt: null },
      ]);
    });

    it('brings the limit and, from the bank\'s bills, the most common due and closing days', async () => {
      const { banks } = await withCards();
      await banks.replaceAccounts('item', [
        { accountId: 'cartao', kind: 'card', name: 'Cartão Gold', balance: 812.4, currency: 'BRL', creditLimit: 5000 },
      ]);
      const bill = (billId: string, dueDate: string, closingDate: string) => ({
        billId,
        accountId: 'cartao',
        dueDate,
        totalAmount: 100,
        minimumPayment: null,
        currency: 'BRL',
        details: { closingDate },
      });
      await banks.replaceBills('cartao', [
        bill('b1', '2026-08-10', '2026-08-03'),
        // 10/10 is a Saturday: the bank put this one on Monday, the day stays 10.
        bill('b2', '2026-10-12', '2026-10-03'),
        bill('b3', '2026-09-10', '2026-09-03'),
      ]);
      expect(await banks.cardDebts()).toEqual([
        { cardId: 'nubank', amount: 812.4, updatedAt: null, creditLimit: 5000, dueDay: 10, closingDay: 3 },
      ]);
    });

    it('a checking account never counts, even with a balance and a card on it', async () => {
      const { id, banks } = await withCards();
      await banks.replaceAccounts('item', [
        { accountId: 'conta', kind: 'checking', name: 'Conta Nubank', balance: 4321.09, currency: 'BRL' },
      ]);
      // The tie only goes to a card…
      await expect(banks.linkCard('conta', 'nubank')).rejects.toMatchObject({ code: 'NOT_FOUND' });
      expect(await banks.cardDebts()).toEqual([]);

      // …and even forced onto the row, the account is not a card.
      await db
        .update(schema.bankAccounts)
        .set({ capitalCardId: 'nubank' })
        .where(and(eq(schema.bankAccounts.userId, id), eq(schema.bankAccounts.accountId, 'conta')));
      expect(await banks.cardDebts()).toEqual([]);
    });
  });
});

describe('a fatura do Cartão ao lado da do banco (cardBillCheck)', () => {
  const nubank: CreditCard = {
    id: 'nubank',
    name: 'Nubank',
    dueDay: 10,
    dueMonth: 'next',
    closingDay: 3,
    notifyEnabled: false,
    notifyBeforeDays: 0,
    isDefault: true,
    order: 0,
  };

  async function setup() {
    const person = await newPerson();
    await person.wallet.saveCard(nubank);
    await person.banks.linkCard('cartao', 'nubank');
    const topicId = (await person.repo.getSettings()).topics[0].id;
    const spent = (id: string, amount: number, date: string) =>
      person.repo.saveExpense(date.slice(0, 7), {
        id,
        categoryKind: 'topic',
        topicId,
        description: id,
        amount,
        date,
        singleInstallmentCard: true,
        cardId: 'nubank',
      });
    const billOf = (month: string) => ({ dueDate: billDueDate(nubank, month), ...billPurchaseWindow(nubank, month) });
    const linesOf = async (month: string) =>
      (await person.wallet.getBillLines(month)).filter((line) => line.cardId === 'nubank');
    await person.banks.replaceBills('cartao', [
      {
        billId: 'b-out',
        accountId: 'cartao',
        dueDate: '2026-10-13',
        totalAmount: 150,
        minimumPayment: null,
        currency: 'BRL',
        details: { closingDate: '2026-10-03' },
      },
      {
        billId: 'b-nov',
        accountId: 'cartao',
        dueDate: '2026-11-10',
        totalAmount: 30,
        minimumPayment: null,
        currency: 'BRL',
        details: { closingDate: '2026-11-03' },
      },
    ]);
    return { ...person, spent, billOf, linesOf };
  }

  it('a fechada: o total do banco, o que falta aqui e o que o banco pôs em outra fatura', async () => {
    const { banks, spent, billOf, linesOf } = await setup();
    await spent('mercado', 100, '2026-09-20');
    // Aqui, na fatura de outubro (fecha 03/10); o banco a pôs na de novembro.
    await spent('farmacia', 30, '2026-10-02');
    await banks.upsertTransactions([
      tx({ transactionId: 'b-mercado', accountId: 'cartao', amount: 100, date: '2026-09-20', billId: 'b-out' }),
      tx({ transactionId: 'b-uber', accountId: 'cartao', amount: 50, date: '2026-09-25', description: 'UBER', billId: 'b-out' }),
      tx({ transactionId: 'b-farm', accountId: 'cartao', amount: 30, date: '2026-10-02', billId: 'b-nov' }),
      // O pagamento da fatura anterior não é compra.
      tx({ transactionId: 'b-pago', accountId: 'cartao', amount: -900, date: '2026-09-12', billId: 'b-out' }),
    ]);

    const check = await banks.cardBillCheck('nubank', billOf('2026-10'), await linesOf('2026-10'));
    expect(check).toMatchObject({
      kind: 'closed',
      bankTotal: 150,
      bankDueDate: '2026-10-13',
      count: 2,
      matched: 1,
      missing: [{ id: 'b-uber', description: 'UBER', amount: 50, installment: null }],
      elsewhere: [{ lineId: 'farmacia', amount: 30, bankDueDate: '2026-11-10' }],
    });
  });

  it('a aberta: só quantas compras do banco desta fatura já estão aqui', async () => {
    const { banks, spent, billOf, linesOf } = await setup();
    await spent('livro', 40, '2026-11-10');
    await banks.upsertTransactions([
      tx({ transactionId: 'b-livro', accountId: 'cartao', amount: 40, date: '2026-11-10' }),
      tx({ transactionId: 'b-cafe', accountId: 'cartao', amount: 12, date: '2026-11-15' }),
      // Parcela 2/3 de uma compra antiga: é das faturas que vêm, não desta.
      tx({ transactionId: 'b-parc', accountId: 'cartao', amount: 80, date: '2026-11-11', installmentNumber: 2, totalInstallments: 3 }),
    ]);
    const check = await banks.cardBillCheck('nubank', billOf('2026-12'), await linesOf('2026-12'));
    expect(check).toMatchObject({ kind: 'open', bankTotal: null, count: 2, matched: 1 });
  });

  it('o banco que não diz a fatura da compra: vale a data, e a que está aqui em outra fatura não é "falta"', async () => {
    const { banks, spent, billOf, linesOf } = await setup();
    // Pela data é de novembro (04/10 a 03/11); aqui foi posta na de outubro.
    await spent('posto', 20, '2026-10-05');
    await banks.upsertTransactions([
      tx({ transactionId: 'b-posto', accountId: 'cartao', amount: 20, date: '2026-10-05' }),
      tx({ transactionId: 'b-pao', accountId: 'cartao', amount: 10, date: '2026-10-20', description: 'PAO' }),
    ]);
    const posto = (await linesOf('2026-11')).filter((line) => line.id === 'posto');
    const november = await banks.cardBillCheck('nubank', billOf('2026-11'), [], posto);
    expect(november).toMatchObject({
      kind: 'closed',
      count: 2,
      missing: [{ id: 'b-pao' }],
      onOther: { count: 1, amount: 20 },
    });
    const october = await banks.cardBillCheck('nubank', billOf('2026-10'), posto, []);
    expect(october).toMatchObject({ elsewhere: [{ lineId: 'posto', bankDueDate: '2026-11-10' }] });
  });

  it('a fatura e a dívida da Reserva usam o banco, só para quem tem o módulo', async () => {
    const { banks, wallet, spent, id } = await setup();
    await spent('mercado', 100, '2026-09-20');
    await banks.replaceAccounts('item', [
      { accountId: 'cartao', kind: 'card', name: 'Gold', balance: 480, currency: 'BRL', balanceAt: new Date() },
    ]);
    const before = await wallet.getSnapshot();
    expect(before.bankCards).toEqual([]);
    expect(before.bills.find((bill) => bill.month === '2026-10')?.total).toBe(100);

    await db.insert(schema.vipUsers).values({ userId: id });
    const after = await wallet.getSnapshot();
    expect(after.bankCards).toMatchObject([{ cardId: 'nubank', debt: 480 }]);
    expect(after.bills.find((bill) => bill.month === '2026-10')).toMatchObject({ total: 150, launchedTotal: 100 });
    expect(after.cash.report.totalDebt).toBe(-480);
  });

  it('sem cartão do banco ligado, não há o que comparar', async () => {
    const { banks, billOf } = await setup();
    await banks.linkCard('cartao', null);
    expect(await banks.cardBillCheck('nubank', billOf('2026-10'), [])).toBeNull();
  });
});
