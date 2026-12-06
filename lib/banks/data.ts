import type { BankAccountKind, BankConnectionStatus } from './types';

/**
 * "Ver tudo do banco" (2026-12-06): everything a bank sent through Pluggy, apart from the month's
 * check. Only here do balances, limits and bills of the banks show up — the check, the alerts and
 * the Início stay without them. Read-only: nothing becomes an entry from here. A CPF/CNPJ never
 * leaves the server (`hideDocuments` for the texts, a name or nothing for the other side of a Pix).
 */

/** What Pluggy sends about an account besides its name and balance (`bank_accounts.details`). */
export interface BankAccountDetails {
  /** The account's number ("1234567-8"); on a card, its last digits. */
  number?: string | null;
  /** Bank / agency / account ("208/0001/1234567-8"). */
  transferNumber?: string | null;
  marketingName?: string | null;
  /** An account: the balance counting what is still to post. */
  closingBalance?: number | null;
  /** An account: what the bank invests by itself (CDB "conta remunerada"). */
  automaticallyInvestedBalance?: number | null;
  overdraftContractedLimit?: number | null;
  overdraftUsedLimit?: number | null;
  /** A card: Visa, Mastercard, Elo… */
  brand?: string | null;
  /** A card: Gold, Platinum, Black… */
  level?: string | null;
  /** A card: the day the current bill closes (YYYY-MM-DD). */
  closeDate?: string | null;
  minimumPayment?: number | null;
  isLimitFlexible?: boolean | null;
  /** A card: ACTIVE, BLOCKED or CANCELLED. */
  cardStatus?: string | null;
  /** A card: MAIN or ADDITIONAL. */
  holderType?: string | null;
}

/** What Pluggy sends about an investment besides name, code, quantity and balance. */
export interface BankInvestmentDetails {
  number?: string | null;
  /** The price of one share or quota. */
  value?: number | null;
  /** What was put in. */
  amountOriginal?: number | null;
  amountProfit?: number | null;
  amountWithdrawal?: number | null;
  taxes?: number | null;
  /** "110" with `rateType` "CDI": 110% do CDI. */
  rate?: number | null;
  rateType?: string | null;
  /** "10.5": 10,5% a.a. (prefixado, or on top of the index). */
  fixedAnnualRate?: number | null;
  annualRate?: number | null;
  lastMonthRate?: number | null;
  lastTwelveMonthsRate?: number | null;
  /** Who issued it ("Banco X"). */
  issuer?: string | null;
  /** The issuer's CNPJ: a company's, never a person's, so it may show. */
  issuerDocument?: string | null;
  issueDate?: string | null;
  purchaseDate?: string | null;
  dueDate?: string | null;
  status?: string | null;
  /** The day the balance and the quota's value are from (YYYY-MM-DD). */
  date?: string | null;
  /** The gross value, before taxes (`balance` is the net one). */
  amount?: number | null;
  taxes2?: number | null;
  currency?: string | null;
  /** The institution that keeps it (a pension plan's insurer, say). */
  institution?: string | null;
}

/** A charge on a closed bill (IOF, juros…). */
export interface BankBillCharge {
  type: string;
  amount: number;
}

/** A payment of a closed bill. */
export interface BankBillPayment {
  date: string | null;
  amount: number;
  /** FULL_PAYMENT, MINIMUM_PAYMENT… */
  valueType: string | null;
  /** DEBIT_ACCOUNT, BOLETO… */
  mode: string | null;
}

/** What Pluggy sends about a closed bill besides its due date and totals (`bank_bills.details`). */
export interface BankBillDetails {
  closingDate?: string | null;
  allowsInstallments?: boolean | null;
  charges?: BankBillCharge[];
  payments?: BankBillPayment[];
}

// ---------------------------------------------------------------------------
// What the screen gets
// ---------------------------------------------------------------------------

export interface BankDataConnection {
  itemId: string;
  name: string;
  status: BankConnectionStatus;
  lastUpdatedAt: string | null;
  nextAutoSyncAt: string | null;
  consentExpiresAt: string | null;
  /** When the person brought it. */
  createdAt: string;
  /** When the Capital last asked Pluggy about it. */
  checkedAt: string | null;
}

export interface BankDataAccount {
  id: string;
  kind: BankAccountKind;
  name: string;
  balance: number | null;
  balanceAt: string | null;
  currency: string | null;
  details: BankAccountDetails;
}

