// @vitest-environment node
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { beforeEach, describe, expect, it } from 'vitest';
import { PostgresBudgetRepository } from '../budgetRepository';
import * as schema from '../db/schema';
import type { Database } from '../db/types';
import { FIRST_ASSET_ID, runReserveAssetsMigration } from '../reserveAssetsMigration';
import { PostgresWalletRepository } from '../walletRepository';

/**
 * "Onde está a sua reserva" and several investments reach the accounts that already exist: the
 * one ticker becomes the first investment (with every parte in it), and the reserve in the account
 * — typed, or from the banks marked — becomes the first places of the list.
 */

let db: Database;

beforeEach(async () => {
  const pglite = drizzle({ client: new PGlite(), schema });
  await migrate(pglite, { migrationsFolder: path.join(process.cwd(), 'drizzle') });
  db = pglite;
}, 60_000);

async function person() {
  const id = randomUUID();
  await db.insert(schema.user).values({ id, name: 'Teste', email: `${id}@teste.local` });
  const budget = new PostgresBudgetRepository(db, id);
  const topicId = (await budget.getSettings()).topics[0].id;
  return { id, topicId, wallet: new PostgresWalletRepository(db, id, budget) };
}

describe('runReserveAssetsMigration', () => {
  it('AUPO11 becomes the first investment, with its partes, and the typed reserve a place', async () => {
    const owner = await person();
    await db.insert(schema.investmentReserves).values({ userId: owner.id, ticker: 'AUPO11', totalQuotas: 120 });
    await db
      .insert(schema.investmentBuckets)
      .values({ userId: owner.id, id: 'viagem', name: 'Viagem', topicId: owner.topicId, quotas: 20, position: 0 });
    await db.insert(schema.cashSettings).values({ userId: owner.id, reserveAccountAmount: 3000 });
    await db.insert(schema.priceCache).values({ ticker: 'AUPO11', price: 10, fetchedAt: new Date() });

    // Partes but no ticker saved: AUPO11, as the screen showed, with no quotas.
    const partsOnly = await person();
    await db
      .insert(schema.investmentBuckets)
      .values({ userId: partsOnly.id, id: 'curso', name: 'Curso', topicId: partsOnly.topicId, quotas: 0, position: 0 });

    // Never used the reserve: nothing is made up.
    const nobody = await person();
    await db.insert(schema.cashSettings).values({ userId: nobody.id, reserveAccountAmount: 0 });

    const result = await runReserveAssetsMigration(db);
    expect(result).toEqual({ skipped: false, assets: 2, places: 1 });

    const snapshot = await owner.wallet.getSnapshot();
    expect(snapshot.investments.assets.map((asset) => [asset.id, asset.ticker, asset.heldQuotas])).toEqual([
      [FIRST_ASSET_ID, 'AUPO11', 120],
    ]);
    expect(snapshot.investments.buckets[0]).toMatchObject({ id: 'viagem', assetId: FIRST_ASSET_ID, value: 200 });
    expect(snapshot.cash.places.map((place) => [place.name, place.value, place.source])).toEqual([
      ['Reserva em conta', 3000, 'typed'],
    ]);
    // Same totals as before: 3000 in the account and 100 quotas out of the partes.
    expect(snapshot.cash.report.totalReserve).toBe(4000);

    const other = await partsOnly.wallet.getSnapshot();
    expect(other.investments.assets.map((asset) => [asset.ticker, asset.heldQuotas])).toEqual([['AUPO11', 0]]);
    expect(other.investments.buckets[0].assetId).toBe(FIRST_ASSET_ID);

    const empty = await nobody.wallet.getSnapshot();
    expect(empty.investments.assets).toEqual([]);
    expect(empty.cash.places).toEqual([]);

    // Once only.
    expect(await runReserveAssetsMigration(db)).toEqual({ skipped: true, assets: 0, places: 0 });
  });

  it('the accounts marked in the banks become places that follow them, instead of the typed value', async () => {
    const owner = await person();
    await db.insert(schema.cashSettings).values({ userId: owner.id, reserveAccountAmount: 999 });
    await db.insert(schema.bankConnections).values({ userId: owner.id, itemId: 'item-1', name: 'Nubank' });
    await db.insert(schema.bankAccounts).values({
      userId: owner.id,
      accountId: 'acc-1',
      itemId: 'item-1',
      kind: 'checking',
      name: 'Conta Nubank',
      balance: 1234.5,
      balanceAt: new Date('2026-12-06T10:00:00Z'),
      feedsReserve: true,
    });

    expect(await runReserveAssetsMigration(db)).toMatchObject({ places: 1 });

    const rows = await db.select().from(schema.reservePlaces).where(eq(schema.reservePlaces.userId, owner.id));
    expect(rows).toMatchObject([{ id: 'banco-acc-1', name: 'Conta Nubank', amount: 1234.5, bankAccountId: 'acc-1' }]);
  });
});
