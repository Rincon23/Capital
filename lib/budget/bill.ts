import { cardBillMonth, openBillMonth, UNASSIGNED_CARD_ID, type CardBillTotal } from './cards';
import { shiftMonth } from './date';
import { installmentAmount, installmentDueDates, isActiveCharge } from './installments';
import { round2, sum } from './money';
import type { CreditCard, Expense, InstallmentPlan, Month } from './types';

/**
 * What a bill is worth — which is **not** the same thing as what was spent.
 *
 * - **Fatura**: what the bank charges, bill by bill, each bill named by the month it is due. It is
 *   always the instalment, whatever the plan does to the budget; a purchase in 1× is simply the
 *   case of a single instalment.
 * - **Orçamento**: what eats into a category, which is the expense line, in the month it was made
 *   (see `calculations.ts`).
 *
 * ```
 * fatura(cartão, mês do vencimento) =
 *     Σ card purchases that are not instalments, on the bill their date (or the person) put them on
 *   + Σ expense lines that are one instalment, on the bill of their charge (the line's amount, so a
 *       hand-edited month counts as the person left it)
 *   + Σ charges of that bill that have no line yet (a month nobody opened, or an "à vista" plan,
 *       which never creates instalment lines)
 *   − the single expense of an "à vista" plan (that one is budget, never bill)
 * ```
 *
 * The last two terms are why an "à vista" purchase shows the whole amount in the category of the
 * month it was bought and still arrives on the bill one instalment at a time.
 */

/** A card expense with the month of the budget it is in (where it is edited). */
export interface BillEntry {
  month: Month;
  expense: Expense;
}

/** The key of one charge of a plan: what says whether it already has an expense line. */
export function chargeKey(planId: string, number: number): string {
  return `${planId}:${number}`;
}

/** The charge an expense line stands for, or null when it is not an instalment line. */
export function chargeKeyOf(expense: Pick<Expense, 'installmentId' | 'installmentNumber'>): string | null {
  if (!expense.installmentId || expense.installmentNumber === undefined) return null;
  return chargeKey(expense.installmentId, expense.installmentNumber);
}

/**
 * The single expense an "à vista" plan creates (instalment number 0): the whole purchase, in the
 * category, in the month it was bought. It is budget, so it is the one card expense that never
 * lands on a bill.
 */
export function isUpfrontExpense(expense: Pick<Expense, 'installmentId' | 'installmentNumber'>): boolean {
  return Boolean(expense.installmentId) && expense.installmentNumber === 0;
}

/** Whether this expense line is part of a card bill. */
export function isBillExpense(
  expense: Pick<Expense, 'singleInstallmentCard' | 'installmentId' | 'installmentNumber'>,
): boolean {
  return expense.singleInstallmentCard === true && !isUpfrontExpense(expense);
}

/**
 * Which card's bill an expense belongs to. An instalment line with no card of its own inherits the
 * plan's — that is what takes old instalments out of "Não informado" without touching them.
 */
export function billCardIdOf(expense: Expense, plans: Map<string, InstallmentPlan>): string {
  if (expense.cardId) return expense.cardId;
  const plan = expense.installmentId ? plans.get(expense.installmentId) : undefined;
  return plan?.cardId ?? UNASSIGNED_CARD_ID;
}

export function plansById(plans: InstallmentPlan[]): Map<string, InstallmentPlan> {
  return new Map(plans.map((plan) => [plan.id, plan]));
}

/**
 * The bill charge `number` of a plan is on: the month of its date (the due day of that bill), plus
 * the plan's `billOffset` for the older purchases that keep the bills they were on.
 */
export function chargeBillMonth(plan: Pick<InstallmentPlan, 'firstDebitDate' | 'billOffset'>, number: number): Month {
  const [date] = installmentDueDates({ firstDebitDate: plan.firstDebitDate, count: number }).slice(-1);
  return shiftMonth(date.slice(0, 7), plan.billOffset ?? 0);
}

/**
 * The bill of one card expense: its card (or "Não informado") and the month that bill is due.
 * Null when the expense is on no bill (not on the card, or the single expense of an "à vista"
 * plan). An instalment line is on the bill of its charge; any other purchase on the bill the
 * person put it on, or else on the one its date and its card's days give. "Não informado" is named
 * by the month of its purchases.
 */