export interface BankDataBill {
  id: string;
  /** YYYY-MM-DD. */
  dueDate: string;
  total: number | null;
  minimumPayment: number | null;
  currency: string | null;
  details: BankBillDetails;
  /** How many transactions of the card the bank put on this bill. */
  transactions: number;
}

export interface BankDataCard extends BankDataAccount {
  creditLimit: number | null;
  availableCredit: number | null;
  /** YYYY-MM-DD. */
  dueDate: string | null;
  /** Closed bills, the latest first. */
  bills: BankDataBill[];
}

export interface BankDataInvestment {
  id: string;
  name: string;
  type: string | null;
  subtype: string | null;
  code: string | null;
  isin: string | null;
  quantity: number | null;
  balance: number | null;
  balanceAt: string | null;
  details: BankInvestmentDetails;
}

/** Everything one bank sent, but its transactions (those come a month at a time). */
export interface BankData {
  connection: BankDataConnection;
  accounts: BankDataAccount[];
  cards: BankDataCard[];
  investments: BankDataInvestment[];
  /** The months that have transactions (YYYY-MM), oldest first. */
  transactionMonths: string[];
  transactionCount: number;
}

/** What a transaction became in the Capital, in words. */
export interface BankDataBecame {
  label: string;
  /** The entry it became or was tied to, when there is one ("Mercado", "Salário"). */
  entries: string[];
}

export interface BankDataTransaction {
  id: string;
  accountId: string;
  accountName: string;
  accountKind: BankAccountKind;
  /** YYYY-MM-DD. */
  date: string;
  amount: number;
  currency: string | null;
  description: string;
  /** The bank's own text, when it says more than the description (documents hidden). */
  bankText: string | null;
  /** CREDIT or DEBIT. */
  type: string;
  /** PENDING or POSTED. */
  status: string;
  category: string | null;
  operationType: string | null;
  paymentMethod: string | null;
  /** Who paid (money in) or was paid (money out), by name; null when no bank said a name. */
  counterpart: string | null;
  merchant: string | null;
  installment: { number: number | null; total: number; purchaseDate: string | null } | null;
  /** The due day of the bill the bank put it on (a card). */
  billDueDate: string | null;
  became: BankDataBecame;
}

export interface BankDataTransactions {
  month: string;
  transactions: BankDataTransaction[];
}

// ---------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------

/**
 * A text with every CPF and CNPJ hidden, formatted or not, masked or not ("123.456.789-00",
 * "12345678900", "***.456.789-**", "12.345.678/0001-90"): "•••".
 */
export function hideDocuments(text: string): string {
  // Two or more digits in it: a document, whole or masked (a run of asterisks alone is left).
  const hide = (match: string) => (/\d.*\d/.test(match) ? '•••' : match);
  return text
    .replace(/(?<![\d*])[\d*]{2}\.?[\d*]{3}\.?[\d*]{3}\/?[\d*]{4}-?[\d*]{2}(?![\d*])/g, hide)
    .replace(/(?<![\d*])[\d*]{3}\.?[\d*]{3}\.?[\d*]{3}-?[\d*]{2}(?![\d*])/g, hide);
}

/** The bank's own text, only when it says something the description doesn't. */
export function bankTextOf(description: string, raw: string | null | undefined): string | null {
  const text = hideDocuments((raw ?? '').replace(/\|/g, ' · ').replace(/\s+/g, ' ').trim());
  if (!text) return null;
  const fold = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  return fold(text) === fold(description) ? null : text;
}

const OUTCOME_LABELS: Record<string, string> = {
  expense: 'Lançado como gasto',
  plan: 'Lançado como compra parcelada',
  income: 'Lançado como renda',
  linked: 'Já estava lançado',
  reimbursed: 'Devolução de um Reembolso',
  ignored: 'Ignorado na conferência',
  bill: 'Marcou a fatura como paga',
  launching: 'Sendo lançado',
};

/**
 * What a transaction became, in words: the decision in the check, the ties made by hand, or what
 * the check leaves out by itself (`leftOut`: "Pagamento de fatura").
 */
