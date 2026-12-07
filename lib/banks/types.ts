/**
 * Open Finance through Meu Pluggy: what the screens see. Each bank the person brings is one
 * Pluggy "item" (one authorization at meu.pluggy.ai); its accounts and cards come with it.
 */

/**
 * - `pending`: created, waiting for the authorization or for the first data (about 2 minutes);
 * - `ok`: the data arrived;
 * - `error`: Pluggy's last update of this bank failed (it tries again by itself);
 * - `reconnect`: the authorization is gone; the person brings the bank again.
 */
export type BankConnectionStatus = 'pending' | 'ok' | 'error' | 'reconnect';

export type BankAccountKind = 'checking' | 'savings' | 'card' | 'other';

/**
 * An account or card as the screens see it: no balance, limit or due date. The banks only check
 * what was entered in the Capital; the balances stay on the server for the Reserva (`reserve()`),
 * the only place they are shown, and only for the accounts the person marks.
 */
export interface BankAccount {
  id: string;
  kind: BankAccountKind;
  name: string;
}

export interface BankConnection {
  itemId: string;
  /** The person's own name for it, or the one the Capital suggested. */
  name: string;
  /** Whether the person named it (then a new suggestion never replaces it). */
  named: boolean;
  status: BankConnectionStatus;
  /** When the bank last sent data to Meu Pluggy. */
  lastUpdatedAt: string | null;
  nextAutoSyncAt: string | null;
  /** When the authorization runs out (a year after it was given). */
  consentExpiresAt: string | null;
  createdAt: string;
  accounts: BankAccount[];
}

export interface BanksOverview {
  /** The person's Pluggy key: the Client ID and only the end of the Secret. */
  key: { clientId: string; secretHint: string } | null;
  connections: BankConnection[];
  /** How many banks Meu Pluggy connects for free. */
  limit: number;
}

/**
 * What the bank says about a Capital card: the bank cards tied to it, summed. `amount` is the
 * **limit used** (Pluggy's balance of an Open Finance card: the closed bill not paid yet, the open
 * one and, at many banks, every instalment to come) — so the Cartão shows it with the limit ("No
 * banco: R$ X usados de R$ Y", 2026-12-06), never as a bill. The days are the bank's, for "Usar"
 * in the card's form.
 */
export interface BankCardDebt {
  /** The Capital card. */
  cardId: string;
  /** The limit used, at the bank; null when no bank card tied to it sent one. */
  amount: number | null;
  /** When the bank sent it (the oldest, with more than one bank card on the same Capital card). */
  updatedAt: string | null;
  /** The bank's limit (summed), when it sends one. */
  creditLimit: number | null;
  /** The bank's due day, the most common among its bills; null when it never said. */
  dueDay: number | null;
  /** The bank's closing day, the most common among its closed bills; null when it never said. */
  closingDay: number | null;
}

/** An account or investment the person can mark as part of their reserve. */
export interface ReserveSource {
  id: string;
  kind: 'account' | 'investment';
  name: string;
  /** "conta", "poupança", "CDB", "Tesouro", "ação"… */
  detail: string;
  /** Fixed income and accounts first: what a reserve usually is. */
  usual: boolean;
  balance: number | null;
  /** A place of "Onde está a sua reserva" follows it. */
  marked: boolean;
  /** An investment of the Reserva investida follows it (so it can't be a place too). */
  invested: boolean;
  /** An investment's code: the B3 ticker of a stock or FII, a fund's CNPJ, the bank's own code. */
  code?: string | null;
  /** Pluggy's type of an investment ("MUTUAL_FUND", "EQUITY"…). */
  type?: string | null;
  /** Quotas held, and the value of one, when the bank says. */
  quantity?: number | null;
  quotaValue?: number | null;
}

export interface ReserveSourceBank {
  itemId: string;
  name: string;
  status: BankConnectionStatus;
  lastUpdatedAt: string | null;
  sources: ReserveSource[];
}

/** What the banks sent that the Reserva can follow, and the sum of what its places follow. */
export interface BankReserve {
  banks: ReserveSourceBank[];
  /** The sum of the balances the places follow; null when no place follows a bank. */
  total: number | null;
}

/** Meu Pluggy's free plan: up to 5 active connections, all of the same person. */
export const MEU_PLUGGY_LIMIT = 5;

export const MEU_PLUGGY_URL = 'https://meu.pluggy.ai';
export const PLUGGY_DASHBOARD_URL = 'https://dashboard.pluggy.ai';
