import { futureInstallmentTotal } from './bill';
import { billDueDate, billMonthNear, daysBetween, openBills, type CardBill, type CardBillTotal } from './cards';
import { round2, sum } from './money';
import type { CreditCard, InstallmentPlan, Month } from './types';

/**
 * The bank's numbers as the truth of a card (owner, 2027-01-01): people forget to launch a purchase,
 * and that is fine, but the bill and the debt have to be the real ones. For a card tied to a bank:
 *
 * - a bill the bank already closed is worth the bank's total, not the sum of what was launched;
 * - what is owed on the card is the bank's balance: the closed bill still to pay, the open one and
 *   every instalment to come.
 *
 * A card no bank is tied to keeps the sum of what was launched.
 */

/** What the bank says about one Capital card. */
export interface BankCardFigures {
  cardId: string;
  /** All that is owed at the bank, instalments to come included; null when it did not say. */
  balance: number | null;
  /** The limit in force: what is used plus what is free (the person may have lowered it at the bank). */
  limit: number | null;
  /** When the bank sent the balance (ISO), the oldest with more than one bank card on this card. */
  updatedAt: string | null;
  /** The bills the bank closed, of every bank card tied to this one. */
  bills: { accountId: string; dueDate: string; total: number | null }[];
  /** The payments the bank received lately, as positive amounts. */
  payments: { date: string; amount: number }[];
}

/** The debt of a card by the bank, for the screens. */
export interface BankCardDebtNow {
  cardId: string;
  debt: number;
  limit: number | null;
  /** When the bank sent it (ISO); null when it never said. */
  updatedAt: string | null;
}

/** How far the bank's due date may be from the one worked out here (weekend, holiday). */
const SAME_BILL_DAYS = 7;
/** How long after the due date a bill marked as paid may still wait for the bank to have it. */
const PAYMENT_DAYS_AFTER_DUE = 7;

/** The bank's total of each closed bill, by the month the bill has here. */
export function bankBillTotals(card: CreditCard, figures: BankCardFigures): Map<Month, number> {
  const byMonth = new Map<Month, BankCardFigures['bills']>();
  for (const bill of figures.bills) {
    const month = billMonthNear(card, bill.dueDate);
    if (Math.abs(daysBetween(billDueDate(card, month), bill.dueDate)) > SAME_BILL_DAYS) continue;
    byMonth.set(month, [...(byMonth.get(month) ?? []), bill]);
  }
  const totals = new Map<Month, number>();
  for (const [month, bills] of byMonth) {
    if (bills.some((bill) => bill.total === null)) continue;
    // Two bank cards on the same card: half of them closed is not the bill yet.
    const lastDue = bills.map((bill) => bill.dueDate).sort().at(-1)!;
    const expected = new Set(figures.bills.filter((bill) => bill.dueDate <= lastDue).map((bill) => bill.accountId));
    if (new Set(bills.map((bill) => bill.accountId)).size < expected.size) continue;
    const total = round2(sum(bills.map((bill) => bill.total!)));
    if (total > 0) totals.set(month, total);
  }
  return totals;
}

/**
 * The bills with the bank's totals on them. A closed bill with nothing launched here comes in too,
 * but only while it is still to be paid: the ones from before the person used the app stay out.
 */
export function withBankTotals(
  totals: CardBillTotal[],
  cards: CreditCard[],
  figures: BankCardFigures[],
  today: string,
): CardBillTotal[] {
  const result = totals.map((row) => ({ ...row }));
  for (const item of figures) {
    const card = cards.find((candidate) => candidate.id === item.cardId);
    if (!card) continue;
    for (const [month, bankTotal] of bankBillTotals(card, item)) {
      const row = result.find((candidate) => candidate.cardId === card.id && candidate.month === month);
      if (row) row.bankTotal = bankTotal;
      else if (billDueDate(card, month) >= today) result.push({ cardId: card.id, month, total: 0, bankTotal });
    }
  }
  return result;
}

/**
 * Whether the bank already has the payment of this bill. Of a bill it has not closed, the real
 * total is unknown: any payment that is not of a closed one is it.
 */
function paymentArrived(bill: CardBill, bills: CardBill[], payments: BankCardFigures['payments']): boolean {
  const pays = (amount: number, total: number) => Math.abs(amount - total) <= Math.max(0.05, total * 0.05);
  const since = payments.filter((payment) => daysBetween(payment.date, bill.paidAt!.slice(0, 10)) <= 10);
  if (bill.launchedTotal !== undefined) return since.some((payment) => pays(payment.amount, bill.total));
  const closed = bills.filter((other) => other.cardId === bill.cardId && other.launchedTotal !== undefined);
  return since.some((payment) => !closed.some((other) => pays(payment.amount, other.total)));
}

/**
 * What is owed on a card: the bank's balance, and nothing launched here added to it. What the person
 * says is paid is paid: a bill marked so leaves the debt even before the bank has the payment, until
 * a week after it is due, when the balance already knows. Null when the bank never sent a balance.
 */
export function bankDebtNow(figures: BankCardFigures, bills: CardBill[], today: string): BankCardDebtNow | null {
  const { cardId, balance, limit, updatedAt } = figures;
  if (balance === null) return null;
  const onItsWay = bills.filter(
    (bill) =>
      bill.cardId === cardId &&
      bill.paidAt !== null &&
      bill.dueDate !== null &&
      daysBetween(bill.dueDate, today) <= PAYMENT_DAYS_AFTER_DUE &&
      !paymentArrived(bill, bills, figures.payments),
  );
  const debt = round2(balance - sum(onItsWay.map((bill) => bill.total)));
  return { cardId, debt: Math.max(0, debt), limit, updatedAt };
}

/**
 * The debt of every card, as the Reserva needs it (negative numbers): `card`, the bills, and
 * `installments`, what the plans will still bring. Each real is in one of them only. A card in
 * `byBank` owes exactly what the bank says, instalments to come included, all of it in `card`.
 */
export function cardDebts({
  bills,
  plans,
  cards,
  byBank,
  today,
}: {
  bills: CardBill[];
  plans: InstallmentPlan[];
  cards: CreditCard[];
  byBank: BankCardDebtNow[];
  today: string;
}): { card: number; installments: number } {
  const bankIds = new Set(byBank.map((item) => item.cardId));
  const ownBills = bills.filter((bill) => !bankIds.has(bill.cardId));
  const ownAhead = futureInstallmentTotal(
    plans.filter((plan) => !plan.cardId || !bankIds.has(plan.cardId)),
    cards,
    today,
  );
  // A purchase in 1× on a bill after the open one (moved there by hand, or dated ahead) is a debt
  // too; the instalments on those bills are counted apart.
  const aheadInBills = sum(ownBills.filter((bill) => bill.future && !bill.paid).map((bill) => bill.total));
  const card = sum(openBills(ownBills).map((bill) => bill.total)) + Math.max(0, round2(aheadInBills - ownAhead));
  return { card: 0 - round2(card + sum(byBank.map((item) => item.debt))), installments: 0 - ownAhead };
}
