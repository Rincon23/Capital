import { nextMonth, previousMonth, shiftMonth, todayISO } from './date';
import { round2, sum } from './money';
import type { CardBillPayment, CardSettings, CreditCard, Month } from './types';

/**
 * The cards and their bills (module "Cartão").
 *
 * A bill is the pair (card, **the month it is due**), the way a bank names it: "Fatura de
 * novembro" is the one due in November. Which purchases it takes comes from the card's closing
 * day ("fecha no dia"): a purchase up to the closing goes to the bill due right after it, one made
 * after the closing to the next. A card without a closing day keeps the rule of before: the
 * purchases of a whole month, due that month or the next (`dueMonth`). The budget is another
 * thing: a purchase counts in the month it was made, whatever bill it is on (`bill.ts`).
 *
 * **No bill ever leaves on its own**: it stays a debt until the person taps "Fatura paga",
 * however late it gets. That is true of a registered card and just as true of the purchases where
 * nobody said which card it was — those form the "Não informado" bill (`UNASSIGNED_CARD_ID`),
 * named by the month of its purchases, which has no due date, so there is nothing to warn about.
 *
 * Nothing here is stored: the due and closing dates, the postponement off a weekend and how late a
 * bill is all come from the card's days and today's date. What each bill is worth is in `bill.ts`.
 */

export const DEFAULT_CARD_SETTINGS: CardSettings = {
  notifyTime: '09:00',
  repeatUntilPaid: true,
};

/** How many days before the due date the extra notice can go out (0 = only on the day). */
export const CARD_NOTIFY_BEFORE_OPTIONS = [0, 1, 2, 3, 5, 7] as const;

/**
 * The bill of the purchases nobody said the card of. Card ids are UUIDs, so this constant never
 * collides with one, and it is what `card_bill_payments.card_id` holds for that bill.
 */
export const UNASSIGNED_CARD_ID = 'nao-informado';

/** How that bill is called, everywhere — never "Sem cartão". */
export const UNASSIGNED_CARD_LABEL = 'Não informado';

/** A card that notifies more than a week late is let go — nobody needs a daily nag forever. */
export const LATE_NOTICE_DAYS = 7;

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function lastDayOfMonth(month: Month): number {
  const [year, monthNum] = month.split('-').map(Number);
  return new Date(Date.UTC(year, monthNum, 0)).getUTCDate();
}

/** `date` shifted by `days`, on "YYYY-MM-DD" strings (UTC math, so no time zone is involved). */
export function addDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
}

