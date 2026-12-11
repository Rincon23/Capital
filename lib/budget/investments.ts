import { round2 } from './money';
import type { InvestmentBucket, PriceQuote, PriceSource, ReserveAsset } from './types';

/**
 * The Reserva investida: one or more investments (AUPO11 by default, a fund that is not on B3…),
 * each worth its quotas × the value of one quota, and split into partes da reserva (never
 * "baldes"). Each parte holds quotas of one investment; whatever is in no parte is "fora das
 * partes", the only part that counts as emergency money in the cash report.
 *
 * The value of one quota comes, in this order, from the market (B3 by the code, the CVM by the
 * fund's CNPJ — both through the Invest +), from the bank the investment is tied to, or as typed.
 * An investment whose quotas are not known is only a balance (the bank's or typed): it counts
 * whole and takes no partes.
 */

/** A B3 quote older than this is shown with a warning ("desatualizada"). */
export const PRICE_STALE_MINUTES = 60;
/** A fund's quota is of one day, published a day or two later: older than this is old. */
export const FUND_QUOTE_STALE_DAYS = 7;
/** The bank's values are old when the bank sent nothing for this long (as in lib/banks/health). */
export const BANK_QUOTE_STALE_HOURS = 48;

export function quotaValue(quotas: number, price: number): number {
  return round2(quotas * price);
}

/** Quotas of one investment that are in no parte. Can go negative if over-allocated. */
export function freeQuotasOf(totalQuotas: number, buckets: Pick<InvestmentBucket, 'quotas'>[]): number {
  const allocated = buckets.reduce((total, bucket) => total + bucket.quotas, 0);
  return totalQuotas - allocated;
}

/** Below this a parte counts as empty (fractions of quotas left by rounding). */
export const EMPTY_PART_QUOTAS = 1e-9;

/** The partes that still hold quotas: an investment with any of them can't be deleted. */
export function fullParts<T extends Pick<InvestmentBucket, 'quotas'>>(parts: T[]): T[] {
  return parts.filter((part) => part.quotas > EMPTY_PART_QUOTAS);
}

/**
 * Why an investment can't be deleted yet, in the same words on the screen and in the server's
 * answer: "Este investimento tem 2 partes da reserva: Metas (65,84 cotas) e Conhecimentos (8,13
 * cotas). …"
 */
export function fullPartsMessage(parts: Pick<InvestmentBucket, 'name' | 'quotas'>[]): string {
  const items = parts.map((part) => {
    const digits = part.quotas < 0.01 ? 4 : 2;
    const quotas = part.quotas.toLocaleString('pt-BR', { maximumFractionDigits: digits });
    return `${part.name} (${quotas} ${part.quotas === 1 ? 'cota' : 'cotas'})`;
  });
  const list = items.length === 1 ? items[0] : `${items.slice(0, -1).join(', ')} e ${items[items.length - 1]}`;
  const count = parts.length === 1 ? '1 parte da reserva' : `${parts.length} partes da reserva`;
  return `Este investimento tem ${count}: ${list}. Retire o dinheiro das partes em “Separar / Retirar” antes de excluir.`;
}

/** How many quotas `amount` buys at `price`. Fractional, like the spreadsheet. */
export function quotasForAmount(amount: number, price: number): number {
  if (!(price > 0)) return 0;
  return amount / price;
}

/** "12.345.678/0001-90" (or the bare digits) → "12345678000190"; null when it is not 14 digits. */
export function normalizeCnpj(text: string | null | undefined): string | null {
  const digits = (text ?? '').replace(/\D/g, '');
  return digits.length === 14 ? digits : null;
}

/** "12345678000190" → "12.345.678/0001-90". */
export function formatCnpj(cnpj: string): string {
  const digits = cnpj.replace(/\D/g, '');
  if (digits.length !== 14) return cnpj;
  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
}

/** The key of an investment's market quote in the price cache: the B3 code, or "CVM:<cnpj>". */
export function marketKeyOf(asset: Pick<ReserveAsset, 'ticker' | 'cnpj'>): string | null {
  if (asset.ticker) return asset.ticker.trim().toUpperCase();
  if (asset.cnpj) return `CVM:${asset.cnpj}`;
  return null;
}

/** What a bank sent about the investment one of the reserve's follows (Open Finance). */
export interface BankHolding {
  investmentId: string;
  /** The bank's own name for the investment. */
  name: string;
  /** The bank's name in the Capital. */
  bankName: string;
  /** Quotas held, when the bank says. */
  quantity: number | null;
  /** The value of one quota, when the bank says. */
  quotaValue: number | null;
  /** The balance (net of taxes), when the bank says. */
  balance: number | null;
  /** The day the bank's values are of (YYYY-MM-DD), when it says. */
  date: string | null;
  /** When the Capital last read the bank (ISO). */
  readAt: string | null;
}

/** Where the value of one quota came from. */
export type AssetPriceSource = PriceSource | 'bank' | 'manual';

export interface AssetSummary extends ReserveAsset {
  /** The quotas counted: the bank's when it sends them, else as typed; null: only a balance. */
  heldQuotas: number | null;
  quotasFromBank: boolean;
  /** The value of one quota; null when no source has one (or it is only a balance). */
  price: number | null;
  /** Where the price (or, for a balance, the value) came from; null when there is none. */
  priceSource: AssetPriceSource | null;
  /** When it is of: an ISO timestamp (B3, Yahoo, typed, read from the bank) or YYYY-MM-DD (CVM). */
  priceAt: string | null;
  /** The market's name for it (from B3 or the CVM), when known. */
  marketName: string | null;
  /** The bank it is tied to, when it is. */
  bankName: string | null;
  /** A CNPJ is given but the CVM's quota did not come (yet). */
  waitingMarket: boolean;
  stale: boolean;
  /** Whether there is a value at all (a price, or a balance). */
  hasValue: boolean;
  /** Its whole value (0 without one). */
  value: number;
  /** Quotas in no parte (0 when it is only a balance). */
  freeQuotas: number;
  /** The value in no parte: the part that counts in the emergency reserve. */
  freeValue: number;
}