export function expenseBill(
  { month, expense }: BillEntry,
  plans: Map<string, InstallmentPlan>,
  cards: Map<string, CreditCard>,
): { cardId: string; month: Month } | null {
  if (!isBillExpense(expense)) return null;
  const cardId = billCardIdOf(expense, plans);
  const plan = expense.installmentId ? plans.get(expense.installmentId) : undefined;
  if (plan && expense.installmentNumber !== undefined && expense.installmentNumber >= 1) {
    return { cardId, month: chargeBillMonth(plan, expense.installmentNumber) };
  }
  const card = cards.get(cardId);
  if (!card) return { cardId, month };
  return { cardId, month: expense.billMonth ?? cardBillMonth(card, expense.date) };
}

/** The charges that already have an expense line, by `chargeKey`. */
export function launchedCharges(expenses: Pick<Expense, 'installmentId' | 'installmentNumber'>[]): Set<string> {
  const keys = new Set<string>();
  for (const expense of expenses) {
    const key = chargeKeyOf(expense);
    if (key) keys.add(key);
  }
  return keys;
}

/** One charge of a plan: the bank will ask for it whether or not the app wrote a line for it. */
export interface PlannedCharge {
  plan: InstallmentPlan;
  /** 1-based position in the plan. */
  number: number;
  dueDate: string;
  /** The bill it is on, by the month that bill is due. */
  month: Month;
  cardId: string;
  amount: number;
}

/**
 * Every charge of every plan that the bank will still ask for, oldest first. Charges paid before
 * the purchase was registered here, and charges brought forward by "adiantar parcelas", are not
 * among them: they are not on any bill (see `activeChargeRange`).
 */
