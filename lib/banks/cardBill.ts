import { round2 } from '../budget/money';

/**
 * One bill of the Cartão next to the bank's (2026-12-06). Pluggy has the bank's **closed** bills
 * (total, due date) and, on each purchase of a closed bill, which bill it is on (`billId`); of the
 * open bill it has only the purchases one by one, never a total. So a closed bill is compared to
 * the cent, with the list of what is missing on each side, and the open one by counts only.
 * Nothing changes by itself: the screen offers "Lançar" and "Mover", the person decides.
 */

/** A purchase (or credit) of the bank card, as the comparison needs it. */
export interface BillBankTransaction {
  id: string;
  date: string;
  /** On a card a purchase is positive and a payment or refund negative, as Pluggy sends them. */
  amount: number;
  description: string;
  billId: string | null;
  installmentNumber: number | null;
  totalInstallments: number | null;
  purchaseDate: string | null;
  /** What the person tied it to in "Conferir o mês": expenses, or a plan (its id). */
  entryIds: string[];
}

/** A line of the Capital bill, as the comparison needs it. */
export interface BillCapitalLine {
  id: string;
  date: string;
  amount: number;
  description: string;
  installmentId?: string;
  installmentNumber?: number;
  installmentCount?: number;
  purchaseDate?: string;
}

/** A purchase of the bank's bill that is not on the Capital one. */
export interface BillMissing {
  id: string;
  date: string;
  description: string;
  amount: number;
  /** "3/10" for an instalment. */
  installment: string | null;
  /** What the person called the last purchase of the same shop (see `nameMemory`). */
  usedName?: string;
}

/** A line of the Capital bill that the bank has on another of its bills. */
export interface BillElsewhere {
  lineId: string;
  description: string;
  amount: number;
  /** The due date of the bank's bill it is on. */
  bankDueDate: string;
}

export interface BankBillCheck {
  /** `closed`: the bank already closed this bill (total and list); `open`: counts only. */
  kind: 'closed' | 'open';
  /** The bank's total of the closed bill; null on the open one (the bank does not send it). */
  bankTotal: number | null;
  /** The due date of the bank's bill compared, when it is closed. */
  bankDueDate: string | null;
  /** The bank's purchases on this bill, and how many of them are on the Capital one. */
  count: number;
  matched: number;
  missing: BillMissing[];
  elsewhere: BillElsewhere[];
  /** The bank's purchases on this bill that are here, but on another bill of the card. */
  onOther: { count: number; amount: number };
  /** When the bank last sent its data (the oldest of the bank cards tied to this card). */
  updatedAt: string | null;
}

/** Whole days between two ISO days, either way. */
function daysApart(a: string, b: string): number {
  const at = (day: string) => Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));
  return Math.abs(Math.round((at(a) - at(b)) / 86_400_000));
}

const dayOfBank = (tx: BillBankTransaction) => tx.purchaseDate ?? tx.date;
const dayOfLine = (line: BillCapitalLine) => line.purchaseDate ?? line.date;

/** Whether the bank line is a purchase charged on this bill (not a payment or a refund). */
export function isBillPurchase(tx: Pick<BillBankTransaction, 'amount'>): boolean {
  return tx.amount > 0;
}

function tiedTo(tx: BillBankTransaction, line: BillCapitalLine): boolean {
  if (tx.entryIds.includes(line.id)) return true;
  if (!line.installmentId || !tx.entryIds.includes(line.installmentId)) return false;
  return tx.installmentNumber === null || tx.installmentNumber === line.installmentNumber;
}

function sameInstalment(tx: BillBankTransaction, line: BillCapitalLine): boolean {
  if (!tx.totalInstallments || tx.totalInstallments < 2 || !line.installmentId) return false;
  return (
    line.installmentCount === tx.totalInstallments &&
    line.installmentNumber === tx.installmentNumber &&
    Math.abs(round2(tx.amount) - line.amount) <= 0.05
  );
}

function samePurchase(tx: BillBankTransaction, line: BillCapitalLine): boolean {
  return Math.abs(round2(tx.amount) - line.amount) <= 0.01 && daysApart(dayOfBank(tx), dayOfLine(line)) <= 3;
}

/**
 * Pairs the bank's purchases with the Capital lines, each one once: first what the person tied in
 * "Conferir o mês", then the same instalment of the same purchase, then the same amount to the cent
 * within 3 days (the closest day first).
 */
export function matchBill(
  bank: BillBankTransaction[],
  lines: BillCapitalLine[],
): { pairs: [string, string][]; missing: BillBankTransaction[]; extra: BillCapitalLine[] } {
  const freeBank = bank.filter(isBillPurchase);
  const freeLines = [...lines];
  const pairs: [string, string][] = [];
  const take = (test: (tx: BillBankTransaction, line: BillCapitalLine) => boolean, byDay: boolean) => {
    for (const tx of [...freeBank]) {
      const candidates = freeLines.filter((line) => test(tx, line));
      if (candidates.length === 0) continue;
      const line = byDay
        ? candidates.sort((a, b) => daysApart(dayOfBank(tx), dayOfLine(a)) - daysApart(dayOfBank(tx), dayOfLine(b)))[0]
        : candidates[0];
      pairs.push([tx.id, line.id]);
      freeBank.splice(freeBank.indexOf(tx), 1);
      freeLines.splice(freeLines.indexOf(line), 1);
    }
  };
  take(tiedTo, false);
  take(sameInstalment, false);
  take(samePurchase, true);
  return { pairs, missing: freeBank, extra: freeLines };
}

