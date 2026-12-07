import { eq, gt, isNull } from 'drizzle-orm';
import {
  bankAccounts,
  bankInvestments,
  cashSettings,
  investmentBuckets,
  investmentReserves,
  jobRuns,
  reserveAssets,
  reservePlaces,
} from './db/schema';
import type { Database } from './db/types';

/**
 * "Onde está a sua reserva" and several investments (2026-12-07). Runs once, on the first start
 * after the update, in one transaction (a row in `job_runs` is the marker):
 *
 * 1. **The investment of each account** (`investment_reserves`: one ticker and its quotas) becomes
 *    the first row of `reserve_assets`, with the same code and quotas; whoever had partes but no
 *    row gets AUPO11 with no quotas, as the screen showed. Every parte goes to that investment.
 * 2. **Where the reserve was**: each account or investment marked in the banks (`feeds_reserve`)
 *    becomes a place that follows it, with its last balance; without any, a typed "Reserva em
 *    conta" above zero becomes a place of that name with that value.
 *
 * The old columns stay as they were (nothing reads them any more).
 */

export const RESERVE_ASSETS_JOB = 'reserve-assets';
/** The id of the investment that came from `investment_reserves`. */
export const FIRST_ASSET_ID = 'principal';

export interface ReserveAssetsMigrationResult {
  skipped: boolean;
  assets: number;
  places: number;
}

export async function runReserveAssetsMigration(db: Database, now: Date = new Date()): Promise<ReserveAssetsMigrationResult> {
  return db.transaction(async (tx) => {
    const marked = await tx
      .insert(jobRuns)
      .values({ name: RESERVE_ASSETS_JOB, lastRunAt: now })
      .onConflictDoNothing()
      .returning({ name: jobRuns.name });
    if (marked.length === 0) return { skipped: true, assets: 0, places: 0 };

    // 1. The investments.
    const reserves = await tx.select().from(investmentReserves);
    const withParts = await tx.selectDistinct({ userId: investmentBuckets.userId }).from(investmentBuckets);
    const ticker = new Map(reserves.map((row) => [row.userId, row]));
    for (const { userId } of withParts) {
      if (!ticker.has(userId)) ticker.set(userId, { userId, ticker: 'AUPO11', totalQuotas: 0, updatedAt: now });
    }
    const assetRows = [...ticker.values()].map((row) => ({
      userId: row.userId,
      id: FIRST_ASSET_ID,
      name: row.ticker,
      ticker: row.ticker,
      quotas: row.totalQuotas,
      position: 0,
    }));
    if (assetRows.length > 0) await tx.insert(reserveAssets).values(assetRows).onConflictDoNothing();
    await tx.update(investmentBuckets).set({ assetId: FIRST_ASSET_ID }).where(isNull(investmentBuckets.assetId));

    // 2. The places.
    const accounts = await tx.select().from(bankAccounts).where(eq(bankAccounts.feedsReserve, true));
    const investments = await tx.select().from(bankInvestments).where(eq(bankInvestments.feedsReserve, true));
    const fromBanks = new Set([...accounts, ...investments].map((row) => row.userId));
    const position = new Map<string, number>();
    const next = (userId: string) => {
      const value = position.get(userId) ?? 0;
      position.set(userId, value + 1);
      return value;
    };
    const placeRows: (typeof reservePlaces.$inferInsert)[] = [
      ...accounts.map((row) => ({
        userId: row.userId,
        id: `banco-${row.accountId}`,
        name: row.name,
        amount: row.balance,
        amountAt: row.balanceAt ?? now,
        bankAccountId: row.accountId,
        position: next(row.userId),
      })),
      ...investments.map((row) => ({
        userId: row.userId,
        id: `banco-${row.investmentId}`,
        name: row.name,
        amount: row.balance,
        amountAt: row.balanceAt ?? now,
        bankInvestmentId: row.investmentId,
        position: next(row.userId),
      })),
    ];
    const typed = await tx.select().from(cashSettings).where(gt(cashSettings.reserveAccountAmount, 0));
    for (const row of typed) {
      if (fromBanks.has(row.userId)) continue;
      placeRows.push({
        userId: row.userId,
        id: 'reserva-em-conta',
        name: 'Reserva em conta',
        amount: row.reserveAccountAmount,
        amountAt: row.updatedAt ?? now,
        position: next(row.userId),
      });
    }
    if (placeRows.length > 0) await tx.insert(reservePlaces).values(placeRows).onConflictDoNothing();

    return { skipped: false, assets: assetRows.length, places: placeRows.length };
  });
}
