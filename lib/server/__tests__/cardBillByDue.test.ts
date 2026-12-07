// @vitest-environment node
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { and, eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  addDays,
  cardBillMonth,
  plannedCharges,
  todayISO,
  UNASSIGNED_CARD_ID,
  type CreditCard,
  type InstallmentPlan,
} from '@/lib/budget';
import { PostgresBudgetRepository } from '../budgetRepository';
import { CARD_BILL_BY_DUE_JOB, runCardBillByDueMigration } from '../cardBillByDueMigration';
import * as schema from '../db/schema';
import type { Database } from '../db/types';
import { PostgresWalletRepository } from '../walletRepository';

/**
 * Bills named by the month they are due (2026-12-06): the data of before keeps every bill gone by
 * exactly where it was, and a card whose days change does not move its bills gone by.
 */

let db: Database;

beforeEach(async () => {
  const pglite = drizzle({ client: new PGlite(), schema });
  await migrate(pglite, { migrationsFolder: path.join(process.cwd(), 'drizzle') });
  db = pglite;
}, 60_000);

const NOW = new Date('2026-12-07T12:00:00Z');

function card(overrides: Partial<CreditCard>): CreditCard {
  return {
    id: 'nubank',
    name: 'Nubank',
    dueDay: 10,
    dueMonth: 'next',
    notifyEnabled: false,
    notifyBeforeDays: 0,
    isDefault: true,
    order: 0,
    ...overrides,
  };
}

function plan(overrides: Partial<InstallmentPlan> & { id: string }): InstallmentPlan {
  return {
    name: 'Compra',
    categoryKind: 'fixedCost',
    firstDebitDate: '2026-08-10',
    count: 6,
    totalAmount: 600,
    accounting: 'installment',
    cardId: 'nubank',
    ...overrides,
  };
}

async function account() {
  const id = randomUUID();
  await db.insert(schema.user).values({ id, name: 'Teste', email: `${id}@teste.local` });
  const budget = new PostgresBudgetRepository(db, id);
  return { id, budget, wallet: new PostgresWalletRepository(db, id, budget) };
}

describe('as faturas passam a levar o nome do mês em que vencem', () => {
  it('"Fatura paga", os avisos e os parcelados já começados ficam onde estavam; roda uma vez só', async () => {
    const { id, wallet } = await account();
    await wallet.saveCard(card({}));
    await wallet.saveCard(card({ id: 'itau', name: 'Itaú', dueMonth: 'same', isDefault: false, order: 1 }));
    const paid = (cardId: string, month: string) => ({ userId: id, cardId, month, amount: 100, paidAt: NOW });
    await db
      .insert(schema.cardBillPayments)
      .values([paid('nubank', '2026-09'), paid('nubank', '2026-10'), paid('itau', '2026-09'), paid(UNASSIGNED_CARD_ID, '2026-09')]);
    await db
      .insert(schema.cardBillDeliveries)
      .values({ userId: id, cardId: 'nubank', month: '2026-10', slotAt: new Date('2026-11-09T12:00:00Z') });
    await wallet.saveInstallment(plan({ id: 'comecou' }));
    await wallet.saveInstallment(plan({ id: 'futuro', firstDebitDate: '2027-01-10' }));
    await wallet.saveInstallment(plan({ id: 'itau', cardId: 'itau' }));

    expect(await runCardBillByDueMigration(db, NOW)).toEqual({ skipped: false, payments: 2, keptPlans: 1 });

    const payments = await db
      .select({ cardId: schema.cardBillPayments.cardId, month: schema.cardBillPayments.month })
      .from(schema.cardBillPayments)
      .where(eq(schema.cardBillPayments.userId, id));
    // A fatura das compras de setembro vencia em outubro: agora é a de outubro.
    expect(payments.map((row) => `${row.cardId}:${row.month}`).sort()).toEqual(
      [`${UNASSIGNED_CARD_ID}:2026-09`, 'itau:2026-09', 'nubank:2026-10', 'nubank:2026-11'].sort(),
    );
    const [delivery] = await db
      .select({ month: schema.cardBillDeliveries.month })
      .from(schema.cardBillDeliveries)
      .where(eq(schema.cardBillDeliveries.userId, id));
    expect(delivery.month).toBe('2026-11');

    const plans = new Map((await wallet.listInstallments()).map((item) => [item.id, item]));
    expect(plans.get('comecou')?.billOffset).toBe(1);
    expect(plans.get('futuro')?.billOffset ?? 0).toBe(0);
    expect(plans.get('itau')?.billOffset ?? 0).toBe(0);
    // A 1ª parcela, de 10/08, estava na fatura que vencia em setembro, e continua nela.
    expect(plannedCharges([plans.get('comecou')!])[0].month).toBe('2026-09');
    // A que ainda não começou vai para a fatura do dia da cobrança.
    expect(plannedCharges([plans.get('futuro')!])[0].month).toBe('2027-01');

    // Uma segunda vez não muda nada.
    expect(await runCardBillByDueMigration(db, NOW)).toEqual({ skipped: true, payments: 0, keptPlans: 0 });
    const [marker] = await db.select().from(schema.jobRuns).where(eq(schema.jobRuns.name, CARD_BILL_BY_DUE_JOB));
    expect(marker).toBeDefined();
  });
});

describe('mudar os dias do cartão', () => {
  it('as faturas que já venceram ficam como estavam; as compras de agora seguem os dias novos', async () => {
    const { id, budget, wallet } = await account();
    const today = todayISO();
    const old = addDays(today, -70);
    const recent = today;
    await wallet.saveCard(card({}));
    const buy = (expenseId: string, date: string) =>
      budget.saveExpense(date.slice(0, 7), {
        id: expenseId,
        categoryKind: 'fixedCost',
        description: expenseId,
        amount: 50,
        date,
        singleInstallmentCard: true,
        cardId: 'nubank',
      });
    await buy('antiga', old);
    await buy('nova', recent);
    const before = cardBillMonth(card({}), old);

    const changed = card({ closingDay: 25, dueDay: 5 });
    await wallet.saveCard(changed);

    const rows = await db
      .select({ id: schema.expenses.id, billMonth: schema.expenses.billMonth })
      .from(schema.expenses)
      .where(and(eq(schema.expenses.userId, id), eq(schema.expenses.cardId, 'nubank')));
    const billOf = new Map(rows.map((row) => [row.id, row.billMonth]));
    expect(billOf.get('antiga')).toBe(before);
    expect(billOf.get('nova')).toBeNull();

    const lines = await wallet.getBillLines(before);
    expect(lines.map((line) => line.id)).toContain('antiga');
    const now = await wallet.getBillLines(cardBillMonth(changed, recent));
    expect(now.map((line) => line.id)).toContain('nova');
  });

  it('excluir o cartão devolve a compra trocada à fatura "Não informado" do mês dela', async () => {
    const { budget, wallet } = await account();
    await wallet.saveCard(card({}));
    await budget.saveExpense('2026-11', {
      id: 'trocada',
      categoryKind: 'fixedCost',
      description: 'Trocada',
      amount: 80,
      date: '2026-11-20',
      singleInstallmentCard: true,
      cardId: 'nubank',
      billMonth: '2027-01',
    });
    await wallet.deleteCard('nubank');
    const lines = await wallet.getBillLines('2026-11');
    expect(lines.find((line) => line.id === 'trocada')?.cardId).toBe(UNASSIGNED_CARD_ID);
    expect(lines.find((line) => line.id === 'trocada')?.expense?.billMonth).toBeUndefined();
  });
});
