import 'server-only';
import { and, asc, desc, eq, gt, gte, inArray, isNotNull, isNull, lte, ne, notInArray, or, sql } from 'drizzle-orm';
import {
  alertSettingsOf,
  investmentLabel,
  isUsualReserve,
  type BankAccountKind,
  type BankCardDebt,
  type BankConnection,
  type BankConnectionStatus,
  type BankAlertSettings,
  type CategoryChoice,
  type ReviewCard,
  type ReviewTransaction,
  type BankReserve,
  type ReserveSource,
  payerKey,
  type PaybackHistory,
  type LinkedEntry,
  moneySide,
  type MoneySide,
} from '@/lib/banks';
import {
  bankTextOf,
  becameLabel,
  hideDocuments,
  type BankAccountDetails,
  type BankBillDetails,
  type BankData,
  type BankDataTransactions,
  type BankInvestmentDetails,
} from '@/lib/banks/data';
import {
  counterpartName,
  entryDescription,
  IGNORE_LABELS,
  ignoreReason,
  memoryKey,
  nameMemory,
  namesByDocument,
  shortName,
} from '@/lib/banks/review';
import {
  commonDay,
  compareBill,
  fillBillIds,
  type BankBillCheck,
  type BillBankTransaction,
  type BillCapitalLine,
} from '@/lib/banks/cardBill';
import { addDays as shiftDay, daysBetween } from '@/lib/budget/cards';
import { round2 } from '@/lib/budget/money';
import {
  bankAccounts,
  bankBills,
  bankCategoryMemory,
  bankLinks,
  bankConnections,
  bankInvestments,
  bankKeys,
  bankSettings,
  bankTransactions,
  expenses,
  incomes,
  installments,
  reserveAssets,
  reservePlaces,
} from '../db/schema';
import type { Database } from '../db/types';
import { HttpError } from '../httpError';
import { decryptSecret, encryptSecret } from '../secretBox';

export interface StoredAccount {
  accountId: string;
  kind: BankAccountKind;
  name: string;
  balance: number | null;
  currency: string | null;
  balanceAt?: Date | null;
  creditLimit?: number | null;
  availableCredit?: number | null;
  dueDate?: string | null;
  /** The rest Pluggy sends about it, for "Ver tudo do banco". */
  details?: BankAccountDetails;
}

/** A closed bill of a bank card, as the Capital keeps it. */
export interface StoredBill {
  billId: string;
  accountId: string;
  dueDate: string;
  totalAmount: number | null;
  minimumPayment: number | null;
  currency: string | null;
  details: BankBillDetails;
}

/** A tie made by hand from a bank transaction to an entry, with the entry as it is now. */
export interface BankLink extends LinkedEntry {
  transactionId: string;
  /** The side of the check the bank line is on (a "Reembolso" may be tied once on each). */
  side: MoneySide;
  kind: 'expense' | 'income';
  /** A "Reembolso" (an expense the person is owed). */
  reimbursable: boolean;
  /** The bank and day of the transaction. */
  bankName: string;
  date: string;
}

/** The bank line an entry is tied to: its bank and day. */
export interface EntryTie {
  bankName: string;
  date: string;
  transactionId: string;
}

/** A transaction to review, with what the review shows about its account and bank. */
export interface ReviewRow extends ReviewTransaction {
  accountName: string;
  bankName: string;
  capitalCardId: string | null;
  cardLinked: boolean;
  /** What it became in the Capital (null: nobody decided yet). */
  outcome: string | null;
  entryId: string | null;
  entryMonth: string | null;
}

export interface StoredInvestment {
  investmentId: string;
  name: string;
  type: string | null;
  subtype: string | null;
  code?: string | null;
  isin?: string | null;
  quantity?: number | null;
  balance: number | null;
  balanceAt: Date | null;
  details?: BankInvestmentDetails;
}

/** A transaction as the Capital keeps it (`bank_transactions`), without what it became. */
export type StoredTransaction = Omit<
  typeof bankTransactions.$inferInsert,
  'userId' | 'outcome' | 'entryId' | 'createdAt' | 'updatedAt'
>;

/** What the last read of an item said about it. */
export interface ConnectionUpdate {
  status: BankConnectionStatus;
  lastUpdatedAt?: Date | null;
  nextAutoSyncAt?: Date | null;
  consentExpiresAt?: Date | null;
  suggestedName?: string;
  checkedAt?: Date;
  /** The `lastUpdatedAt` whose data was just read in full. */
  syncedUpdateAt?: Date | null;
}

/** A bank the sync looks at: what Pluggy last said and how far the Capital already read. */
export interface SyncedConnection {
  itemId: string;
  status: BankConnectionStatus;
  lastUpdatedAt: Date | null;
  syncedUpdateAt: Date | null;
}

export interface PendingConnection {
  itemId: string;
  authorizeExpiresAt: Date | null;
  createdAt: Date;
}

/** What a later read may change in a known transaction (never what the person decided about it). */
const TRANSACTION_FIELDS = [
  'accountId',
  'date',
  'amount',
  'currency',
  'description',
  'descriptionRaw',
  'type',
  'status',
  'category',
  'operationType',
  'paymentMethod',
  'payerName',
  'payerDocument',
  'receiverName',
  'receiverDocument',
  'merchantName',
  'installmentNumber',
  'totalInstallments',
  'purchaseDate',
  'billId',
] as const;

/** One person's Open Finance: their Pluggy key and the banks (items) they brought. */
export class PostgresBanksRepository {
  constructor(
    private readonly db: Database,
    private readonly userId: string,
  ) {}

  /** What the screen may see of the key: never the Secret. */
  async getKey(): Promise<{ clientId: string; secretHint: string } | null> {
    const [row] = await this.db
      .select({ clientId: bankKeys.clientId, secretHint: bankKeys.secretHint })
      .from(bankKeys)
      .where(eq(bankKeys.userId, this.userId));
    return row ?? null;
  }

  /** The key, decrypted, for the server's own calls to Pluggy. */
  async getCredentials(): Promise<{ clientId: string; clientSecret: string } | null> {
    const [row] = await this.db.select().from(bankKeys).where(eq(bankKeys.userId, this.userId));
    if (!row) return null;
    return { clientId: row.clientId, clientSecret: decryptSecret(row.clientSecret) };
  }

  async saveKey(clientId: string, clientSecret: string): Promise<void> {
    const values = {
      clientId,
      clientSecret: encryptSecret(clientSecret),
      secretHint: clientSecret.slice(-4),
    };
    await this.db
      .insert(bankKeys)
      .values({ userId: this.userId, ...values })
      .onConflictDoUpdate({ target: bankKeys.userId, set: values });
  }