export function plannedCharges(plans: InstallmentPlan[]): PlannedCharge[] {
  const charges: PlannedCharge[] = [];
  for (const plan of plans) {
    const amount = installmentAmount(plan);
    installmentDueDates(plan).forEach((dueDate, index) => {
      if (!isActiveCharge(plan, index + 1)) return;
      charges.push({
        plan,
        number: index + 1,
        dueDate,
        month: shiftMonth(dueDate.slice(0, 7), plan.billOffset ?? 0),
        cardId: plan.cardId ?? UNASSIGNED_CARD_ID,
        amount,
      });
    });
  }
  return charges.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

/** The charges with no expense line behind them: they are on the bill all the same. */
export function pendingCharges(plans: InstallmentPlan[], launched: ReadonlySet<string>): PlannedCharge[] {
  return plannedCharges(plans).filter((charge) => !launched.has(chargeKey(charge.plan.id, charge.number)));
}

/** One line of a bill, as the screen lists it. */
export interface BillLine {
  /** The expense's id, or the charge's own id when there is no line yet. */
  id: string;
  description: string;
  date: string;
  amount: number;
  cardId: string;
  /** Set when the line is one instalment of a plan. */
  installmentId?: string;
  installmentNumber?: number;
  installmentCount?: number;
  /** The day of the purchase, for an instalment bought another day. */
  purchaseDate?: string;
  /** No expense row exists for this charge (a month nobody opened, or an "à vista" plan). */
  virtual: boolean;
  /** The expense behind the line, for editing it; absent when `virtual`. */
  expense?: Expense;
  /** The month of the budget the expense is in (where it is edited); absent when `virtual`. */
  budgetMonth?: Month;
}

/**
 * Everything the bill due in `month` is made of, for every card: the card expenses on it (the
 * single expense of an "à vista" plan aside), wherever in the budget they are, plus the charges of
 * that bill that have no line.
 */
export function billLines({
  entries,
  plans,
  cards,
  month,
  launched,
}: {
  entries: BillEntry[];
  plans: InstallmentPlan[];
  cards: CreditCard[];
  month: Month;
  /** Charges that already have a line anywhere; defaults to the ones among `entries`. */
  launched?: ReadonlySet<string>;
}): BillLine[] {
  const byId = plansById(plans);
  const cardsById = new Map(cards.map((card) => [card.id, card]));
  const already = launched ?? launchedCharges(entries.map((entry) => entry.expense));

  const lines: BillLine[] = [];
  for (const entry of entries) {
    const bill = expenseBill(entry, byId, cardsById);
    if (!bill || bill.month !== month) continue;
    const { expense } = entry;
    const plan = expense.installmentId ? byId.get(expense.installmentId) : undefined;
    lines.push({
      id: expense.id,
      description: expense.description,
      date: expense.date,
      amount: expense.amount,
      cardId: bill.cardId,
      ...(expense.installmentId ? { installmentId: expense.installmentId } : {}),
      ...(expense.installmentNumber !== undefined ? { installmentNumber: expense.installmentNumber } : {}),
      ...(plan ? { installmentCount: plan.count } : {}),
      ...(expense.purchaseDate && expense.purchaseDate !== expense.date ? { purchaseDate: expense.purchaseDate } : {}),
      virtual: false,
      expense,
      budgetMonth: entry.month,
    });
  }

  for (const charge of pendingCharges(plans, already)) {
    if (charge.month !== month) continue;
    const purchaseDate = charge.plan.purchaseDate;
    lines.push({
      id: chargeKey(charge.plan.id, charge.number),
      description: `${charge.plan.name} ${charge.number}/${charge.plan.count}`,
      date: charge.dueDate,
      amount: round2(charge.amount),
      cardId: charge.cardId,
      installmentId: charge.plan.id,
      installmentNumber: charge.number,
      installmentCount: charge.plan.count,
      ...(purchaseDate && purchaseDate !== charge.dueDate ? { purchaseDate } : {}),
      virtual: true,
    });
  }

  const dayOf = (line: BillLine) => line.purchaseDate ?? line.date;
  return lines.sort(
    (a, b) => dayOf(a).localeCompare(dayOf(b)) || a.description.localeCompare(b.description, 'pt-BR'),
  );
}

export function billLinesTotal(lines: BillLine[]): number {
  return round2(sum(lines.map((line) => line.amount)));
}

/** "R$ 430 em compras · R$ 100 em parcelas": what the bill is made of. */
export function billComposition(lines: BillLine[]): { purchases: number; installments: number } {
  return {
    purchases: round2(sum(lines.filter((line) => !line.installmentId).map((line) => line.amount))),
    installments: round2(sum(lines.filter((line) => line.installmentId).map((line) => line.amount))),
  };
}

/**
 * What every bill is worth: the card expenses grouped by the bill each is on, plus the charges
 * that have no line. This is the server's half of the same math the screen does line by line
 * with `billLines`.
 */
export function billTotalsOf({
  entries,
  plans,
  cards,
  launched,
}: {
  entries: BillEntry[];
  plans: InstallmentPlan[];
  cards: CreditCard[];
  launched?: ReadonlySet<string>;
}): CardBillTotal[] {
  const byId = plansById(plans);
  const cardsById = new Map(cards.map((card) => [card.id, card]));
  const totals = new Map<string, CardBillTotal>();
  const add = (month: Month, cardId: string, amount: number) => {
    const key = `${cardId}:${month}`;
    const found = totals.get(key);
    if (found) found.total = round2(found.total + amount);
    else totals.set(key, { month, cardId, total: round2(amount) });
  };
  for (const entry of entries) {
    const bill = expenseBill(entry, byId, cardsById);
    if (bill) add(bill.month, bill.cardId, entry.expense.amount);
  }
  const already = launched ?? launchedCharges(entries.map((entry) => entry.expense));
  for (const charge of pendingCharges(plans, already)) add(charge.month, charge.cardId, charge.amount);
  return [...totals.values()];
}

/**
 * Where the bills still being formed end, card by card: the open bill of each card (the month of
 * this purchase's bill if made today); "Não informado", the current month.
 */
export function openBillMonthOf(cards: CreditCard[], today: string): (cardId: string) => Month {
  const byId = new Map(cards.map((card) => [card.id, card]));
  return (cardId) => openBillMonth(byId.get(cardId), today);
}

/**
 * What a card's instalments will still bring after its open bill — the part of the limit that is
 * already spoken for but has not reached a bill yet. Without `cardId`, every card's.
 */
export function futureInstallmentTotal(
  plans: InstallmentPlan[],
  cards: CreditCard[],
  today: string,
  cardId?: string,
): number {
  const openOf = openBillMonthOf(cards, today);
  return round2(
    sum(
      plannedCharges(plans)
        .filter((charge) => charge.month > openOf(charge.cardId))
        .filter((charge) => cardId === undefined || charge.cardId === cardId)
        .map((charge) => charge.amount),
    ),
  );
}