/** "3/10" for an instalment of the bank, null otherwise. */
export function bankInstallmentLabel(tx: Pick<BillBankTransaction, 'installmentNumber' | 'totalInstallments'>): string | null {
  if (!tx.totalInstallments || tx.totalInstallments < 2) return null;
  return `${tx.installmentNumber ?? '?'}/${tx.totalInstallments}`;
}

/**
 * Some banks (Amazon) never say which bill a purchase is on. Once the bill is closed, its days say
 * it: a purchase belongs to the first bill that closed on its day or after. Only between two bills
 * known, only for a bill the bank itself put nothing on, and never for an instalment past the first
 * (its day is the purchase's, not the charge's).
 */
export function fillBillIds(
  transactions: BillBankTransaction[],
  bills: { billId: string; closingDate: string | null }[],
): BillBankTransaction[] {
  const named = new Set(transactions.map((tx) => tx.billId));
  const closed = bills
    .filter((bill): bill is { billId: string; closingDate: string } => bill.closingDate !== null)
    .sort((a, b) => a.closingDate.localeCompare(b.closingDate));
  return transactions.map((tx) => {
    if (tx.billId !== null || (tx.installmentNumber ?? 1) > 1) return tx;
    const index = closed.findIndex((bill) => dayOfBank(tx) <= bill.closingDate);
    if (index < 1 || named.has(closed[index].billId)) return tx;
    return { ...tx, billId: closed[index].billId };
  });
}

/**
 * The comparison of one bill: `inBill` are the bank's lines on it (of the closed bill, or the open
 * bill's purchases so far); `around` are the card's other lines of the bank, where a Capital line
 * left over may be on another bill of the bank ("Mover para a de 30/12").
 */
export function compareBill({
  kind,
  inBill,
  around,
  lines,
  otherLines = [],
  bankTotal,
  bankDueDate,
  dueDateOfBill,
  updatedAt,
}: {
  kind: BankBillCheck['kind'];
  inBill: BillBankTransaction[];
  around: BillBankTransaction[];
  lines: BillCapitalLine[];
  /** The lines of the card's bills next to this one, here. */
  otherLines?: BillCapitalLine[];
  bankTotal: number | null;
  bankDueDate: string | null;
  /** The bank's due date of each of its bills, by `billId`. */
  dueDateOfBill: Map<string, string>;
  updatedAt: string | null;
}): BankBillCheck {
  const { pairs, missing: notHere, extra } = matchBill(inBill, lines);
  // Launched, but on the bill before or after: offering "Lançar" would count it twice.
  const { pairs: onOther, missing } = matchBill(notHere, otherLines);
  const otherIds = new Set(onOther.map(([txId]) => txId));
  const others = around.filter((tx) => tx.billId !== null && !inBill.some((own) => own.id === tx.id));
  const elsewhere: BillElsewhere[] = [];
  // Only a purchase in 1× can move to another bill: an instalment's bill comes from its purchase.
  const movable = extra.filter((line) => !line.installmentId);
  const { pairs: away } = matchBill(others, movable);
  for (const [txId, lineId] of away) {
    const tx = others.find((item) => item.id === txId)!;
    const line = movable.find((item) => item.id === lineId)!;
    const bankDue = dueDateOfBill.get(tx.billId!);
    if (bankDue) elsewhere.push({ lineId, description: line.description, amount: line.amount, bankDueDate: bankDue });
  }
  return {
    kind,
    bankTotal: bankTotal === null ? null : round2(bankTotal),
    bankDueDate,
    count: inBill.filter(isBillPurchase).length,
    matched: pairs.length,
    missing: missing.map((tx) => ({
      id: tx.id,
      date: dayOfBank(tx),
      description: tx.description,
      amount: round2(tx.amount),
      installment: bankInstallmentLabel(tx),
    })),
    elsewhere,
    onOther: {
      count: onOther.length,
      amount: round2(notHere.filter((tx) => otherIds.has(tx.id)).reduce((total, tx) => total + tx.amount, 0)),
    },
    updatedAt,
  };
}

/** The day that appears most among `dates` (YYYY-MM-DD), or null with none. Ties: the first one given. */
export function commonDay(dates: (string | null | undefined)[]): number | null {
  const count = new Map<number, number>();
  for (const date of dates) {
    if (!date) continue;
    const day = Number(date.slice(8, 10));
    if (day >= 1 && day <= 31) count.set(day, (count.get(day) ?? 0) + 1);
  }
  let best: number | null = null;
  for (const [day, times] of count) if (best === null || times > count.get(best)!) best = day;
  return best;
}
