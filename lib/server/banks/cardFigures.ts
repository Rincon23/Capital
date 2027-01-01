import 'server-only';
import { and, eq, gte, inArray, isNotNull, lt } from 'drizzle-orm';
import type { BankCardFigures } from '../../budget/bankCards';
import { addDays as shiftDay } from '../../budget/cards';
import { round2 } from '../../budget/money';
import { mayUseModule } from '../../modules';
import { userAccess } from '../access';
import { bankAccounts, bankBills, bankTransactions, user } from '../db/schema';
import type { Database } from '../db/types';

/**
 * What the bank says about each Capital card tied to a bank card (see `lib/budget/bankCards`).
 * Empty for an account without the Bancos module, even with old bank data of its own.
 */
export async function readBankCards(db: Database, userId: string, today: string): Promise<BankCardFigures[]> {
  const accounts = await db
    .select({
      accountId: bankAccounts.accountId,
      cardId: bankAccounts.capitalCardId,
      balance: bankAccounts.balance,
      balanceAt: bankAccounts.balanceAt,
      limit: bankAccounts.creditLimit,
      available: bankAccounts.availableCredit,
    })
    .from(bankAccounts)
    .where(and(eq(bankAccounts.userId, userId), eq(bankAccounts.kind, 'card'), isNotNull(bankAccounts.capitalCardId)));
  if (accounts.length === 0) return [];
  const [person] = await db.select({ email: user.email }).from(user).where(eq(user.id, userId));
  if (!mayUseModule(await userAccess(db, userId, person?.email ?? null), 'banks')) return [];

  const ids = accounts.map((account) => account.accountId);
  const [bills, payments] = await Promise.all([
    db
      .select({ accountId: bankBills.accountId, dueDate: bankBills.dueDate, total: bankBills.totalAmount })
      .from(bankBills)
      .where(and(eq(bankBills.userId, userId), inArray(bankBills.accountId, ids))),
    db
      .select({ accountId: bankTransactions.accountId, date: bankTransactions.date, amount: bankTransactions.amount })
      .from(bankTransactions)
      .where(
        and(
          eq(bankTransactions.userId, userId),
          inArray(bankTransactions.accountId, ids),
          lt(bankTransactions.amount, 0),
          gte(bankTransactions.date, shiftDay(today, -40)),
        ),
      ),
  ]);

  return [...new Set(accounts.map((account) => account.cardId!))].map((cardId) => {
    const own = accounts.filter((account) => account.cardId === cardId);
    const has = (row: { accountId: string }) => own.some((account) => account.accountId === row.accountId);
    const every = <T>(values: (T | null)[]) => (values.some((value) => value === null) ? null : (values as T[]));
    const total = (values: number[] | null) => values && round2(values.reduce((sum, value) => sum + value, 0));
    return {
      cardId,
      balance: total(every(own.map((account) => account.balance))),
      limit: total(every(
          own.map(({ balance, available, limit }) =>
            balance !== null && available !== null ? balance + available : limit,
          ),
        )),
      updatedAt: every(own.map((account) => account.balanceAt?.toISOString() ?? null))?.sort()[0] ?? null,
      bills: bills.filter(has),
      payments: payments.filter(has).map(({ date, amount }) => ({ date, amount: -amount })),
    };
  });
}
