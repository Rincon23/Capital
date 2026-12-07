import { round2, sum } from './money';
import type { CashSettings, Month, ReservePlace } from './types';

/**
 * The cash report (bot spec §4.10): how much reserve there is, how much the card and the
 * instalment plans owe, and how far that is from the reserve I want to have.
 *
 * ```
 * valorTotalReserva = lugares da reserva + reserva investida fora das partes
 * dividaTotal       = dividaCartao + dividaParcelado           (ambas negativas)
 * reservaPrevista   = custoMensalDesempregado × multiplicador
 * gapReserva        = valorTotalReserva + dividaTotal − reservaPrevista
 * ```
 */

export interface CashReportInput {
  settings: CashSettings;
  /** The places of the reserve ("Onde está a sua reserva"), summed. */
  reserveAccount: number;
  /** Value of the investments in no parte (fora das partes). */
  investedReserve: number;
  /** Card bill of the open month, as a negative number. */
  cardDebt: number;
  /** What the instalment plans still owe, as a negative number. */
  installmentDebt: number;
  /** Which competence the card bill came from, so the screen can say it. */
  cardMonth: Month;
}

export interface CashReport {
  /** The places of the reserve, summed ("Onde está a sua reserva"). */
  reserveAccount: number;
  investedReserve: number;
  totalReserve: number;
  cardDebt: number;
  cardMonth: Month;
  installmentDebt: number;
  totalDebt: number;
  /** Monthly cost of the "no income" scenario. */
  monthlyCost: number;
  multiplier: number;
  expectedReserve: number;
  /** Positive: the reserve is already there. Negative: this much is missing. */
  gap: number;
}

export const DEFAULT_RESERVE_MULTIPLIER = 6;

export function createDefaultCashSettings(): CashSettings {
  return {
    emergencyCosts: [],
    reserveMultiplier: DEFAULT_RESERVE_MULTIPLIER,
  };
}

export function monthlyEmergencyCost(settings: Pick<CashSettings, 'emergencyCosts'>): number {
  return sum(settings.emergencyCosts.map((cost) => cost.amount));
}

export function computeCashReport(input: CashReportInput): CashReport {
  const { settings } = input;
  const reserveAccount = round2(input.reserveAccount);
  const investedReserve = round2(input.investedReserve);
  const totalReserve = round2(reserveAccount + investedReserve);
  const cardDebt = round2(input.cardDebt);
  const installmentDebt = round2(input.installmentDebt);
  const totalDebt = round2(cardDebt + installmentDebt);
  const monthlyCost = monthlyEmergencyCost(settings);
  const multiplier = settings.reserveMultiplier || DEFAULT_RESERVE_MULTIPLIER;
  const expectedReserve = round2(monthlyCost * multiplier);

  return {
    reserveAccount,
    investedReserve,
    totalReserve,
    cardDebt,
    cardMonth: input.cardMonth,
    installmentDebt,
    totalDebt,
    monthlyCost,
    multiplier,
    expectedReserve,
    gap: round2(totalReserve + totalDebt - expectedReserve),
  };
}

// ---------------------------------------------------------------------------
// "Onde está a sua reserva"
// ---------------------------------------------------------------------------

/** What a bank sent about the account or investment a place follows. */
export interface BankBalance {
  /** The bank's name in the Capital. */
  bankName: string;
  /** The bank's own name for the account or investment. */
  name: string;
  balance: number | null;
  /** When the Capital last read the bank (ISO). */
  readAt: string | null;
}

export interface ReservePlaceSummary extends ReservePlace {
  /** What counts: the bank's balance when the place follows one, else as typed; null: não informado. */
  value: number | null;
  /** Where the value came from. */
  source: 'typed' | 'bank';
  /** The bank's name, when the place follows one. */
  bankName: string | null;
  /** Tied to a bank that is no longer connected: `value` is the last one that came. */
  bankGone: boolean;
  /** When the value is of (ISO), when known. */
  valueAt: string | null;
}

export function summarizePlace(place: ReservePlace, bank: BankBalance | null): ReservePlaceSummary {
  const tied = !!(place.bankAccountId || place.bankInvestmentId);
  if (tied && bank) {
    return {
      ...place,
      value: bank.balance ?? place.amount,
      source: 'bank',
      bankName: bank.bankName,
      bankGone: false,
      valueAt: bank.readAt ?? place.amountAt ?? null,
    };
  }
  return {
    ...place,
    value: place.amount,
    source: tied ? 'bank' : 'typed',
    bankName: null,
    bankGone: tied,
    valueAt: place.amountAt ?? null,
  };
}

/** The places summed; "não informado" counts as nothing. */
export function sumPlaces(places: Pick<ReservePlaceSummary, 'value'>[]): number {
  return round2(sum(places.map((place) => place.value ?? 0)));
}
