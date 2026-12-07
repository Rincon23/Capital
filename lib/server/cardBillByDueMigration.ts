import { and, eq, inArray } from 'drizzle-orm';
import { nextMonth, todayISO } from '../budget/date';
import { activeDueDates } from '../budget/installments';
import { cardBillDeliveries, cardBillPayments, cards, installments, jobRuns } from './db/schema';
import type { Database } from './db/types';

/**
 * Bills named by the month they are due (2026-12-06). Until now a bill was named by the month of
 * its purchases, and a card said whether that bill was due "no mesmo mês" or "no mês seguinte". It
 * runs once, on the first start after the update, in one transaction (a row in `job_runs` is the
 * marker), and keeps every bill gone by exactly as it was:
 *
 * 1. **"Fatura paga" and the notices sent.** On a card due "no mês seguinte", the bill of
 *    October's purchases was due in November: its payment (and the record of its notices) is now
 *    under November. "No mesmo mês" and "Não informado" keep their months. A "Fatura paga ✅"
 *    still on the phone from before is moved the same way when tapped (`cardActionToken`).
 * 2. **Purchases in instalments on those cards.** A charge dated on a bill's due day used to land
 *    one bill later; it is now on that bill. A purchase that already had a charge on a bill gone by
 *    keeps all its charges where they were (`bill_offset` 1), so no bill gone by changes and no bill
 *    gets two charges of the same purchase. The ones that did not start yet go to the right bills.
 *
 * Purchases in 1× need nothing: without a closing day, the rule still gives the bill they were on.
 */

export const CARD_BILL_BY_DUE_JOB = 'card-bill-by-due';

export interface CardBillByDueResult {
  skipped: boolean;
  payments: number;
  keptPlans: number;
}

export async function runCardBillByDueMigration(db: Database, now: Date = new Date()): Promise<CardBillByDueResult> {
  const today = todayISO(now);
  const result = await db.transaction(async (tx) => {
    const marked = await tx
      .insert(jobRuns)
      .values({ name: CARD_BILL_BY_DUE_JOB, lastRunAt: now })
      .onConflictDoNothing()
      .returning({ name: jobRuns.name });
    if (marked.length === 0) return { skipped: true, payments: 0, keptPlans: 0 };

    const nextCards = await tx
      .select({ userId: cards.userId, id: cards.id })
      .from(cards)
      .where(eq(cards.dueMonth, 'next'));
    const isNextCard = new Set(nextCards.map((card) => `${card.userId}:${card.id}`));

    // 1. The payments, one month later. Deleted and written again: an UPDATE of the key would
    //    collide with the next month's row halfway through.
    const allPayments = nextCards.length === 0 ? [] : await tx.select().from(cardBillPayments);
    const moved = allPayments.filter((row) => isNextCard.has(`${row.userId}:${row.cardId}`));
    for (const row of moved) {
      await tx
        .delete(cardBillPayments)
        .where(
          and(
            eq(cardBillPayments.userId, row.userId),
            eq(cardBillPayments.cardId, row.cardId),
            eq(cardBillPayments.month, row.month),
          ),
        );
    }
    if (moved.length > 0) {
      await tx.insert(cardBillPayments).values(moved.map((row) => ({ ...row, month: nextMonth(row.month) })));
    }
    // The notices already sent go with their bills, so none is sent twice.
    const sent = nextCards.length === 0 ? [] : await tx.select().from(cardBillDeliveries);
    const sentMoved = sent.filter((row) => isNextCard.has(`${row.userId}:${row.cardId}`));
    for (const row of sentMoved) {
      await tx
        .delete(cardBillDeliveries)
        .where(
          and(
            eq(cardBillDeliveries.userId, row.userId),
            eq(cardBillDeliveries.cardId, row.cardId),
            eq(cardBillDeliveries.month, row.month),
            eq(cardBillDeliveries.slotAt, row.slotAt),
          ),
        );
    }
    if (sentMoved.length > 0) {
      await tx
        .insert(cardBillDeliveries)
        .values(sentMoved.map((row) => ({ ...row, month: nextMonth(row.month) })))
        .onConflictDoNothing();
    }

    // 2. The purchases in instalments that already reached a bill gone by stay where they were.
    const plans =
      nextCards.length === 0
        ? []
        : await tx
            .select()
            .from(installments)
            .where(inArray(installments.cardId, [...new Set(nextCards.map((card) => card.id))]));
    let keptPlans = 0;
    for (const plan of plans) {
      if (!plan.cardId || !isNextCard.has(`${plan.userId}:${plan.cardId}`)) continue;
      const [first] = activeDueDates(plan);
      if (first === undefined || first >= today) continue;
      await tx
        .update(installments)
        .set({ billOffset: 1 })
        .where(and(eq(installments.userId, plan.userId), eq(installments.id, plan.id)));
      keptPlans += 1;
    }

    return { skipped: false, payments: moved.length, keptPlans };
  });

  if (!result.skipped) {
    console.info(
      `[cartão] faturas pelo mês do vencimento: ${result.payments} fatura(s) paga(s) renomeada(s), ` +
        `${result.keptPlans} compra(s) parcelada(s) mantida(s) nas faturas em que estavam.`,
    );
  }
  return result;
}
