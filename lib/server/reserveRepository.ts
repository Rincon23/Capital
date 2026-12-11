import { and, asc, eq, inArray, isNotNull, ne, or, sql } from 'drizzle-orm';
import {
  summarizePlace,
  type BankBalance,
  type ReservePlaceSummary,
} from '../budget/cash';
import { createId } from '../budget/id';
import {
  fullParts,
  fullPartsMessage,
  isPriceStale,
  marketKeyOf,
  normalizeCnpj,
  quotasForAmount,
  summarizeAsset,
  summarizeInvestments,
  type BankHolding,
  type InvestmentSummary,
} from '../budget/investments';
import { round2 } from '../budget/money';
import type { Expense, InvestmentBucket, PriceQuote, ReserveAsset, ReservePlace } from '../budget/types';
import type { AllocateInput } from '../storage/wallet';
import type { PostgresBudgetRepository } from './budgetRepository';
import {
  bankAccounts,
  bankConnections,
  bankInvestments,
  investmentBuckets,
  priceCache,
  reserveAssets,
  reservePlaces,
} from './db/schema';
import type { Database } from './db/types';
import { HttpError } from './httpError';
import { checkQuota, QUOTAS } from './quotas';
import { CVM_PREFIX, fetchQuote, fetchQuotes, normalizeTicker, QuoteUnavailableError, type FetchedQuote } from './quotes';

/** The code a new account's first investment suggests (the owner's choice: AUPO11). */
export const DEFAULT_TICKER = 'AUPO11';

/** A cached B3 price older than this is refreshed the next time the Reserva is opened. */
const AUTO_REFRESH_MINUTES = 15;
/** A fund's quota changes once a day: asking the Invest + every few hours is plenty. */
const AUTO_REFRESH_FUND_MINUTES = 3 * 60;
/** How long opening the Reserva waits for those refreshes before showing the cached prices. */
const AUTO_REFRESH_WAIT_MS = 4_000;

const MAX_PLACES = 30;
const MAX_ASSETS = 20;

/** What the Reserva shows of the banks, read once per snapshot. */
interface BankLookup {
  accounts: Map<string, BankBalance>;
  investments: Map<string, BankHolding>;
}

/**
 * The Reserva's own tables, for one user: where the emergency reserve is kept ("Onde está a sua
 * reserva": `reserve_places`) and the investments of the Reserva investida (`reserve_assets`) with
 * their partes da reserva (`investment_buckets`). "Separar" and "Retirar" write an expense, so
 * they run inside the budget repository's transaction.
 */
export class PostgresReserveRepository {
  constructor(
    private readonly db: Database,
    private readonly userId: string,
    private readonly budget: PostgresBudgetRepository,
  ) {}

  // -------------------------------------------------------------------------
  // Reads
  // -------------------------------------------------------------------------