  /** "Desconectar": the key and every bank (their accounts go with them). */
  async deleteAll(): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.delete(bankConnections).where(eq(bankConnections.userId, this.userId));
      await tx.delete(bankKeys).where(eq(bankKeys.userId, this.userId));
    });
  }

  async listConnections(): Promise<BankConnection[]> {
    const rows = await this.db
      .select()
      .from(bankConnections)
      .where(eq(bankConnections.userId, this.userId))
      .orderBy(asc(bankConnections.createdAt));
    const accounts = await this.db
      .select()
      .from(bankAccounts)
      .where(eq(bankAccounts.userId, this.userId))
      .orderBy(asc(bankAccounts.createdAt), asc(bankAccounts.name));
    return rows.map((row) => ({
      itemId: row.itemId,
      name: row.name ?? row.suggestedName ?? (row.status === 'pending' ? 'Banco chegando' : 'Banco'),
      named: row.name !== null,
      status: row.status,
      lastUpdatedAt: row.lastUpdatedAt?.toISOString() ?? null,
      nextAutoSyncAt: row.nextAutoSyncAt?.toISOString() ?? null,
      consentExpiresAt: row.consentExpiresAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      accounts: accounts
        .filter((account) => account.itemId === row.itemId)
        // Never the balance, limit or due date: they stay here for the Reserva only.
        .map((account) => ({ id: account.accountId, kind: account.kind, name: account.name })),
    }));
  }

  /** Every bank past its arrival, for the sync. */
  async connectionsToSync(): Promise<SyncedConnection[]> {
    return this.db
      .select({
        itemId: bankConnections.itemId,
        status: bankConnections.status,
        lastUpdatedAt: bankConnections.lastUpdatedAt,
        syncedUpdateAt: bankConnections.syncedUpdateAt,
      })
      .from(bankConnections)
      .where(and(eq(bankConnections.userId, this.userId), ne(bankConnections.status, 'pending')))
      .orderBy(asc(bankConnections.createdAt));
  }

  /**
   * Keeps what a read brought, by Pluggy's id: new transactions are added, known ones updated
   * (pending → posted), and what the person decided about them is never touched. Answers the ids
   * that were new.
   */
  async upsertTransactions(transactions: StoredTransaction[]): Promise<string[]> {
    const added: string[] = [];
    for (let start = 0; start < transactions.length; start += 200) {
      const chunk = transactions.slice(start, start + 200).map((row) => ({ ...row, userId: this.userId }));
      const rows = await this.db
        .insert(bankTransactions)
        .values(chunk)
        .onConflictDoUpdate({
          target: [bankTransactions.userId, bankTransactions.transactionId],
          set: {
            ...Object.fromEntries(
              TRANSACTION_FIELDS.map((field) => [field, sql.raw(`excluded."${bankTransactions[field].name}"`)]),
            ),
            updatedAt: sql`now()`,
          },
        })
        .returning({ id: bankTransactions.transactionId, added: sql<boolean>`(xmax = 0)` });
      for (const row of rows) if (row.added) added.push(row.id);
    }
    return added;
  }

  /** The investments as the last read brought them (an empty read changes nothing, as with accounts). */
  async replaceInvestments(itemId: string, investments: StoredInvestment[]): Promise<void> {
    if (investments.length === 0) return;
    await this.db.transaction(async (tx) => {
      await tx.delete(bankInvestments).where(
        and(
          eq(bankInvestments.userId, this.userId),
          eq(bankInvestments.itemId, itemId),
          notInArray(
            bankInvestments.investmentId,
            investments.map((investment) => investment.investmentId),
          ),
        ),
      );
      for (const investment of investments) {
        const values = {
          itemId,
          name: investment.name,
          type: investment.type,
          subtype: investment.subtype,
          code: investment.code ?? null,
          isin: investment.isin ?? null,
          quantity: investment.quantity ?? null,
          balance: investment.balance,
          balanceAt: investment.balanceAt,
          ...(investment.details ? { details: investment.details } : {}),
        };
        await tx
          .insert(bankInvestments)
          .values({ userId: this.userId, investmentId: investment.investmentId, ...values })
          .onConflictDoUpdate({ target: [bankInvestments.userId, bankInvestments.investmentId], set: values });
      }
    });
  }

  /**
   * What the Reserva can follow, bank by bank: the accounts and the investments, each saying
   * whether a place of "Onde está a sua reserva" follows it (`marked`) or an investment of the
   * Reserva investida does (`invested`) — nothing counts twice. `total` sums the marked balances.
   */
  async reserve(): Promise<BankReserve> {
    const connections = await this.db
      .select()
      .from(bankConnections)
      .where(and(eq(bankConnections.userId, this.userId), ne(bankConnections.status, 'pending')))
      .orderBy(asc(bankConnections.createdAt));
    const accounts = await this.db
      .select()
      .from(bankAccounts)
      .where(and(eq(bankAccounts.userId, this.userId), ne(bankAccounts.kind, 'card')))
      .orderBy(asc(bankAccounts.name));
    const investments = await this.db
      .select()
      .from(bankInvestments)
      .where(eq(bankInvestments.userId, this.userId))
      .orderBy(asc(bankInvestments.name));
    const places = await this.db
      .select({ account: reservePlaces.bankAccountId, investment: reservePlaces.bankInvestmentId })
      .from(reservePlaces)
      .where(eq(reservePlaces.userId, this.userId));
    const assets = await this.db
      .select({ investment: reserveAssets.bankInvestmentId })
      .from(reserveAssets)
      .where(and(eq(reserveAssets.userId, this.userId), isNotNull(reserveAssets.bankInvestmentId)));
    const markedAccounts = new Set(places.map((row) => row.account).filter(Boolean));
    const markedInvestments = new Set(places.map((row) => row.investment).filter(Boolean));
    const invested = new Set(assets.map((row) => row.investment));

    let total: number | null = null;
    const add = (marked: boolean, balance: number | null) => {
      if (marked) total = round2((total ?? 0) + (balance ?? 0));
    };
    const banks = connections.map((connection) => {
      const sources: ReserveSource[] = [
        ...accounts
          .filter((account) => account.itemId === connection.itemId)
          .map((account) => {
            const marked = markedAccounts.has(account.accountId);
            add(marked, account.balance);
            return {
              id: account.accountId,
              kind: 'account' as const,
              name: account.name,
              detail: account.kind === 'savings' ? 'poupança' : 'conta',
              usual: true,
              balance: account.balance,
              marked,
              invested: false,
            };
          }),
        ...investments
          .filter((investment) => investment.itemId === connection.itemId)
          .map((investment) => {
            const marked = markedInvestments.has(investment.investmentId);
            add(marked, investment.balance);
            const quotaValue = investment.details?.value;
            return {
              id: investment.investmentId,
              kind: 'investment' as const,
              name: investment.name,
              detail: investmentLabel(investment.type, investment.subtype),
              usual: isUsualReserve(investment.type),
              balance: investment.balance,
              marked,
              invested: invested.has(investment.investmentId),
              code: investment.code,
              type: investment.type,
              quantity: investment.quantity,
              quotaValue: typeof quotaValue === 'number' && quotaValue > 0 ? quotaValue : null,
            };
          }),
      ];
      return {
        itemId: connection.itemId,
        name: connection.name ?? connection.suggestedName ?? 'Banco',
        status: connection.status,
        lastUpdatedAt: connection.lastUpdatedAt?.toISOString() ?? null,
        sources,
      };
    });
    return { banks: banks.filter((bank) => bank.sources.length > 0), total };
  }

  /**
   * From before "Onde está a sua reserva" (an app still in cache): exactly these accounts and
   * investments become the places that follow a bank (none: no place follows one). An investment
   * already in the Reserva investida is left out: it never counts twice.
   */
  async setReserveSources(accountIds: string[], investmentIds: string[]): Promise<void> {
    const { banks } = await this.reserve();
    const sources = banks.flatMap((bank) => bank.sources);
    await this.db.transaction(async (tx) => {
      const current = await tx
        .select()
        .from(reservePlaces)
        .where(
          and(
            eq(reservePlaces.userId, this.userId),
            or(isNotNull(reservePlaces.bankAccountId), isNotNull(reservePlaces.bankInvestmentId)),
          ),
        );
      const wanted = new Set([...accountIds, ...investmentIds]);
      const gone = current.filter((place) => !wanted.has(place.bankAccountId ?? place.bankInvestmentId ?? ''));
      if (gone.length > 0) {
        await tx.delete(reservePlaces).where(
          and(
            eq(reservePlaces.userId, this.userId),
            inArray(
              reservePlaces.id,
              gone.map((place) => place.id),
            ),
          ),
        );
      }
      const have = new Set(current.map((place) => place.bankAccountId ?? place.bankInvestmentId));
      const [last] = await tx
        .select({ position: sql<number | null>`max(${reservePlaces.position})` })
        .from(reservePlaces)
        .where(eq(reservePlaces.userId, this.userId));
      let position = (last?.position ?? -1) + 1;
      for (const source of sources) {
        if (!wanted.has(source.id) || have.has(source.id) || source.invested) continue;
        await tx.insert(reservePlaces).values({
          userId: this.userId,
          id: `banco-${source.id}`,
          name: source.name,
          amount: source.balance,
          amountAt: new Date(),
          ...(source.kind === 'account' ? { bankAccountId: source.id } : { bankInvestmentId: source.id }),
          position: position++,
        });
      }
    });
  }

  /**
   * After a read: the places and investments of the Reserva that follow a bank keep its last
   * balance and quotas, for when the bank is gone. Answers the sum of the places that follow one
   * (null: none does).
   */
  async writeReserve(): Promise<number | null> {
    await this.db.execute(sql`
      update reserve_places as p set amount = a.balance, amount_at = coalesce(a.balance_at, now())
      from bank_accounts as a
      where p.user_id = ${this.userId} and a.user_id = p.user_id and a.account_id = p.bank_account_id
        and a.balance is not null`);
    await this.db.execute(sql`
      update reserve_places as p set amount = i.balance, amount_at = coalesce(i.balance_at, now())
      from bank_investments as i
      where p.user_id = ${this.userId} and i.user_id = p.user_id and i.investment_id = p.bank_investment_id
        and i.balance is not null`);
    await this.db.execute(sql`
      update reserve_assets as r set quotas = i.quantity
      from bank_investments as i
      where r.user_id = ${this.userId} and i.user_id = r.user_id and i.investment_id = r.bank_investment_id
        and i.quantity is not null and i.quantity > 0`);
    const rows = await this.db
      .select({ amount: reservePlaces.amount })
      .from(reservePlaces)
      .where(
        and(
          eq(reservePlaces.userId, this.userId),
          or(isNotNull(reservePlaces.bankAccountId), isNotNull(reservePlaces.bankInvestmentId)),
        ),
      );
    if (rows.length === 0) return null;
    return round2(rows.reduce((total, row) => total + (row.amount ?? 0), 0));
  }

  /** What to alert about (the defaults until the person changes anything). */
  async alertSettings(): Promise<BankAlertSettings> {
    const [row] = await this.db
      .select({ alerts: bankSettings.alerts })
      .from(bankSettings)
      .where(eq(bankSettings.userId, this.userId));
    return alertSettingsOf(row?.alerts);
  }

  async saveAlertSettings(alerts: BankAlertSettings): Promise<void> {
    await this.db
      .insert(bankSettings)
      .values({ userId: this.userId, alerts })
      .onConflictDoUpdate({ target: bankSettings.userId, set: { alerts } });
  }

  // -------------------------------------------------------------------------
  // The month's check
  // -------------------------------------------------------------------------

  /**
   * What a month's check reads, whatever was decided about it: every transaction dated from `from`
   * to `to`, and every instalment of a split card purchase of any date (the instalment of a month
   * may have come months before, or not at all yet).
   */
  async reviewTransactions(from: string, to: string): Promise<ReviewRow[]> {
    return this.db
      .select({
        id: bankTransactions.transactionId,
        accountId: bankTransactions.accountId,
        accountKind: bankAccounts.kind,
        accountName: bankAccounts.name,
        capitalCardId: bankAccounts.capitalCardId,
        cardLinked: bankAccounts.cardLinked,
        bankName: sql<string>`coalesce(${bankConnections.name}, ${bankConnections.suggestedName}, 'Banco')`,
        date: bankTransactions.date,
        amount: bankTransactions.amount,
        type: bankTransactions.type,
        description: bankTransactions.description,
        category: bankTransactions.category,
        operationType: bankTransactions.operationType,
        paymentMethod: bankTransactions.paymentMethod,
        payerName: bankTransactions.payerName,
        payerDocument: bankTransactions.payerDocument,
        receiverName: bankTransactions.receiverName,
        receiverDocument: bankTransactions.receiverDocument,
        descriptionRaw: bankTransactions.descriptionRaw,
        merchantName: bankTransactions.merchantName,
        installmentNumber: bankTransactions.installmentNumber,
        totalInstallments: bankTransactions.totalInstallments,
        purchaseDate: bankTransactions.purchaseDate,
        outcome: bankTransactions.outcome,
        entryId: bankTransactions.entryId,
        entryMonth: bankTransactions.entryMonth,
      })
      .from(bankTransactions)
      .innerJoin(
        bankAccounts,
        and(eq(bankAccounts.userId, bankTransactions.userId), eq(bankAccounts.accountId, bankTransactions.accountId)),
      )
      .innerJoin(
        bankConnections,
        and(eq(bankConnections.userId, bankAccounts.userId), eq(bankConnections.itemId, bankAccounts.itemId)),
      )
      .where(
        and(
          eq(bankTransactions.userId, this.userId),
          or(
            and(gte(bankTransactions.date, from), lte(bankTransactions.date, to)),
            and(eq(bankAccounts.kind, 'card'), gt(bankTransactions.totalInstallments, 1)),
          ),
        ),
      )
      .orderBy(desc(bankTransactions.date));
  }

  /**
   * Every transaction that says who is on the other side, for the names the banks told by CPF/CNPJ
   * (`namesByDocument`): one bank names a person, another sends only the CPF.
   */
  async counterparts() {
    return this.db
      .select({
        type: bankTransactions.type,
        payerName: bankTransactions.payerName,
        payerDocument: bankTransactions.payerDocument,
        receiverName: bankTransactions.receiverName,
        receiverDocument: bankTransactions.receiverDocument,
        descriptionRaw: bankTransactions.descriptionRaw,
      })
      .from(bankTransactions)
      .where(
        and(
          eq(bankTransactions.userId, this.userId),
          sql`(${bankTransactions.payerName} is not null or ${bankTransactions.receiverName} is not null or ${bankTransactions.descriptionRaw} like '%|%')`,
        ),
      );
  }

  /**
   * The entries already tied to a bank transaction, with the bank and day of it, by the side of the
   * check that transaction is on: never offered as the duplicate of another line of that side, and
   * shown as taken in "Procurar nos gastos" (or "nas rendas"). A "Reembolso" can be on both: the
   * purchase that went out, and the payback that came in.
   */
  async tiedEntries(): Promise<Record<MoneySide, Map<string, EntryTie>>> {
    const rows = await this.db
      .select({
        entryId: bankTransactions.entryId,
        transactionId: bankTransactions.transactionId,
        date: bankTransactions.date,
        type: bankTransactions.type,
        accountKind: bankAccounts.kind,
        bankName: sql<string>`coalesce(${bankConnections.name}, ${bankConnections.suggestedName}, 'Banco')`,
      })
      .from(bankTransactions)
      .innerJoin(
        bankAccounts,
        and(eq(bankAccounts.userId, bankTransactions.userId), eq(bankAccounts.accountId, bankTransactions.accountId)),
      )
      .innerJoin(
        bankConnections,
        and(eq(bankConnections.userId, bankAccounts.userId), eq(bankConnections.itemId, bankAccounts.itemId)),
      )
      .where(and(eq(bankTransactions.userId, this.userId), sql`${bankTransactions.entryId} is not null`));
    const tied: Record<MoneySide, Map<string, EntryTie>> = { out: new Map(), in: new Map() };
    for (const row of rows) {
      tied[moneySide(row)].set(row.entryId!, { bankName: row.bankName, date: row.date, transactionId: row.transactionId });
    }
    return tied;
  }

  /** The side of the check these transactions (one line) are on, or null when none is here. */
  async sideOf(transactionIds: string[]): Promise<MoneySide | null> {
    if (transactionIds.length === 0) return null;
    const [row] = await this.db
      .select({ type: bankTransactions.type, accountKind: bankAccounts.kind })
      .from(bankTransactions)
      .innerJoin(
        bankAccounts,
        and(eq(bankAccounts.userId, bankTransactions.userId), eq(bankAccounts.accountId, bankTransactions.accountId)),
      )
      .where(and(eq(bankTransactions.userId, this.userId), inArray(bankTransactions.transactionId, transactionIds)))
      .limit(1);
    return row ? moneySide(row) : null;
  }

  /**
   * The ties made by hand ("Procurar nos gastos"), with the entry each points at as it is now — a
   * tie whose entry is gone is left out — and the bank and day of the transaction.
   */
  async links(): Promise<BankLink[]> {
    const rows = await this.db
      .select({
        transactionId: bankLinks.transactionId,
        entryId: bankLinks.entryId,
        month: bankLinks.entryMonth,
        date: bankTransactions.date,
        type: bankTransactions.type,
        accountKind: bankAccounts.kind,
        bankName: sql<string>`coalesce(${bankConnections.name}, ${bankConnections.suggestedName}, 'Banco')`,
        expenseDescription: expenses.description,
        expenseAmount: expenses.amount,
        expenseKind: expenses.categoryKind,
        incomeSource: incomes.source,
        incomeAmount: incomes.amount,
      })
      .from(bankLinks)
      .innerJoin(
        bankTransactions,
        and(eq(bankTransactions.userId, bankLinks.userId), eq(bankTransactions.transactionId, bankLinks.transactionId)),
      )
      .innerJoin(
        bankAccounts,
        and(eq(bankAccounts.userId, bankTransactions.userId), eq(bankAccounts.accountId, bankTransactions.accountId)),
      )
      .innerJoin(
        bankConnections,
        and(eq(bankConnections.userId, bankAccounts.userId), eq(bankConnections.itemId, bankAccounts.itemId)),
      )
      .leftJoin(
        expenses,
        and(eq(expenses.userId, bankLinks.userId), eq(expenses.id, bankLinks.entryId), eq(expenses.month, bankLinks.entryMonth)),
      )
      .leftJoin(
        incomes,
        and(eq(incomes.userId, bankLinks.userId), eq(incomes.id, bankLinks.entryId), eq(incomes.month, bankLinks.entryMonth)),
      )
      .where(eq(bankLinks.userId, this.userId))
      .orderBy(asc(bankLinks.createdAt));
    return rows.flatMap((row): BankLink[] => {
      const base = {
        transactionId: row.transactionId,
        side: moneySide(row),
        entryId: row.entryId,
        month: row.month,
        bankName: row.bankName,
        date: row.date,
      };
      if (row.expenseDescription !== null && row.expenseAmount !== null) {
        return [
          {
            ...base,
            kind: 'expense',
            description: row.expenseDescription,
            amount: row.expenseAmount,
            reimbursable: row.expenseKind === 'reimbursable',
          },
        ];
      }
      if (row.incomeSource !== null && row.incomeAmount !== null) {
        return [{ ...base, kind: 'income', description: row.incomeSource, amount: row.incomeAmount, reimbursable: false }];
      }
      return [];
    });
  }

  /** Ties these transactions (one line) to these entries; tying twice changes nothing. */
  async addLinks(transactionIds: string[], entries: { month: string; entryId: string }[]): Promise<void> {
    const values = transactionIds.flatMap((transactionId) =>
      entries.map((entry) => ({ userId: this.userId, transactionId, entryId: entry.entryId, entryMonth: entry.month })),
    );
    if (values.length > 0) await this.db.insert(bankLinks).values(values).onConflictDoNothing();
  }

  /** An entry was split in two: the bank lines tied by hand to it are tied to the new part too. */
  async followSplit(month: string, entryId: string, partId: string): Promise<void> {
    if (partId === entryId) return;
    const lines = (await this.links()).filter((link) => link.side === 'out' && link.entryId === entryId);
    await this.addLinks([...new Set(lines.map((link) => link.transactionId))], [{ month, entryId: partId }]);
  }

  /** "Desfazer": the line's ties by hand go away (nothing else is touched). */
  async removeLinks(transactionIds: string[]): Promise<void> {
    if (transactionIds.length === 0) return;
    await this.db
      .delete(bankLinks)
      .where(and(eq(bankLinks.userId, this.userId), inArray(bankLinks.transactionId, transactionIds)));
  }

  /** Whether every one of these transactions exists and nobody decided about it yet. */
  async undecided(transactionIds: string[]): Promise<boolean> {
    const rows = await this.db
      .select({ id: bankTransactions.transactionId })
      .from(bankTransactions)
      .where(
        and(
          eq(bankTransactions.userId, this.userId),
          inArray(bankTransactions.transactionId, transactionIds),
          isNull(bankTransactions.outcome),
        ),
      );
    return rows.length === new Set(transactionIds).size;
  }

  /** The bank cards, with the Capital card each is tied to. */
  async reviewCards(): Promise<ReviewCard[]> {
    const rows = await this.db
      .select({
        accountId: bankAccounts.accountId,
        name: bankAccounts.name,
        cardId: bankAccounts.capitalCardId,
        linked: bankAccounts.cardLinked,
        bankName: sql<string>`coalesce(${bankConnections.name}, ${bankConnections.suggestedName}, 'Banco')`,
      })
      .from(bankAccounts)
      .innerJoin(
        bankConnections,
        and(eq(bankConnections.userId, bankAccounts.userId), eq(bankConnections.itemId, bankAccounts.itemId)),
      )
      .where(and(eq(bankAccounts.userId, this.userId), eq(bankAccounts.kind, 'card')))
      .orderBy(asc(bankAccounts.name));
    return rows;
  }

  /**
   * What the bank says about each Capital card: the limit used (the balance of the bank cards tied
   * to it, summed), the limit, and the days of its bills, with when the bank sent it. Only for the
   * Cartão: the limit bar ("No banco: R$ X usados de R$ Y") and "Usar" in the card's form.
   */
  async cardDebts(): Promise<BankCardDebt[]> {
    const rows = await this.db
      .select({
        accountId: bankAccounts.accountId,
        cardId: bankAccounts.capitalCardId,
        balance: bankAccounts.balance,
        balanceAt: bankAccounts.balanceAt,
        creditLimit: bankAccounts.creditLimit,
        dueDate: bankAccounts.dueDate,
      })
      .from(bankAccounts)
      .where(
        and(eq(bankAccounts.userId, this.userId), eq(bankAccounts.kind, 'card'), isNotNull(bankAccounts.capitalCardId)),
      )
      .orderBy(asc(bankAccounts.accountId));
    if (rows.length === 0) return [];
    const bills = await this.db
      .select({ accountId: bankBills.accountId, dueDate: bankBills.dueDate, details: bankBills.details })
      .from(bankBills)
      .where(and(eq(bankBills.userId, this.userId), inArray(bankBills.accountId, rows.map((row) => row.accountId))))
      .orderBy(desc(bankBills.dueDate));

    const byCard = new Map<string, BankCardDebt & { dueDates: (string | null)[]; closingDates: (string | null)[] }>();
    for (const row of rows) {
      if (row.cardId === null) continue;
      const at = row.balanceAt?.toISOString() ?? null;
      const own = bills.filter((bill) => bill.accountId === row.accountId);
      const dueDates = [row.dueDate, ...own.map((bill) => bill.dueDate)];
      const closingDates = own.map((bill) => bill.details.closingDate ?? null);
      const debt = byCard.get(row.cardId);
      if (!debt) {
        byCard.set(row.cardId, {
          cardId: row.cardId,
          amount: row.balance === null ? null : round2(row.balance),
          updatedAt: at,
          creditLimit: row.creditLimit === null ? null : round2(row.creditLimit),
          dueDay: null,
          closingDay: null,
          dueDates,
          closingDates,
        });
        continue;
      }
      debt.amount = row.balance === null ? debt.amount : round2((debt.amount ?? 0) + row.balance);
      debt.creditLimit = row.creditLimit === null ? debt.creditLimit : round2((debt.creditLimit ?? 0) + row.creditLimit);
      // The oldest read of them: the sum is only as fresh as its stalest part.
      debt.updatedAt = debt.updatedAt === null || at === null ? null : at < debt.updatedAt ? at : debt.updatedAt;
      debt.dueDates.push(...dueDates);
      debt.closingDates.push(...closingDates);
    }
    return [...byCard.values()].map(({ dueDates, closingDates, ...debt }) => ({
      ...debt,
      dueDay: commonDay(dueDates),
      closingDay: commonDay(closingDates),
    }));
  }

  /**
   * The bill of a Capital card due on `bill.dueDate`, next to the bank's (see `lib/banks/cardBill`):
   * when the bank already closed a bill due within a week of it, its total and its purchases (by
   * `billId`); otherwise the bank's purchases of the bill's days so far, without a total. Null when no
   * bank card is tied to this card.
   */
  async cardBillCheck(
    cardId: string,
    bill: { dueDate: string; from: string; to: string },
    lines: BillCapitalLine[],
    otherLines: BillCapitalLine[] = [],
  ): Promise<BankBillCheck | null> {
    const accounts = await this.db
      .select({ accountId: bankAccounts.accountId, balanceAt: bankAccounts.balanceAt })
      .from(bankAccounts)
      .where(and(eq(bankAccounts.userId, this.userId), eq(bankAccounts.kind, 'card'), eq(bankAccounts.capitalCardId, cardId)));
    if (accounts.length === 0) return null;
    const accountIds = accounts.map((account) => account.accountId);
    const stamps = accounts.map((account) => account.balanceAt?.toISOString() ?? null);
    const updatedAt = stamps.some((stamp) => stamp === null) ? null : (stamps as string[]).sort()[0] ?? null;

    const bills = await this.db
      .select({
        billId: bankBills.billId,
        accountId: bankBills.accountId,
        dueDate: bankBills.dueDate,
        total: bankBills.totalAmount,
        details: bankBills.details,
      })
      .from(bankBills)
      .where(and(eq(bankBills.userId, this.userId), inArray(bankBills.accountId, accountIds)));
    const dueDateOfBill = new Map(bills.map((item) => [item.billId, item.dueDate]));
    const near = bills.filter((item) => Math.abs(daysBetween(item.dueDate, bill.dueDate)) <= 7);

    const rows = await this.db
      .select({
        id: bankTransactions.transactionId,
        accountId: bankTransactions.accountId,
        date: bankTransactions.date,
        amount: bankTransactions.amount,
        description: bankTransactions.description,
        billId: bankTransactions.billId,
        installmentNumber: bankTransactions.installmentNumber,
        totalInstallments: bankTransactions.totalInstallments,
        purchaseDate: bankTransactions.purchaseDate,
        entryId: bankTransactions.entryId,
      })
      .from(bankTransactions)
      .where(
        and(
          eq(bankTransactions.userId, this.userId),
          inArray(bankTransactions.accountId, accountIds),
          gte(bankTransactions.date, shiftDay(bill.from, -75)),
          lte(bankTransactions.date, shiftDay(bill.to, 75)),
        ),
      );
    const tied = new Map<string, string[]>();
    if (rows.length > 0) {
      const links = await this.db
        .select({ transactionId: bankLinks.transactionId, entryId: bankLinks.entryId })
        .from(bankLinks)
        .where(and(eq(bankLinks.userId, this.userId), inArray(bankLinks.transactionId, rows.map((row) => row.id))));
      for (const link of links) tied.set(link.transactionId, [...(tied.get(link.transactionId) ?? []), link.entryId]);
    }
    const linesOfAccount = (accountId: string): BillBankTransaction[] => rows.filter((row) => row.accountId === accountId).map((row) => ({
      id: row.id,
      date: row.date,
      amount: row.amount,
      description: row.description,
      billId: row.billId,
      installmentNumber: row.installmentNumber,
      totalInstallments: row.totalInstallments,
      purchaseDate: row.purchaseDate,
      entryIds: [...(row.entryId ? [row.entryId] : []), ...(tied.get(row.id) ?? [])],
    }));
    const all = accountIds.flatMap((accountId) =>
      fillBillIds(
        linesOfAccount(accountId),
        bills
          .filter((item) => item.accountId === accountId)
          .map((item) => ({ billId: item.billId, closingDate: item.details.closingDate ?? null })),
      ),
    );

    const names = await this.nameMemory();
    /** What the person called the same shop before, on each purchase missing here. */
    const named = (check: BankBillCheck): BankBillCheck => ({
      ...check,
      missing: check.missing.map((item) => {
        const usedName = names.get(memoryKey(entryDescription(item.description)));
        return usedName ? { ...item, usedName } : item;
      }),
    });

    if (near.length > 0) {
      const ids = new Set(near.map((item) => item.billId));
      return named(compareBill({
        kind: 'closed',
        otherLines,
        inBill: all.filter((tx) => tx.billId !== null && ids.has(tx.billId)),
        around: all,
        lines,
        bankTotal: near.some((item) => item.total === null) ? null : near.reduce((total, item) => total + (item.total ?? 0), 0),
        bankDueDate: near.map((item) => item.dueDate).sort()[0],
        dueDateOfBill,
        updatedAt,
      }));
    }
    // The open bill: what the bank has of the bill's days that is on no closed bill yet. Of an
    // instalment, only the first: the others belong to the bills of the months to come.
    const inOpen = all.filter(
      (tx) =>
        tx.billId === null &&
        (tx.purchaseDate ?? tx.date) >= bill.from &&
        (tx.purchaseDate ?? tx.date) <= bill.to &&
        (tx.installmentNumber === null || tx.installmentNumber <= 1),
    );
    return named(compareBill({
      kind: 'open',
      otherLines,
      inBill: inOpen,
      around: all,
      lines,
      bankTotal: null,
      bankDueDate: null,
      dueDateOfBill,
      updatedAt,
    }));
  }

  /** Ties a bank card to a Capital card (null: "não informado"). */
  async linkCard(accountId: string, cardId: string | null): Promise<void> {
    const updated = await this.db
      .update(bankAccounts)
      .set({ capitalCardId: cardId, cardLinked: true })
      .where(
        and(eq(bankAccounts.userId, this.userId), eq(bankAccounts.accountId, accountId), eq(bankAccounts.kind, 'card')),
      )
      .returning({ id: bankAccounts.accountId });
    if (updated.length === 0) throw new HttpError(404, 'NOT_FOUND', 'Este cartão não está mais no Capital +.');
  }

  /**
   * Takes these transactions for one decision: only the ones nobody decided about yet. False when
   * any of them was already decided (another tap, another device) — and then none is taken.
   */
  async claim(transactionIds: string[]): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const taken = await tx
        .update(bankTransactions)
        .set({ outcome: 'launching' })
        .where(
          and(
            eq(bankTransactions.userId, this.userId),
            inArray(bankTransactions.transactionId, transactionIds),
            isNull(bankTransactions.outcome),
          ),
        )
        .returning({ id: bankTransactions.transactionId });
      if (taken.length === new Set(transactionIds).size) return true;
      await tx
        .update(bankTransactions)
        .set({ outcome: null })
        .where(
          and(
            eq(bankTransactions.userId, this.userId),
            inArray(
              bankTransactions.transactionId,
              taken.map((row) => row.id),
            ),
          ),
        );
      return false;
    });
  }

  /** What the claimed transactions became. */
  async settle(transactionIds: string[], outcome: string, entryId: string | null, entryMonth: string | null): Promise<void> {
    await this.db
      .update(bankTransactions)
      .set({ outcome, entryId, entryMonth })
      .where(
        and(
          eq(bankTransactions.userId, this.userId),
          inArray(bankTransactions.transactionId, transactionIds),
          eq(bankTransactions.outcome, 'launching'),
        ),
      );
  }

  /**
   * "Voltar para conferir": ignored transactions go back to nobody having decided about them. Only
   * ignored ones: false when any of these is not (another device decided first) — and then none is.
   */
  async restore(transactionIds: string[]): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const restored = await tx
        .update(bankTransactions)
        .set({ outcome: null, entryId: null, entryMonth: null })
        .where(
          and(
            eq(bankTransactions.userId, this.userId),
            inArray(bankTransactions.transactionId, transactionIds),
            eq(bankTransactions.outcome, 'ignored'),
          ),
        )
        .returning({ id: bankTransactions.transactionId });
      if (restored.length === new Set(transactionIds).size) return true;
      await tx
        .update(bankTransactions)
        .set({ outcome: 'ignored' })
        .where(
          and(
            eq(bankTransactions.userId, this.userId),
            inArray(
              bankTransactions.transactionId,
              restored.map((row) => row.id),
            ),
          ),
        );
      return false;
    });
  }

  /** Gives claimed transactions back (the launch failed). */
  async release(transactionIds: string[]): Promise<void> {
    await this.db
      .update(bankTransactions)
      .set({ outcome: null })
      .where(
        and(
          eq(bankTransactions.userId, this.userId),
          inArray(bankTransactions.transactionId, transactionIds),
          eq(bankTransactions.outcome, 'launching'),
        ),
      );
  }

  /** What a few transactions add up to (always positive) and the day of the last one: a Pix being reviewed. */
  async paidIn(transactionIds: string[]): Promise<{ amount: number; date: string } | null> {
    const rows = await this.db
      .select({ amount: bankTransactions.amount, date: bankTransactions.date })
      .from(bankTransactions)
      .where(and(eq(bankTransactions.userId, this.userId), inArray(bankTransactions.transactionId, transactionIds)));
    if (rows.length === 0) return null;
    return {
      amount: round2(rows.reduce((sum, row) => sum + Math.abs(row.amount), 0)),
      date: rows.map((row) => row.date).sort()[rows.length - 1],
    };
  }

  /**
   * Who paid back which "Reembolso" before ("Marcar como recebido"): the Pix's payer and the
   * description of the "Reembolso" it settled, for the review to recognise the payer next time.
   */
  async paybackHistory(): Promise<PaybackHistory[]> {
    const rows = await this.db
      .select({
        payerDocument: bankTransactions.payerDocument,
        payerName: bankTransactions.payerName,
        description: expenses.description,
      })
      .from(bankTransactions)
      .innerJoin(
        expenses,
        and(
          eq(expenses.userId, bankTransactions.userId),
          eq(expenses.id, bankTransactions.entryId),
          eq(expenses.month, bankTransactions.entryMonth),
        ),
      )
      .where(and(eq(bankTransactions.userId, this.userId), eq(bankTransactions.outcome, 'reimbursed')));
    // A Pix tied by hand to a "Reembolso" teaches the same.
    const tiedByHand = await this.db
      .select({
        payerDocument: bankTransactions.payerDocument,
        payerName: bankTransactions.payerName,
        description: expenses.description,
      })
      .from(bankLinks)
      .innerJoin(
        bankTransactions,
        and(eq(bankTransactions.userId, bankLinks.userId), eq(bankTransactions.transactionId, bankLinks.transactionId)),
      )
      .innerJoin(
        expenses,
        and(eq(expenses.userId, bankLinks.userId), eq(expenses.id, bankLinks.entryId), eq(expenses.month, bankLinks.entryMonth)),
      )
      .where(
        and(
          eq(bankLinks.userId, this.userId),
          eq(bankTransactions.type, 'CREDIT'),
          eq(expenses.categoryKind, 'reimbursable'),
        ),
      );
    return [...rows, ...tiedByHand].flatMap((row) => {
      const payer = payerKey(row);
      return payer ? [{ payer, description: row.description }] : [];
    });
  }

  async descriptionOf(transactionId: string): Promise<string | null> {
    const [row] = await this.db
      .select({ description: bankTransactions.description })
      .from(bankTransactions)
      .where(and(eq(bankTransactions.userId, this.userId), eq(bankTransactions.transactionId, transactionId)));
    return row?.description ?? null;
  }

  async categoryMemory(): Promise<Map<string, CategoryChoice>> {
    const rows = await this.db.select().from(bankCategoryMemory).where(eq(bankCategoryMemory.userId, this.userId));
    return new Map(
      rows.map((row) => [row.key, { categoryKind: row.categoryKind, ...(row.topicId ? { topicId: row.topicId } : {}) }]),
    );
  }

  /** What the person called the purchases of each shop (`nameMemory`), as their entries say it today. */
  async nameMemory(): Promise<Map<string, string>> {
    const [spent, split] = await Promise.all([
      this.db
        .select({ description: expenses.description, bankDescription: expenses.bankDescription, date: expenses.date })
        .from(expenses)
        .where(
          and(
            eq(expenses.userId, this.userId),
            isNotNull(expenses.bankDescription),
            // The instalments of a purchase carry its name: the purchase itself is read below.
            isNull(expenses.installmentId),
            ne(expenses.description, expenses.bankDescription),
          ),
        ),
      this.db
        .select({
          description: installments.name,
          bankDescription: installments.bankDescription,
          date: sql<string>`coalesce(${installments.purchaseDate}, ${installments.firstDebitDate})::text`,
        })
        .from(installments)
        .where(
          and(
            eq(installments.userId, this.userId),
            isNotNull(installments.bankDescription),
            ne(installments.name, installments.bankDescription),
          ),
        ),
    ]);
    return nameMemory([...spent, ...split].sort((a, b) => b.date.localeCompare(a.date)));
  }

  /** The next transaction that reads like `key` is suggested this category. */
  async remember(key: string, choice: CategoryChoice): Promise<void> {
    if (!key) return;
    const values = { categoryKind: choice.categoryKind, topicId: choice.topicId ?? null };
    await this.db
      .insert(bankCategoryMemory)
      .values({ userId: this.userId, key, ...values })
      .onConflictDoUpdate({ target: [bankCategoryMemory.userId, bankCategoryMemory.key], set: values });
  }

  /** The name each bank shows (the person's, or the suggested one). */
  async connectionNames(): Promise<Map<string, string>> {
    const rows = await this.db
      .select({ itemId: bankConnections.itemId, name: bankConnections.name, suggested: bankConnections.suggestedName })
      .from(bankConnections)
      .where(eq(bankConnections.userId, this.userId));
    return new Map(rows.map((row) => [row.itemId, row.name ?? row.suggested ?? 'Banco']));
  }

  async countTransactions(): Promise<number> {
    const [row] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(bankTransactions)
      .where(eq(bankTransactions.userId, this.userId));
    return row?.count ?? 0;
  }

  async itemIds(): Promise<string[]> {
    const rows = await this.db
      .select({ itemId: bankConnections.itemId })
      .from(bankConnections)
      .where(eq(bankConnections.userId, this.userId));
    return rows.map((row) => row.itemId);
  }

  /** The banks still on their way (the ones that failed are the sync's, which reads them again). */
  async pendingConnections(): Promise<PendingConnection[]> {
    return this.db
      .select({
        itemId: bankConnections.itemId,
        authorizeExpiresAt: bankConnections.authorizeExpiresAt,
        createdAt: bankConnections.createdAt,
      })
      .from(bankConnections)
      .where(and(eq(bankConnections.userId, this.userId), eq(bankConnections.status, 'pending')));
  }

  async addPending(itemId: string, authorizeExpiresAt: Date | null): Promise<void> {
    await this.db
      .insert(bankConnections)
      .values({ userId: this.userId, itemId, status: 'pending', authorizeExpiresAt })
      .onConflictDoNothing();
  }

  async updateConnection(itemId: string, update: ConnectionUpdate): Promise<void> {
    await this.db
      .update(bankConnections)
      .set({
        status: update.status,
        ...(update.lastUpdatedAt !== undefined ? { lastUpdatedAt: update.lastUpdatedAt } : {}),
        ...(update.nextAutoSyncAt !== undefined ? { nextAutoSyncAt: update.nextAutoSyncAt } : {}),
        ...(update.consentExpiresAt !== undefined ? { consentExpiresAt: update.consentExpiresAt } : {}),
        ...(update.suggestedName !== undefined ? { suggestedName: update.suggestedName } : {}),
        ...(update.checkedAt !== undefined ? { checkedAt: update.checkedAt } : {}),
        ...(update.syncedUpdateAt !== undefined ? { syncedUpdateAt: update.syncedUpdateAt } : {}),
        ...(update.status !== 'pending' ? { authorizeExpiresAt: null } : {}),
      })
      .where(and(eq(bankConnections.userId, this.userId), eq(bankConnections.itemId, itemId)));
  }

  /**
   * The accounts as the last read brought them: new ones added, the rest updated, gone ones removed
   * (with their transactions). An empty read changes nothing: a bank never loses every account at
   * once, Pluggy only stumbles.
   */
  async replaceAccounts(itemId: string, accounts: StoredAccount[]): Promise<void> {
    if (accounts.length === 0) return;
    await this.db.transaction(async (tx) => {
      const ids = accounts.map((account) => account.accountId);
      await tx
        .delete(bankAccounts)
        .where(
          and(
            eq(bankAccounts.userId, this.userId),
            eq(bankAccounts.itemId, itemId),
            notInArray(bankAccounts.accountId, ids),
          ),
        );
      for (const account of accounts) {
        const values = {
          itemId,
          kind: account.kind,
          name: account.name,
          balance: account.balance,
          currency: account.currency,
          balanceAt: account.balanceAt ?? null,
          creditLimit: account.creditLimit ?? null,
          availableCredit: account.availableCredit ?? null,
          dueDate: account.dueDate ?? null,
          ...(account.details ? { details: account.details } : {}),
        };
        await tx
          .insert(bankAccounts)
          .values({ userId: this.userId, accountId: account.accountId, ...values })
          .onConflictDoUpdate({ target: [bankAccounts.userId, bankAccounts.accountId], set: values });
      }
    });
  }

  /**
   * The closed bills of one card as the last read brought them, by Pluggy's id. A bill Pluggy no
   * longer sends stays (it is history), and an empty read changes nothing.
   */
  async replaceBills(accountId: string, bills: StoredBill[]): Promise<void> {
    if (bills.length === 0) return;
    for (const bill of bills) {
      const values = {
        accountId,
        dueDate: bill.dueDate,
        totalAmount: bill.totalAmount,
        minimumPayment: bill.minimumPayment,
        currency: bill.currency,
        details: bill.details,
        updatedAt: new Date(),
      };
      await this.db
        .insert(bankBills)
        .values({ userId: this.userId, billId: bill.billId, ...values })
        .onConflictDoUpdate({ target: [bankBills.userId, bankBills.billId], set: values });
    }
  }

  // -------------------------------------------------------------------------
  // "Ver tudo do banco": everything one bank sent (balances, limits and bills included)
  // -------------------------------------------------------------------------

  /** Everything one bank sent but its transactions; 404 when the bank is not this person's. */
  async bankData(itemId: string): Promise<BankData> {
    const [connection] = await this.db
      .select()
      .from(bankConnections)
      .where(and(eq(bankConnections.userId, this.userId), eq(bankConnections.itemId, itemId)));
    if (!connection) throw new HttpError(404, 'NOT_FOUND', 'Este banco não está mais no Capital +.');
    const accounts = await this.db
      .select()
      .from(bankAccounts)
      .where(and(eq(bankAccounts.userId, this.userId), eq(bankAccounts.itemId, itemId)))
      .orderBy(asc(bankAccounts.createdAt), asc(bankAccounts.name));
    const accountIds = accounts.map((account) => account.accountId);
    const bills = accountIds.length
      ? await this.db
          .select()
          .from(bankBills)
          .where(and(eq(bankBills.userId, this.userId), inArray(bankBills.accountId, accountIds)))
          .orderBy(desc(bankBills.dueDate))
      : [];
    const perBill = accountIds.length
      ? await this.db
          .select({ billId: bankTransactions.billId, count: sql<number>`count(*)::int` })
          .from(bankTransactions)
          .where(
            and(
              eq(bankTransactions.userId, this.userId),
              inArray(bankTransactions.accountId, accountIds),
              isNotNull(bankTransactions.billId),
            ),
          )
          .groupBy(bankTransactions.billId)
      : [];
    const months = accountIds.length
      ? await this.db
          .select({ month: sql<string>`to_char(${bankTransactions.date}, 'YYYY-MM')`, count: sql<number>`count(*)::int` })
          .from(bankTransactions)
          .where(and(eq(bankTransactions.userId, this.userId), inArray(bankTransactions.accountId, accountIds)))
          .groupBy(sql`1`)
          .orderBy(sql`1`)
      : [];
    const investments = await this.db
      .select()
      .from(bankInvestments)
      .where(and(eq(bankInvestments.userId, this.userId), eq(bankInvestments.itemId, itemId)))
      .orderBy(desc(bankInvestments.balance), asc(bankInvestments.name));

    const iso = (date: Date | null) => date?.toISOString() ?? null;
    const billCounts = new Map(perBill.map((row) => [row.billId, row.count]));
    const accountView = (account: (typeof accounts)[number]) => ({
      id: account.accountId,
      kind: account.kind,
      name: account.name,
      balance: account.balance,
      balanceAt: iso(account.balanceAt),
      currency: account.currency,
      details: account.details,
    });
    return {
      connection: {
        itemId: connection.itemId,
        name: connection.name ?? connection.suggestedName ?? (connection.status === 'pending' ? 'Banco chegando' : 'Banco'),
        status: connection.status,
        lastUpdatedAt: iso(connection.lastUpdatedAt),
        nextAutoSyncAt: iso(connection.nextAutoSyncAt),
        consentExpiresAt: iso(connection.consentExpiresAt),
        createdAt: connection.createdAt.toISOString(),
        checkedAt: iso(connection.checkedAt),
      },
      accounts: accounts.filter((account) => account.kind !== 'card').map(accountView),
      cards: accounts
        .filter((account) => account.kind === 'card')
        .map((account) => ({
          ...accountView(account),
          creditLimit: account.creditLimit,
          availableCredit: account.availableCredit,
          dueDate: account.dueDate,
          bills: bills
            .filter((bill) => bill.accountId === account.accountId)
            .map((bill) => ({
              id: bill.billId,
              dueDate: bill.dueDate,
              total: bill.totalAmount,
              minimumPayment: bill.minimumPayment,
              currency: bill.currency,
              details: bill.details,
              transactions: billCounts.get(bill.billId) ?? 0,
            })),
        })),
      investments: investments.map((investment) => ({
        id: investment.investmentId,
        name: investment.name,
        type: investment.type,
        subtype: investment.subtype,
        code: investment.code,
        isin: investment.isin,
        quantity: investment.quantity,
        balance: investment.balance,
        balanceAt: iso(investment.balanceAt),
        details: investment.details,
      })),
      transactionMonths: months.map((row) => row.month),
      transactionCount: months.reduce((sum, row) => sum + row.count, 0),
    };
  }

  /**
   * Every transaction one bank sent in a month (YYYY-MM), the latest first, with what it became in
   * the Capital. No CPF/CNPJ goes out: the other side is a name or nothing, and the bank's texts
   * have their documents hidden.
   */
  async bankDataTransactions(itemId: string, month: string): Promise<BankDataTransactions> {
    if (!(await this.hasConnection(itemId))) {
      throw new HttpError(404, 'NOT_FOUND', 'Este banco não está mais no Capital +.');
    }
    const [year, monthNumber] = month.split('-').map(Number);
    const from = `${month}-01`;
    const to = `${month}-${String(new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()).padStart(2, '0')}`;
    const rows = await this.db
      .select({
        transaction: bankTransactions,
        accountName: bankAccounts.name,
        accountKind: bankAccounts.kind,
        billDueDate: bankBills.dueDate,
        expenseDescription: expenses.description,
        incomeSource: incomes.source,
        planName: installments.name,
      })
      .from(bankTransactions)
      .innerJoin(
        bankAccounts,
        and(eq(bankAccounts.userId, bankTransactions.userId), eq(bankAccounts.accountId, bankTransactions.accountId)),
      )
      .leftJoin(bankBills, and(eq(bankBills.userId, bankTransactions.userId), eq(bankBills.billId, bankTransactions.billId)))
      .leftJoin(
        expenses,
        and(
          eq(expenses.userId, bankTransactions.userId),
          eq(expenses.id, bankTransactions.entryId),
          eq(expenses.month, bankTransactions.entryMonth),
        ),
      )
      .leftJoin(
        incomes,
        and(
          eq(incomes.userId, bankTransactions.userId),
          eq(incomes.id, bankTransactions.entryId),
          eq(incomes.month, bankTransactions.entryMonth),
        ),
      )
      .leftJoin(
        installments,
        and(
          eq(installments.userId, bankTransactions.userId),
          eq(installments.id, bankTransactions.entryId),
          eq(bankTransactions.outcome, 'plan'),
        ),
      )
      .where(
        and(
          eq(bankTransactions.userId, this.userId),
          eq(bankAccounts.itemId, itemId),
          gte(bankTransactions.date, from),
          lte(bankTransactions.date, to),
        ),
      )
      .orderBy(desc(bankTransactions.date), asc(bankTransactions.description));

    const tiedByHand = new Map<string, string[]>();
    for (const link of await this.links()) {
      const list = tiedByHand.get(link.transactionId) ?? [];
      list.push(link.description);
      tiedByHand.set(link.transactionId, list);
    }
    const known = namesByDocument(await this.counterparts());

    return {
      month,
      transactions: rows.map(({ transaction: t, accountName, accountKind, billDueDate, ...entry }) => {
        const description = hideDocuments(t.description);
        const name = counterpartName(t, known);
        const document = t.type === 'CREDIT' ? t.payerDocument : t.receiverDocument;
        const hand = tiedByHand.get(t.transactionId) ?? [];
        const decided = entry.expenseDescription ?? entry.incomeSource ?? entry.planName;
        const leftOut = ignoreReason({ ...t, id: t.transactionId, accountKind });
        return {
          id: t.transactionId,
          accountId: t.accountId,
          accountName,
          accountKind,
          date: t.date,
          amount: t.amount,
          currency: t.currency,
          description,
          bankText: bankTextOf(description, t.descriptionRaw),
          type: t.type,
          status: t.status,
          category: t.category,
          operationType: t.operationType,
          paymentMethod: t.paymentMethod,
          counterpart: name ? hideDocuments(shortName(name, document)) : null,
          merchant: t.merchantName ? hideDocuments(t.merchantName) : null,
          installment:
            (t.totalInstallments ?? 0) > 1
              ? { number: t.installmentNumber, total: t.totalInstallments!, purchaseDate: t.purchaseDate }
              : null,
          billDueDate: billDueDate ?? null,
          became: {
            label: becameLabel(t.outcome, hand.length, leftOut ? IGNORE_LABELS[leftOut] : null),
            entries: [...(decided ? [decided] : []), ...hand],
          },
        };
      }),
    };
  }

  /** The person's own name for a bank; null goes back to the suggestion. */
  async rename(itemId: string, name: string | null): Promise<void> {
    const updated = await this.db
      .update(bankConnections)
      .set({ name })
      .where(and(eq(bankConnections.userId, this.userId), eq(bankConnections.itemId, itemId)))
      .returning({ itemId: bankConnections.itemId });
    if (updated.length === 0) throw new HttpError(404, 'NOT_FOUND', 'Este banco não está mais no Capital +.');
  }

  async deleteConnections(itemIds: string[]): Promise<void> {
    if (itemIds.length === 0) return;
    await this.db
      .delete(bankConnections)
      .where(and(eq(bankConnections.userId, this.userId), inArray(bankConnections.itemId, itemIds)));
  }

  async hasConnection(itemId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ itemId: bankConnections.itemId })
      .from(bankConnections)
      .where(and(eq(bankConnections.userId, this.userId), eq(bankConnections.itemId, itemId)));
    return row !== undefined;
  }
}