export function becameLabel(outcome: string | null, tiedByHand: number, leftOut: string | null = null): string {
  if (outcome && OUTCOME_LABELS[outcome]) return OUTCOME_LABELS[outcome];
  if (tiedByHand > 0) return 'Ligado na conferência';
  if (leftOut) return `Deixado de fora: ${leftOut.split(':')[0]}`;
  return 'Nada decidido na conferência';
}

const OPERATION_LABELS: Record<string, string> = {
  PIX: 'Pix',
  TED: 'TED',
  DOC: 'DOC',
  TEF: 'Transferência',
  BOLETO: 'Boleto',
  CARTAO: 'Cartão',
  PAGAMENTO: 'Pagamento',
  PAGAMENTO_FATURA: 'Pagamento de fatura',
  ESTORNO: 'Estorno',
  SAQUE: 'Saque',
  DEPOSITO: 'Depósito',
  TARIFA_SERVICOS_AVULSOS: 'Tarifa',
  TRANSFERENCIA_MESMA_INSTITUICAO: 'Entre contas do mesmo banco',
  APLICACAO_FINANCEIRA: 'Aplicação',
  RESGATE_APLIC_FINANCEIRA: 'Resgate',
  RENDIMENTO_APLIC_FINANCEIRA: 'Rendimento',
  PORTABILIDADE_SALARIO: 'Portabilidade de salário',
  CONVENIO_ARRECADACAO: 'Conta de consumo',
  OPERACAO_CREDITO: 'Operação de crédito',
  ENCARGOS_JUROS_CHEQUE_ESPECIAL: 'Juros do cheque especial',
  OUTROS: 'Outros',
};

/** "PAGAMENTO_FATURA" → "Pagamento de fatura"; an unknown one in plain case. */
export function operationLabel(operation: string | null | undefined): string | null {
  if (!operation) return null;
  if (OPERATION_LABELS[operation]) return OPERATION_LABELS[operation];
  const words = operation.replace(/_/g, ' ').toLowerCase().trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : null;
}

const STATUS_LABELS: Record<string, string> = {
  PENDING: 'Pendente',
  POSTED: 'Confirmada',
};

/** PENDING → "Pendente". On a card, pending means "not on a closed bill yet". */
export function transactionStatusLabel(status: string, kind: BankAccountKind): string {
  if (status === 'PENDING' && kind === 'card') return 'Ainda sem fatura fechada';
  return STATUS_LABELS[status] ?? status;
}

/** "110% do CDI", "IPCA + 6,5% a.a.", "10,5% a.a."; null when the bank said no rate. */
export function rateLabel(details: BankInvestmentDetails): string | null {
  const percent = (value: number) => value.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  const index = details.rateType?.trim().toUpperCase() || null;
  if (details.rate != null && index) {
    return details.fixedAnnualRate
      ? `${index} + ${percent(details.fixedAnnualRate)}% a.a.`
      : `${percent(details.rate)}% do ${index}`;
  }
  if (details.fixedAnnualRate != null) return `${percent(details.fixedAnnualRate)}% a.a.`;
  return null;
}

/** A card's number as the screen says it: "final 1234" (Pluggy sends only the last digits). */
export function cardNumberLabel(number: string | null | undefined): string | null {
  const digits = (number ?? '').replace(/\D/g, '');
  return digits ? `final ${digits.slice(-4)}` : null;
}

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  PIX: 'Pix',
  TED: 'TED',
  DOC: 'DOC',
  TEF: 'Transferência',
  BOLETO: 'Boleto',
  CREDIT_CARD: 'Cartão de crédito',
  DEBIT_CARD: 'Cartão de débito',
};

/** PIX → "Pix"; an unknown one in plain case. */
export function paymentMethodLabel(method: string | null | undefined): string | null {
  if (!method) return null;
  return PAYMENT_METHOD_LABELS[method] ?? operationLabel(method);
}

const BILL_PAYMENT_LABELS: Record<string, string> = {
  FULL_PAYMENT: 'Paga inteira',
  MINIMUM_PAYMENT: 'Pagamento mínimo',
  PARTIAL_PAYMENT: 'Pagamento parcial',
  ADVANCE_PAYMENT: 'Pagamento adiantado',
};

/** FULL_PAYMENT → "Paga inteira". */
export function billPaymentLabel(valueType: string | null): string {
  return (valueType && BILL_PAYMENT_LABELS[valueType]) || 'Pagamento';
}