/** 0 = Sunday … 6 = Saturday. */
export function weekdayOf(date: string): number {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/** Whole days from `from` to `to`: 0 the same day, negative when `to` is in the past. */
export function daysBetween(from: string, to: string): number {
  const toUtc = (date: string) => {
    const [year, month, day] = date.split('-').map(Number);
    return Date.UTC(year, month - 1, day);
  };
  return Math.round((toUtc(to) - toUtc(from)) / 86_400_000);
}

/**
 * Saturdays and Sundays are not banking days: a bill due on one is paid on the Monday. It may
 * land in the next month (a Sunday the 31st becomes the 1st) — that is right, and it never
 * changes which month the bill is named after. Holidays are not considered: they would need a
 * calendar the app does not have.
 */
export function nextBankingDay(date: string): string {
  const weekday = weekdayOf(date);
  if (weekday === 6) return addDays(date, 2);
  if (weekday === 0) return addDays(date, 1);
  return date;
}

/** What the bill math needs of a card: its due day and, when the person said it, its closing day. */
export type CardDays = Pick<CreditCard, 'dueDay' | 'dueMonth' | 'closingDay'>;

function dayIn(month: Month, day: number): string {
  return `${month}-${pad(Math.min(day, lastDayOfMonth(month)))}`;
}

/** The card's day in the month the bill is due, before the weekend is taken into account. */
export function nominalDueDate(card: Pick<CreditCard, 'dueDay'>, month: Month): string {
  return dayIn(month, card.dueDay);
}

/** The day the bill due in `month` is actually paid on: the card's day, off the weekend. */
export function billDueDate(card: Pick<CreditCard, 'dueDay'>, month: Month): string {
  return nextBankingDay(nominalDueDate(card, month));
}

/**
 * The bill a purchase made on `date` goes to, by the month it is due.
 *
 * - With a closing day: up to the closing (that day included), the bill due right after it; after
 *   the closing, the next one. A card that closes before its due day in the same month (fecha 23,
 *   vence 30) has the bill of a closing due that month; one that closes on a later day (fecha 27,
 *   vence 5) has it due the month after.
 * - Without one (the rule of before): the whole month, due that month or the next (`dueMonth`).
 * - Without a card ("Não informado"): the month of the purchase.
 */
export function cardBillMonth(card: CardDays | null | undefined, date: string): Month {
  const month = date.slice(0, 7);
  if (!card) return month;
  if (card.closingDay) {
    const afterClosing = date > dayIn(month, card.closingDay) ? 1 : 0;
    const dueLater = card.closingDay < card.dueDay ? 0 : 1;
    return shiftMonth(month, dueLater + afterClosing);
  }
  return card.dueMonth === 'same' ? month : nextMonth(month);
}

/**
 * The last day of purchases of the bill due in `month`. Without a closing day it is the last day
 * of the month of its purchases.
 */
export function billClosingDate(card: CardDays, month: Month): string {
  if (card.closingDay) {
    return dayIn(card.closingDay < card.dueDay ? month : previousMonth(month), card.closingDay);
  }
  const purchases = card.dueMonth === 'same' ? month : previousMonth(month);
  return dayIn(purchases, 31);
}

/** The days whose purchases go to the bill due in `month` (both ends included). */
export function billPurchaseWindow(card: CardDays, month: Month): { from: string; to: string } {
  return { from: addDays(billClosingDate(card, previousMonth(month)), 1), to: billClosingDate(card, month) };
}

/** The bill a purchase made today goes to: the one still open. */
export function openBillMonth(card: CardDays | null | undefined, today: string): Month {
  return cardBillMonth(card, today);
}

/**
 * The day the first charge of a purchase made on `date` falls on: the due day of the bill it goes
 * to. Always the card's own day, never the one pushed off a weekend — every later instalment is
 * "first charge + k months", so starting from a postponed day would drag the whole series along.
 */
export function nextChargeDate(card: CardDays, date = todayISO()): string {
  const due = nominalDueDate(card, cardBillMonth(card, date));
  // Only a card due "no mesmo mês" with no closing day can give a day already gone (a purchase
  // after the due day): a charge never comes before the purchase, so it is the next bill's.
  return due < date ? nominalDueDate(card, nextMonth(due.slice(0, 7))) : due;
}

/** What each card owes in one bill (the month it is due), as the bill math groups it. */
export interface CardBillTotal {
  month: Month;
  /** A registered card's id, or `UNASSIGNED_CARD_ID`. */
  cardId: string;
  total: number;
  /** The bank's total, once it closed the bill: it is the one that counts (`withBankTotals`). */
  bankTotal?: number;
}

/**
 * Where a bill stands: still taking purchases, closed and waiting to be paid, late, paid, or one
 * after the open bill (only instalments there yet).
 */
export type BillStatus = 'open' | 'closed' | 'late' | 'paid' | 'next';

/** The badge of each state, as the bank app says it. */
export const BILL_STATUS_LABELS: Record<BillStatus, string> = {
  open: 'Aberta',
  closed: 'Fechada',
  late: 'Atrasada',
  paid: 'Paga',
  next: 'Próxima',
};

/** One bill, ready for the screens. */
export interface CardBill {
  /** A registered card's id, or `UNASSIGNED_CARD_ID`. */
  cardId: string;
  cardName: string;
  month: Month;
  total: number;
  /** Only when `total` is the bank's: what was launched here adds up to. */
  launchedTotal?: number;
  paid: boolean;
  /** ISO instant of "Fatura paga". */
  paidAt: string | null;
  /** The day it is paid on (the card's day, off the weekend); null for "Não informado". */
  dueDate: string | null;
  /** The card's own day, when the weekend pushed the bill off it. */
  postponedFrom: string | null;
  /** Days from today to `dueDate`: 0 today, negative when it is late. */
  daysUntilDue: number | null;
  /** The last day of purchases; null for "Não informado". */
  closingDate: string | null;
  status: BillStatus;
  /** A bill after the open one: already committed, but not a bill to pay yet. */
  future: boolean;
}

export function isUnassignedCard(cardId: string): boolean {
  return cardId === UNASSIGNED_CARD_ID;
}

export function billKey(bill: Pick<CardBill, 'cardId' | 'month'>): string {
  return `${bill.cardId}:${bill.month}`;
}

/** Of the bills of `card` around a bank's due date, the one due closest to it. */
export function billMonthNear(card: CreditCard, bankDueDate: string): Month {
  const around = [-1, 0, 1].map((step) => shiftMonth(bankDueDate.slice(0, 7), step));
  return around.sort(
    (a, b) =>
      Math.abs(daysBetween(billDueDate(card, a), bankDueDate)) -
      Math.abs(daysBetween(billDueDate(card, b), bankDueDate)),
  )[0];
}

/** The name to show for a bill's card: the registered one, or "Não informado". */
export function cardNameOf(cards: CreditCard[], cardId: string): string {
  return cards.find((card) => card.id === cardId)?.name ?? UNASSIGNED_CARD_LABEL;
}

/** Where a bill stands today (see `BillStatus`). */
export function billStatusOf(
  bill: Pick<CardBill, 'month' | 'paid' | 'daysUntilDue'>,
  openMonth: Month,
): BillStatus {
  if (bill.paid) return 'paid';
  if (bill.month > openMonth) return 'next';
  if (bill.daysUntilDue !== null && bill.daysUntilDue < 0) return 'late';
  return bill.month === openMonth ? 'open' : 'closed';
}

/**
 * Every bill worth showing: the open ones of each card (however old), the ones already paid (so
 * the screen can say so) and the "Não informado" bill, which behaves like all the others. A bill
 * after the open one is marked `future`: it is committed money, but there is nothing to pay there
 * yet. Ordered by the day they have to be paid.
 */
export function cardBills(
  cards: CreditCard[],
  totals: CardBillTotal[],
  payments: CardBillPayment[],
  today: string,
): CardBill[] {
  const byId = new Map(cards.map((card) => [card.id, card]));
  const paidAt = new Map(payments.map((payment) => [`${payment.cardId}:${payment.month}`, payment.paidAt]));
  const current = today.slice(0, 7);
  // A card that no longer exists falls back to "Não informado", with the untagged purchases.
  const unassigned = new Map<Month, number>();
  const bills: CardBill[] = [];

  for (const row of totals) {
    const total = round2(row.bankTotal ?? row.total);
    if (total <= 0) continue;
    const card = byId.get(row.cardId);
    if (!card) {
      unassigned.set(row.month, round2((unassigned.get(row.month) ?? 0) + total));
      continue;
    }
    const nominal = nominalDueDate(card, row.month);
    const dueDate = nextBankingDay(nominal);
    const when = paidAt.get(`${card.id}:${row.month}`) ?? null;
    const openMonth = openBillMonth(card, today);
    const base = { month: row.month, paid: when !== null, daysUntilDue: daysBetween(today, dueDate) };
    const status = billStatusOf(base, openMonth);
    bills.push({
      ...base,
      cardId: card.id,
      cardName: card.name,
      total,
      ...(row.bankTotal === undefined ? {} : { launchedTotal: round2(row.total) }),
      paidAt: when,
      dueDate,
      postponedFrom: dueDate === nominal ? null : nominal,
      closingDate: billClosingDate(card, row.month),
      status,
      future: row.month > openMonth,
    });
  }

  for (const [month, total] of unassigned) {
    const when = paidAt.get(`${UNASSIGNED_CARD_ID}:${month}`) ?? null;
    const base = { month, paid: when !== null, daysUntilDue: null };
    bills.push({
      ...base,
      cardId: UNASSIGNED_CARD_ID,
      cardName: UNASSIGNED_CARD_LABEL,
      total,
      paidAt: when,
      dueDate: null,
      postponedFrom: null,
      closingDate: null,
      status: billStatusOf(base, current),
      future: month > current,
    });
  }

  return bills.sort((a, b) => {
    const dayA = a.dueDate ?? `${a.month}-99`;
    const dayB = b.dueDate ?? `${b.month}-99`;
    return dayA.localeCompare(dayB) || a.cardName.localeCompare(b.cardName, 'pt-BR');
  });
}

/** The bills still to pay: not marked as paid, and not after the open one. */
export function openBills(bills: CardBill[]): CardBill[] {
  return bills.filter((bill) => !bill.paid && !bill.future);
}

/** What the cards still owe, as a negative number, for the cash report. */
export function openCardDebt(bills: CardBill[]): number {
  return -round2(sum(openBills(bills).map((bill) => bill.total)));
}

/** The open bill to be paid first; "Não informado" waits, since it has no date of its own. */
export function nextBillToPay(bills: CardBill[]): CardBill | null {
  const open = openBills(bills);
  return open.find((bill) => bill.dueDate !== null) ?? open[0] ?? null;
}

/** Open bills already past their day. */
export function lateBills(bills: CardBill[]): CardBill[] {
  return openBills(bills).filter((bill) => bill.daysUntilDue !== null && bill.daysUntilDue < 0);
}

/** "vence hoje", "vence em 3 dias", "atrasada há 2 dias", "sem data de vencimento". */
export function dueLabel(bill: CardBill): string {
  if (bill.paid) return bill.paidAt ? `paga em ${formatDayMonth(bill.paidAt.slice(0, 10))}` : 'paga';
  if (bill.daysUntilDue === null) return 'sem data de vencimento';
  if (bill.daysUntilDue === 0) return 'vence hoje';
  if (bill.daysUntilDue === 1) return 'vence amanhã';
  if (bill.daysUntilDue > 1) return `vence em ${bill.daysUntilDue} dias`;
  const late = -bill.daysUntilDue;
  return late === 1 ? 'atrasada há 1 dia' : `atrasada há ${late} dias`;
}

/**
 * How the bill stands, in a few words, without repeating the due date the screen already shows:
 * "paga em 02/10", "atrasada há 3 dias", "vence hoje", "fecha em 23/11", "fechada" or "próxima".
 */
export function billStateLabel(bill: CardBill): string {
  if (bill.paid) return bill.paidAt ? `paga em ${formatDayMonth(bill.paidAt.slice(0, 10))}` : 'paga';
  if (bill.future) return 'próxima';
  if (bill.daysUntilDue !== null && bill.daysUntilDue < 0) {
    const late = -bill.daysUntilDue;
    return late === 1 ? 'atrasada há 1 dia' : `atrasada há ${late} dias`;
  }
  if (bill.daysUntilDue === 0) return 'vence hoje';
  if (bill.status === 'open') return bill.closingDate ? `fecha em ${formatDayMonth(bill.closingDate)}` : 'aberta';
  return bill.daysUntilDue === null ? 'em aberto' : 'fechada';
}

/** How the bill's state should be coloured on the screen. */
export type BillTone = 'paid' | 'late' | 'due' | 'open';

export function billTone(bill: CardBill): BillTone {
  if (bill.paid) return 'paid';
  if (bill.daysUntilDue === null) return 'open';
  if (bill.daysUntilDue < 0) return 'late';
  if (bill.daysUntilDue === 0) return 'due';
  return 'open';
}

/** "2026-09-04" -> "04/09". */
export function formatDayMonth(date: string): string {
  const [, month, day] = date.split('-');
  return `${day}/${month}`;
}

const WEEKDAYS_SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

/** "2026-11-30" -> "seg, 30/11": a bill's due day, with the day of the week. */
export function formatWeekdayDayMonth(date: string): string {
  return `${WEEKDAYS_SHORT[weekdayOf(date)]}, ${formatDayMonth(date)}`;
}

/**
 * The bill of `cardId` due in `month` as the screen shows it: the one in `bills` when it has
 * something, or an empty one with the card's days (a bill nothing went to yet still has a due day,
 * a closing day and a state).
 */
export function cardBillOf(
  cards: CreditCard[],
  bills: CardBill[],
  cardId: string,
  month: Month,
  today: string,
): CardBill {
  const found = bills.find((bill) => bill.cardId === cardId && bill.month === month);
  if (found) return found;
  const card = cards.find((item) => item.id === cardId);
  if (!card) {
    const base = { month, paid: false, daysUntilDue: null };
    return {
      ...base,
      cardId: UNASSIGNED_CARD_ID,
      cardName: UNASSIGNED_CARD_LABEL,
      total: 0,
      paidAt: null,
      dueDate: null,
      postponedFrom: null,
      closingDate: null,
      status: billStatusOf(base, today.slice(0, 7)),
      future: month > today.slice(0, 7),
    };
  }
  const nominal = nominalDueDate(card, month);
  const dueDate = nextBankingDay(nominal);
  const openMonth = openBillMonth(card, today);
  const base = { month, paid: false, daysUntilDue: daysBetween(today, dueDate) };
  return {
    ...base,
    cardId: card.id,
    cardName: card.name,
    total: 0,
    paidAt: null,
    dueDate,
    postponedFrom: dueDate === nominal ? null : nominal,
    closingDate: billClosingDate(card, month),
    status: billStatusOf(base, openMonth),
    future: month > openMonth,
  };
}

/** The days a bill is notified on: the notice before, the due day itself, and the late nagging. */
export function billNoticeDays(
  card: Pick<CreditCard, 'dueDay' | 'notifyBeforeDays'>,
  month: Month,
  settings: CardSettings,
): { advance: string | null; due: string; late: string[] } {
  const due = billDueDate(card, month);
  const late = settings.repeatUntilPaid
    ? Array.from({ length: LATE_NOTICE_DAYS }, (_, index) => addDays(due, index + 1))
    : [];
  return {
    advance: card.notifyBeforeDays > 0 ? addDays(due, -card.notifyBeforeDays) : null,
    due,
    late,
  };
}

/** What a card's limit still has room for, and whether the purchases went past it. */
export interface CardLimitUse {
  limit: number;
  /** Open bills of this card plus the instalments that have not been charged yet. */
  used: number;
  /** `limit − used`; negative means the card is over its limit. */
  available: number;
  /** used / limit, capped at 1 for the bar. */
  usedPct: number;
  over: boolean;
}

/**
 * How much of the limit is free: what the open bills of this card add up to and what its future
 * instalments will still bring, both taken off the limit. A card without a limit shows nothing
 * at all, so this is only ever called with one.
 */
export function cardLimitUse(limit: number, openTotal: number, futureInstallments: number): CardLimitUse {
  const used = round2(openTotal + futureInstallments);
  const available = round2(limit - used);
  return {
    limit,
    used,
    available,
    usedPct: limit > 0 ? Math.min(Math.max(used / limit, 0), 1) : 1,
    over: available < 0,
  };
}