  async listAssets(): Promise<ReserveAsset[]> {
    const rows = await this.db
      .select()
      .from(reserveAssets)
      .where(eq(reserveAssets.userId, this.userId))
      .orderBy(asc(reserveAssets.position), asc(reserveAssets.createdAt));
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      ...(row.ticker ? { ticker: row.ticker } : {}),
      ...(row.cnpj ? { cnpj: row.cnpj } : {}),
      ...(row.bankInvestmentId ? { bankInvestmentId: row.bankInvestmentId } : {}),
      quotas: row.quotas,
      ...(row.manualPrice !== null ? { manualPrice: row.manualPrice } : {}),
      ...(row.manualValue !== null ? { manualValue: row.manualValue } : {}),
      ...(row.manualAt ? { manualAt: row.manualAt.toISOString() } : {}),
    }));
  }

  async listBuckets(): Promise<InvestmentBucket[]> {
    const rows = await this.db
      .select()
      .from(investmentBuckets)
      .where(eq(investmentBuckets.userId, this.userId))
      .orderBy(asc(investmentBuckets.position));
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      ...(row.topicId ? { topicId: row.topicId } : {}),
      ...(row.assetId ? { assetId: row.assetId } : {}),
      quotas: row.quotas,
    }));
  }

  async listPlaces(): Promise<ReservePlace[]> {
    const rows = await this.db
      .select()
      .from(reservePlaces)
      .where(eq(reservePlaces.userId, this.userId))
      .orderBy(asc(reservePlaces.position), asc(reservePlaces.createdAt));
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      amount: row.amount,
      ...(row.amountAt ? { amountAt: row.amountAt.toISOString() } : {}),
      ...(row.bankAccountId ? { bankAccountId: row.bankAccountId } : {}),
      ...(row.bankInvestmentId ? { bankInvestmentId: row.bankInvestmentId } : {}),
    }));
  }

  /** Every investment and place of the reserve, valued. Never waits long for a live quote. */
  async summary(): Promise<{ investments: InvestmentSummary; places: ReservePlaceSummary[] }> {
    const [assets, buckets, places] = await Promise.all([this.listAssets(), this.listBuckets(), this.listPlaces()]);
    const bank = await this.bankLookup(
      places.flatMap((place) => (place.bankAccountId ? [place.bankAccountId] : [])),
      [
        ...places.flatMap((place) => (place.bankInvestmentId ? [place.bankInvestmentId] : [])),
        ...assets.flatMap((asset) => (asset.bankInvestmentId ? [asset.bankInvestmentId] : [])),
      ],
    );
    const quotes = await this.currentQuotes(assets, buckets);
    return {
      investments: summarizeInvestments(assets, buckets, quotes, bank.investments),
      places: places.map((place) =>
        summarizePlace(
          place,
          (place.bankAccountId
            ? bank.accounts.get(place.bankAccountId)
            : place.bankInvestmentId
              ? bank.investments.get(place.bankInvestmentId)
              : null) ?? null,
        ),
      ),
    };
  }

  /** The accounts and investments the banks sent, of the ids asked, with the bank's name. */
  private async bankLookup(accountIds: string[], investmentIds: string[]): Promise<BankLookup> {
    const lookup: BankLookup = { accounts: new Map(), investments: new Map() };
    if (accountIds.length === 0 && investmentIds.length === 0) return lookup;
    const connections = await this.db
      .select({ itemId: bankConnections.itemId, name: bankConnections.name, suggested: bankConnections.suggestedName })
      .from(bankConnections)
      .where(eq(bankConnections.userId, this.userId));
    const bankName = new Map(connections.map((row) => [row.itemId, row.name ?? row.suggested ?? 'Banco']));
    if (accountIds.length > 0) {
      const rows = await this.db
        .select()
        .from(bankAccounts)
        .where(and(eq(bankAccounts.userId, this.userId), inArray(bankAccounts.accountId, accountIds)));
      for (const row of rows) {
        lookup.accounts.set(row.accountId, {
          bankName: bankName.get(row.itemId) ?? 'Banco',
          name: row.name,
          balance: row.balance,
          readAt: row.balanceAt?.toISOString() ?? null,
        });
      }
    }
    if (investmentIds.length > 0) {
      const rows = await this.db
        .select()
        .from(bankInvestments)
        .where(and(eq(bankInvestments.userId, this.userId), inArray(bankInvestments.investmentId, investmentIds)));
      for (const row of rows) {
        const value = row.details?.value;
        const day = row.details?.date;
        lookup.investments.set(row.investmentId, {
          investmentId: row.investmentId,
          name: row.name,
          bankName: bankName.get(row.itemId) ?? 'Banco',
          quantity: row.quantity,
          quotaValue: typeof value === 'number' && value > 0 ? value : null,
          balance: row.balance,
          date: typeof day === 'string' ? day.slice(0, 10) : null,
          readAt: row.balanceAt?.toISOString() ?? null,
        });
      }
    }
    return lookup;
  }

  private async readQuotes(keys: string[]): Promise<Map<string, PriceQuote>> {
    const quotes = new Map<string, PriceQuote>();
    if (keys.length === 0) return quotes;
    const rows = await this.db.select().from(priceCache).where(inArray(priceCache.ticker, keys));
    for (const row of rows) {
      quotes.set(row.ticker, {
        ticker: row.ticker,
        price: row.price,
        fetchedAt: row.fetchedAt.toISOString(),
        ...(row.quoteDate ? { quoteDate: row.quoteDate } : {}),
        ...(row.name ? { name: row.name } : {}),
        ...(row.source === 'b3' || row.source === 'yahoo' || row.source === 'cvm' ? { source: row.source } : {}),
      });
    }
    return quotes;
  }

  /**
   * The cached prices, refreshed first when they are old and the investment holds something — the
   * sources are free, so nobody has to press "Atualizar". A slow or failed refresh never blocks
   * the screen: after AUTO_REFRESH_WAIT_MS the cached prices are shown, and the refresh still
   * lands in the cache.
   */
  private async currentQuotes(assets: ReserveAsset[], buckets: InvestmentBucket[]): Promise<Map<string, PriceQuote>> {
    const keys = [...new Set(assets.map(marketKeyOf).filter((key): key is string => !!key))];
    const cached = await this.readQuotes(keys);
    const now = new Date();
    const holding = new Set(
      assets
        .filter(
          (asset) =>
            (asset.quotas ?? 0) > 0 || !!asset.bankInvestmentId || buckets.some((bucket) => bucket.assetId === asset.id),
        )
        .map(marketKeyOf)
        .filter((key): key is string => !!key),
    );
    const old = keys.filter((key) => {
      if (!holding.has(key)) return false;
      const minutes = key.startsWith(CVM_PREFIX) ? AUTO_REFRESH_FUND_MINUTES : AUTO_REFRESH_MINUTES;
      return isPriceStale(cached.get(key)?.fetchedAt, now, minutes);
    });
    if (old.length === 0) return cached;

    const refreshed = this.storeQuotes(old).catch(() => new Map<string, PriceQuote>());
    let timer: ReturnType<typeof setTimeout> | undefined;
    const gaveUp = new Promise<Map<string, PriceQuote>>((resolve) => {
      timer = setTimeout(() => resolve(new Map()), AUTO_REFRESH_WAIT_MS);
    });
    const fresh = await Promise.race([refreshed, gaveUp]);
    clearTimeout(timer);
    return new Map([...cached, ...fresh]);
  }

  /** Asks the quote service (the Invest +) and caches what it answered, for every account. */
  private async storeQuotes(keys: string[]): Promise<Map<string, PriceQuote>> {
    const found = await fetchQuotes(keys);
    const stored = new Map<string, PriceQuote>();
    for (const quote of found.values()) stored.set(quote.ticker, await this.storeQuote(quote));
    return stored;
  }

  private async storeQuote(quote: FetchedQuote): Promise<PriceQuote> {
    // The service may answer from its own cache: the price keeps the time it was really fetched.
    const fetchedAt = quote.fetchedAt ? new Date(quote.fetchedAt) : new Date();
    const values = {
      price: quote.price,
      name: quote.name ?? null,
      source: quote.source,
      quoteDate: quote.quoteDate ?? null,
      fetchedAt,
    };
    await this.db
      .insert(priceCache)
      .values({ ticker: quote.ticker, ...values })
      .onConflictDoUpdate({ target: priceCache.ticker, set: values });
    return {
      ticker: quote.ticker,
      price: quote.price,
      fetchedAt: fetchedAt.toISOString(),
      ...(quote.quoteDate ? { quoteDate: quote.quoteDate } : {}),
      ...(quote.name ? { name: quote.name } : {}),
      source: quote.source,
    };
  }

  /**
   * "Atualizar": every investment's price from the quote service. Says why when nothing came; a
   * fund whose quota the CVM does not have yet keeps the bank's or the typed one.
   */
  async refreshPrices(): Promise<void> {
    const assets = await this.listAssets();
    const keys = [...new Set(assets.map(marketKeyOf).filter((key): key is string => !!key))];
    if (keys.length === 0) return;
    if (keys.length === 1) {
      await this.storeQuote(await fetchQuote(keys[0]));
      return;
    }
    const stored = await this.storeQuotes(keys);
    if (stored.size === 0) {
      throw new QuoteUnavailableError('Não consegui as cotações agora. Tente de novo em instantes.');
    }
  }

  // -------------------------------------------------------------------------
  // "Onde está a sua reserva"
  // -------------------------------------------------------------------------

  async savePlace(place: ReservePlace): Promise<void> {
    const [existing] = await this.db
      .select()
      .from(reservePlaces)
      .where(and(eq(reservePlaces.userId, this.userId), eq(reservePlaces.id, place.id)));
    const now = new Date();
    let amount = place.amount === null ? null : round2(place.amount);
    let amountAt = existing && existing.amount === amount ? existing.amountAt : now;

    if (place.bankAccountId) {
      const [account] = await this.db
        .select()
        .from(bankAccounts)
        .where(
          and(
            eq(bankAccounts.userId, this.userId),
            eq(bankAccounts.accountId, place.bankAccountId),
            ne(bankAccounts.kind, 'card'),
          ),
        );
      if (!account) throw new HttpError(404, 'NOT_FOUND', 'Essa conta do banco não está mais conectada.');
      await this.refuseTwice({ placeId: place.id, bankAccountId: place.bankAccountId });
      amount = account.balance ?? amount;
      amountAt = account.balanceAt ?? now;
    } else if (place.bankInvestmentId) {
      const [investment] = await this.db
        .select()
        .from(bankInvestments)
        .where(and(eq(bankInvestments.userId, this.userId), eq(bankInvestments.investmentId, place.bankInvestmentId)));
      if (!investment) throw new HttpError(404, 'NOT_FOUND', 'Esse investimento do banco não está mais conectado.');
      await this.refuseTwice({ placeId: place.id, bankInvestmentId: place.bankInvestmentId });
      amount = investment.balance ?? amount;
      amountAt = investment.balanceAt ?? now;
    }

    const values = {
      name: place.name.trim(),
      amount,
      amountAt,
      bankAccountId: place.bankAccountId ?? null,
      bankInvestmentId: place.bankInvestmentId ?? null,
    };
    if (existing) {
      await this.db
        .update(reservePlaces)
        .set(values)
        .where(and(eq(reservePlaces.userId, this.userId), eq(reservePlaces.id, place.id)));
      return;
    }
    const [last] = await this.db
      .select({
        position: sql<number | null>`max(${reservePlaces.position})`,
        count: sql<number>`count(*)`.mapWith(Number),
      })
      .from(reservePlaces)
      .where(eq(reservePlaces.userId, this.userId));
    checkQuota(last?.count ?? 0, MAX_PLACES, `Dá para ter até ${MAX_PLACES} lugares na reserva.`);
    await this.db
      .insert(reservePlaces)
      .values({ userId: this.userId, id: place.id, position: (last?.position ?? -1) + 1, ...values });
  }

  async deletePlace(id: string): Promise<void> {
    await this.db.delete(reservePlaces).where(and(eq(reservePlaces.userId, this.userId), eq(reservePlaces.id, id)));
  }

  /**
   * Nothing a bank sent counts twice: an account is one place, and an investment is either a place
   * or an investment of the Reserva investida, never both.
   */
  private async refuseTwice(link: {
    placeId?: string;
    assetId?: string;
    bankAccountId?: string;
    bankInvestmentId?: string;
  }): Promise<void> {
    if (link.bankAccountId) {
      const [other] = await this.db
        .select({ id: reservePlaces.id })
        .from(reservePlaces)
        .where(
          and(
            eq(reservePlaces.userId, this.userId),
            eq(reservePlaces.bankAccountId, link.bankAccountId),
            ne(reservePlaces.id, link.placeId ?? ''),
          ),
        );
      if (other) throw new HttpError(409, 'ALREADY_IN_RESERVE', 'Essa conta já está na reserva: ela não conta duas vezes.');
    }
    if (link.bankInvestmentId) {
      const [place] = await this.db
        .select({ id: reservePlaces.id })
        .from(reservePlaces)
        .where(
          and(
            eq(reservePlaces.userId, this.userId),
            eq(reservePlaces.bankInvestmentId, link.bankInvestmentId),
            ne(reservePlaces.id, link.placeId ?? ''),
          ),
        );
      const [asset] = await this.db
        .select({ id: reserveAssets.id })
        .from(reserveAssets)
        .where(
          and(
            eq(reserveAssets.userId, this.userId),
            eq(reserveAssets.bankInvestmentId, link.bankInvestmentId),
            ne(reserveAssets.id, link.assetId ?? ''),
          ),
        );
      if (place || asset) {
        throw new HttpError(
          409,
          'ALREADY_IN_RESERVE',
          asset
            ? 'Esse investimento já está na reserva investida: ele não conta duas vezes.'
            : 'Esse investimento já está em "Onde está a sua reserva": ele não conta duas vezes.',
        );
      }
    }
  }

  // -------------------------------------------------------------------------
  // The investments
  // -------------------------------------------------------------------------

  async saveAsset(asset: ReserveAsset): Promise<void> {
    const [existing] = await this.db
      .select()
      .from(reserveAssets)
      .where(and(eq(reserveAssets.userId, this.userId), eq(reserveAssets.id, asset.id)));
    const ticker = asset.ticker ? normalizeTicker(asset.ticker) || null : null;
    const cnpj = ticker ? null : normalizeCnpj(asset.cnpj);
    if (asset.cnpj && !ticker && !cnpj) throw new HttpError(400, 'INVALID_INPUT', 'O CNPJ do fundo tem 14 números.');

    let quotas = asset.quotas;
    if (asset.bankInvestmentId) {
      const [investment] = await this.db
        .select()
        .from(bankInvestments)
        .where(and(eq(bankInvestments.userId, this.userId), eq(bankInvestments.investmentId, asset.bankInvestmentId)));
      if (!investment) throw new HttpError(404, 'NOT_FOUND', 'Esse investimento do banco não está mais conectado.');
      await this.refuseTwice({ assetId: asset.id, bankInvestmentId: asset.bankInvestmentId });
      // The bank's quotas are kept too, for when the bank is gone.
      if (investment.quantity !== null && investment.quantity > 0) quotas = investment.quantity;
    }
    if (quotas === null) {
      const [part] = await this.db
        .select({ id: investmentBuckets.id })
        .from(investmentBuckets)
        .where(and(eq(investmentBuckets.userId, this.userId), eq(investmentBuckets.assetId, asset.id)));
      if (part) {
        throw new HttpError(
          400,
          'ASSET_HAS_PARTS',
          'Este investimento tem partes da reserva, que são contadas em cotas: informe as cotas.',
        );
      }
    }

    const manualPrice = asset.manualPrice !== undefined && asset.manualPrice > 0 ? asset.manualPrice : null;
    const manualValue = quotas === null && asset.manualValue !== undefined ? round2(asset.manualValue) : null;
    const typedChanged =
      !existing || existing.manualPrice !== manualPrice || existing.manualValue !== manualValue;
    const values = {
      name: asset.name.trim(),
      ticker,
      cnpj,
      bankInvestmentId: asset.bankInvestmentId ?? null,
      quotas: quotas === null ? null : Math.max(0, quotas),
      manualPrice,
      manualValue,
      manualAt: manualPrice === null && manualValue === null ? null : typedChanged ? new Date() : existing?.manualAt ?? new Date(),
    };
    if (existing) {
      await this.db
        .update(reserveAssets)
        .set(values)
        .where(and(eq(reserveAssets.userId, this.userId), eq(reserveAssets.id, asset.id)));
      return;
    }
    const [last] = await this.db
      .select({
        position: sql<number | null>`max(${reserveAssets.position})`,
        count: sql<number>`count(*)`.mapWith(Number),
      })
      .from(reserveAssets)
      .where(eq(reserveAssets.userId, this.userId));
    checkQuota(last?.count ?? 0, MAX_ASSETS, `Dá para ter até ${MAX_ASSETS} investimentos na reserva.`);
    await this.db
      .insert(reserveAssets)
      .values({ userId: this.userId, id: asset.id, position: (last?.position ?? -1) + 1, ...values });
  }

  /** The investment goes, and its partes with it (their expenses stay in the months). */
  /**
   * Deletes an investment. Never with quotas in its partes: they are money the budget already
   * spent, so they leave only by "Retirar" (with its estorno). Empty partes go with it.
   */
  async deleteAsset(id: string): Promise<void> {
    const parts = await this.db
      .select({ name: investmentBuckets.name, quotas: investmentBuckets.quotas })
      .from(investmentBuckets)
      .where(and(eq(investmentBuckets.userId, this.userId), eq(investmentBuckets.assetId, id)));
    const full = fullParts(parts);
    if (full.length > 0) throw new HttpError(400, 'ASSET_HAS_PARTS', fullPartsMessage(full));
    await this.db.transaction(async (tx) => {
      await tx
        .delete(investmentBuckets)
        .where(and(eq(investmentBuckets.userId, this.userId), eq(investmentBuckets.assetId, id)));
      await tx.delete(reserveAssets).where(and(eq(reserveAssets.userId, this.userId), eq(reserveAssets.id, id)));
    });
  }

  /** "Comprar ou vender": quotas bought (positive) or sold (negative), as typed. */
  async tradeAssetQuotas(id: string, delta: number): Promise<void> {
    const asset = await this.requireAsset(id);
    if (asset.bankInvestmentId) {
      const [investment] = await this.db
        .select({ quantity: bankInvestments.quantity })
        .from(bankInvestments)
        .where(and(eq(bankInvestments.userId, this.userId), eq(bankInvestments.investmentId, asset.bankInvestmentId)));
      if (investment && investment.quantity !== null && investment.quantity > 0) {
        throw new HttpError(400, 'QUOTAS_FROM_BANK', 'As cotas deste investimento vêm do banco e se atualizam sozinhas.');
      }
    }
    const current = asset.quotas ?? 0;
    const total = current + delta;
    if (total < 0) {
      throw new HttpError(
        400,
        'NOT_ENOUGH_QUOTAS',
        `Você tem ${round2(current)} cotas de ${asset.name}; não dá para vender ${Math.abs(delta)}.`,
      );
    }
    await this.db
      .update(reserveAssets)
      .set({ quotas: total })
      .where(and(eq(reserveAssets.userId, this.userId), eq(reserveAssets.id, id)));
  }

  /** From before several investments (an app still in cache): the code of the first one. */
  async setTicker(ticker: string): Promise<void> {
    const normalized = normalizeTicker(ticker);
    if (!normalized || normalized.startsWith(CVM_PREFIX)) {
      throw new HttpError(400, 'INVALID_INPUT', 'Informe o código do ativo.');
    }
    const first = await this.firstAsset();
    if (!first) {
      await this.saveAsset({ id: createId(), name: normalized, ticker: normalized, quotas: 0 });
      return;
    }
    await this.db
      .update(reserveAssets)
      .set({ ticker: normalized, cnpj: null, ...(first.name === first.ticker ? { name: normalized } : {}) })
      .where(and(eq(reserveAssets.userId, this.userId), eq(reserveAssets.id, first.id)));
  }

  /** From before several investments: buys or sells quotas of the first one. */
  async tradeQuotas(delta: number): Promise<void> {
    let first = await this.firstAsset();
    if (!first) {
      await this.saveAsset({ id: createId(), name: DEFAULT_TICKER, ticker: DEFAULT_TICKER, quotas: 0 });
      first = await this.firstAsset();
    }
    await this.tradeAssetQuotas((first as ReserveAsset).id, delta);
  }

  private async firstAsset(): Promise<ReserveAsset | undefined> {
    return (await this.listAssets())[0];
  }

  private async requireAsset(id: string): Promise<ReserveAsset> {
    const asset = (await this.listAssets()).find((item) => item.id === id);
    if (!asset) throw new HttpError(404, 'NOT_FOUND', 'Esse investimento não está mais na reserva.');
    return asset;
  }

  // -------------------------------------------------------------------------
  // Partes da reserva, "Separar / Retirar"
  // -------------------------------------------------------------------------

  async saveBucket(bucket: InvestmentBucket): Promise<void> {
    const [existing] = await this.db
      .select({ assetId: investmentBuckets.assetId })
      .from(investmentBuckets)
      .where(and(eq(investmentBuckets.userId, this.userId), eq(investmentBuckets.id, bucket.id)));
    // An app from before several investments sends none: the parte stays where it was, or goes to the first.
    const assetId = bucket.assetId ?? existing?.assetId ?? (await this.firstAsset())?.id;
    if (!assetId) throw new HttpError(400, 'NO_ASSET', 'Adicione um investimento antes de criar uma parte da reserva.');
    const asset = await this.requireAsset(assetId);
    if (asset.quotas === null) {
      throw new HttpError(
        400,
        'ASSET_WITHOUT_QUOTAS',
        `${asset.name} não tem cotas informadas: uma parte da reserva é contada em cotas.`,
      );
    }
    const values = {
      name: bucket.name,
      topicId: bucket.topicId ?? null,
      assetId,
      quotas: bucket.quotas,
    };
    const [last] = await this.db
      .select({
        position: sql<number | null>`max(${investmentBuckets.position})`,
        others: sql<number>`count(*) filter (where ${investmentBuckets.id} <> ${bucket.id})`.mapWith(Number),
      })
      .from(investmentBuckets)
      .where(eq(investmentBuckets.userId, this.userId));
    checkQuota(last?.others ?? 0, QUOTAS.buckets, `Dá para ter até ${QUOTAS.buckets} partes da reserva.`);
    await this.db
      .insert(investmentBuckets)
      .values({ userId: this.userId, id: bucket.id, position: (last?.position ?? -1) + 1, ...values })
      .onConflictDoUpdate({ target: [investmentBuckets.userId, investmentBuckets.id], set: values });
  }

  async deleteBucket(id: string): Promise<void> {
    await this.db
      .delete(investmentBuckets)
      .where(and(eq(investmentBuckets.userId, this.userId), eq(investmentBuckets.id, id)));
  }

  /**
   * "Separar / Retirar": moves `amount` between "fora das partes" and a parte, in quotas of the
   * parte's investment at its current price. Separating charges the parte's category, exactly as
   * the bot did; taking money back out is the same operation backwards — the quotas go back to
   * "fora das partes" and the category is credited, as a negative expense, so the month stops
   * showing money the person did not spend after all. Both halves happen in one transaction.
   */
  async allocate(input: AllocateInput): Promise<void> {
    const [bucket] = await this.db
      .select()
      .from(investmentBuckets)
      .where(and(eq(investmentBuckets.userId, this.userId), eq(investmentBuckets.id, input.bucketId)));
    if (!bucket) throw new HttpError(404, 'NOT_FOUND', 'Essa parte da reserva não existe mais.');
    if (!bucket.topicId) {
      throw new HttpError(
        400,
        'BUCKET_WITHOUT_TOPIC',
        `A parte "${bucket.name}" da reserva não está ligada a nenhuma categoria. Edite-a antes de separar ou retirar.`,
      );
    }
    const assetId = bucket.assetId ?? (await this.firstAsset())?.id;
    if (!assetId) throw new HttpError(404, 'NOT_FOUND', 'O investimento desta parte não existe mais.');
    const asset = await this.requireAsset(assetId);
    const bank = asset.bankInvestmentId
      ? (await this.bankLookup([], [asset.bankInvestmentId])).investments.get(asset.bankInvestmentId) ?? null
      : null;
    const key = marketKeyOf(asset);
    const quote = key ? (await this.readQuotes([key])).get(key) ?? null : null;
    const { price } = summarizeAsset(asset, [], quote, bank);
    if (price === null) {
      throw new HttpError(
        409,
        'NO_QUOTE',
        `Sem a cota de ${asset.name}. Atualize, ou informe o valor da cota, antes de separar ou retirar.`,
      );
    }

    const out = input.direction === 'out';
    const quotas = quotasForAmount(input.amount, price);
    // What the parte holds, in reais as the screen shows it: taking all of it out is allowed even
    // when the rounding of the cents asks for a sliver more than its quotas.
    if (out && round2(input.amount) > round2(bucket.quotas * price)) {
      throw new HttpError(
        400,
        'NOT_ENOUGH_QUOTAS',
        `A parte "${bucket.name}" tem ${round2(bucket.quotas * price)} em ${asset.name}; não dá para retirar ${round2(input.amount)}.`,
      );
    }

    const expense: Expense = {
      id: createId(),
      categoryKind: 'topic',
      topicId: bucket.topicId,
      description: out ? `${asset.name} (retirada)` : asset.name,
      amount: out ? -round2(input.amount) : round2(input.amount),
      date: input.date,
      singleInstallmentCard: false,
      source: 'investment',
    };

    // Whatever is left worth less than half a cent is a leftover of the rounding: the parte is empty.
    let remaining = Math.max(0, out ? bucket.quotas - quotas : bucket.quotas + quotas);
    if (out && round2(remaining * price) === 0) remaining = 0;

    await this.budget.writeWith(async ({ tx, addExpense }) => {
      await tx
        .update(investmentBuckets)
        .set({ quotas: remaining, assetId })
        .where(and(eq(investmentBuckets.userId, this.userId), eq(investmentBuckets.id, bucket.id)));
      await addExpense(input.month, expense);
    });
  }
}

/**
 * The market codes someone's reserve holds (B3 codes and "CVM:<cnpj>"), for the background job that
 * keeps their prices fresh.
 */
export async function heldMarketKeys(db: Database): Promise<string[]> {
  const rows = await db
    .selectDistinct({ ticker: reserveAssets.ticker, cnpj: reserveAssets.cnpj })
    .from(reserveAssets)
    .where(or(isNotNull(reserveAssets.ticker), isNotNull(reserveAssets.cnpj)));
  return [...new Set(rows.map((row) => marketKeyOf({ ticker: row.ticker ?? undefined, cnpj: row.cnpj ?? undefined })))].filter(
    (key): key is string => !!key,
  );
}