export interface InvestmentBucketSummary extends InvestmentBucket {
  value: number;
  /** The name of the investment it holds quotas of. */
  assetName: string;
}

export interface InvestmentSummary {
  assets: AssetSummary[];
  buckets: InvestmentBucketSummary[];
  /** Every investment, partes included. */
  totalValue: number;
  /** Every investment's value in no parte — the only part that counts in the cash report. */
  freeValue: number;
}

export function isPriceStale(
  fetchedAt: string | null | undefined,
  now: Date = new Date(),
  maxAgeMinutes = PRICE_STALE_MINUTES,
): boolean {
  if (!fetchedAt) return true;
  const age = now.getTime() - new Date(fetchedAt).getTime();
  return !Number.isFinite(age) || age > maxAgeMinutes * 60_000;
}

function daysOld(day: string, now: Date): number {
  const then = new Date(`${day.slice(0, 10)}T12:00:00Z`).getTime();
  return (now.getTime() - then) / 86_400_000;
}

export function summarizeAsset(
  asset: ReserveAsset,
  buckets: InvestmentBucket[],
  quote: PriceQuote | null,
  bank: BankHolding | null,
  now: Date = new Date(),
): AssetSummary {
  const bankQuotas = bank && bank.quantity !== null && bank.quantity > 0 ? bank.quantity : null;
  const heldQuotas = bankQuotas ?? asset.quotas;
  const quotasFromBank = bankQuotas !== null;
  const marketKey = marketKeyOf(asset);
  const bankRead = bank?.readAt ?? null;
  const bankStale = bank ? isPriceStale(bankRead, now, BANK_QUOTE_STALE_HOURS * 60) : false;

  const base = {
    ...asset,
    heldQuotas,
    quotasFromBank,
    marketName: quote?.name ?? null,
    bankName: bank?.bankName ?? null,
    waitingMarket: !!asset.cnpj && !quote,
  };

  // Only a balance: the bank's, or as typed. It counts whole and takes no partes.
  if (heldQuotas === null) {
    const fromBank = bank && bank.balance !== null;
    const value = fromBank ? round2(bank.balance as number) : asset.manualValue ?? null;
    return {
      ...base,
      price: null,
      priceSource: value === null ? null : fromBank ? 'bank' : 'manual',
      priceAt: fromBank ? bankRead : asset.manualAt ?? null,
      stale: fromBank ? bankStale : false,
      hasValue: value !== null,
      value: value ?? 0,
      freeQuotas: 0,
      freeValue: value ?? 0,
    };
  }

  let price: number | null = null;
  let priceSource: AssetPriceSource | null = null;
  let priceAt: string | null = null;
  let stale = false;
  if (quote && quote.price > 0 && marketKey) {
    price = quote.price;
    priceSource = quote.source ?? (asset.ticker ? 'b3' : 'cvm');
    if (priceSource === 'cvm') {
      priceAt = quote.quoteDate ?? quote.fetchedAt;
      stale = daysOld(priceAt, now) > FUND_QUOTE_STALE_DAYS;
    } else {
      priceAt = quote.fetchedAt;
      stale = isPriceStale(quote.fetchedAt, now);
    }
  } else if (bank && bank.quotaValue !== null && bank.quotaValue > 0) {
    price = bank.quotaValue;
    priceSource = 'bank';
    priceAt = bankRead;
    stale = bankStale;
  } else if (asset.manualPrice !== undefined && asset.manualPrice > 0) {
    price = asset.manualPrice;
    priceSource = 'manual';
    priceAt = asset.manualAt ?? null;
  }

  const mine = buckets.filter((bucket) => bucket.assetId === asset.id);
  const freeQuotas = freeQuotasOf(heldQuotas, mine);
  return {
    ...base,
    price,
    priceSource,
    priceAt,
    stale: price !== null && stale,
    hasValue: price !== null,
    value: price === null ? 0 : quotaValue(heldQuotas, price),
    freeQuotas,
    freeValue: price === null ? 0 : quotaValue(freeQuotas, price),
  };
}

/**
 * Every investment with its value, and every parte with the value of its quotas. `quotes` is keyed
 * by `marketKeyOf`, `banks` by the bank investment's id.
 */
export function summarizeInvestments(
  assets: ReserveAsset[],
  buckets: InvestmentBucket[],
  quotes: Map<string, PriceQuote>,
  banks: Map<string, BankHolding>,
  now: Date = new Date(),
): InvestmentSummary {
  const summaries = assets.map((asset) => {
    const key = marketKeyOf(asset);
    const bank = asset.bankInvestmentId ? banks.get(asset.bankInvestmentId) ?? null : null;
    return summarizeAsset(asset, buckets, key ? quotes.get(key) ?? null : null, bank, now);
  });
  const byId = new Map(summaries.map((asset) => [asset.id, asset]));
  return {
    assets: summaries,
    buckets: buckets.map((bucket) => {
      const asset = bucket.assetId ? byId.get(bucket.assetId) : undefined;
      return {
        ...bucket,
        assetName: asset?.name ?? '',
        value: asset && asset.price !== null ? quotaValue(bucket.quotas, asset.price) : 0,
      };
    }),
    totalValue: round2(summaries.reduce((total, asset) => total + asset.value, 0)),
    freeValue: round2(summaries.reduce((total, asset) => total + asset.freeValue, 0)),
  };
}
