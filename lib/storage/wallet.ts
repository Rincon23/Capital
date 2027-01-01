import type { BankCardDebtNow } from '../budget/bankCards';
import type { BillLine } from '../budget/bill';
import type { CardBill } from '../budget/cards';
import type { AdvanceInput } from '../budget/installments';
import type { CategoryKind } from '../budget/types';
import type { ReservePlan, ReservePlanSummary } from '../budget/reserve';
import type { CashReport, ReservePlaceSummary } from '../budget/cash';
import type { InvestmentSummary } from '../budget/investments';
import type {
  CardSettings,
  CashSettings,
  CreditCard,
  InstallmentPlan,
  InvestmentBucket,
  Month,
  RecurringExpense,
  RecurringSettings,
  ReserveAsset,
  ReservePlace,
} from '../budget/types';
import type { RecurringLaunch } from '../budget/recurring';

/**
 * The "Carteira" side of the app: recurring expenses, instalment plans, the invested reserve and
 * the cash report. Like `BudgetRepository`, the screens only ever talk to this contract — in the
 * browser it is `HttpWalletRepository`, on the server `PostgresWalletRepository`.
 */

/** Everything the Carteira screens need, in one read. */
export interface WalletSnapshot {
  recurring: RecurringExpense[];
  /** Every launch of a template ("Contas do mês"): the expenses made from one, by competence. */
  recurringLaunches: RecurringLaunch[];
  recurringSettings: RecurringSettings;
  installments: InstallmentPlan[];
  /** The registered credit cards, in the order they were created. */
  cards: CreditCard[];
  /** Every bill worth showing, already computed (see `cardBills`). */
  bills: CardBill[];
  /** What is owed on each card tied to a bank, by the bank. Empty without the Bancos module. */
  bankCards: BankCardDebtNow[];
  /** The competences this user already closed: nothing can be written into them. */
  closedMonths: Month[];
  cardSettings: CardSettings;
  investments: InvestmentSummary;
  cash: {
    settings: CashSettings;
    report: CashReport;
    /** O plano de recompor a reserva, quando existe um (ver `lib/budget/reserve.ts`). */
    plan: ReservePlanSummary | null;
    /** "Onde está a sua reserva": each place, valued (typed or from a bank). */
    places: ReservePlaceSummary[];
  };
  /** The day the server used for "hoje" (America/Sao_Paulo), so both sides agree. */
  today: string;
}

/** One bill: a card and the competence it covers (`UNASSIGNED_CARD_ID` for "Não informado"). */
export interface BillRef {
  cardId: string;
  month: Month;
}

export interface AllocateInput {
  bucketId: string;
  /** How much money to move, in BRL. Always positive; `direction` says which way. */
  amount: number;
  /** 'in' separa dinheiro na parte, 'out' retira. Absent means 'in' (older clients). */
  direction?: 'in' | 'out';
  /** Competence the resulting expense is written to. */
  month: Month;
  date: string;
}

/** Uma parcela do plano da reserva, como a tela a manda. */
export interface ReserveContributionInput {
  amount: number;
  month: Month;
  date: string;
  /** A categoria que o gasto consome — Imprevistos por padrão, mas a escolha é da pessoa. */
  categoryKind: CategoryKind;
  topicId?: string;
}

/** "Adiantar parcelas": how many of the last charges were paid early, and what it cost. */
export interface AdvanceInstallmentInput extends AdvanceInput {
  /** Competence the payment is written to. */
  month: Month;
}

export interface WalletRepository {
  getSnapshot(): Promise<WalletSnapshot>;

  saveRecurring(item: RecurringExpense): Promise<void>;
  deleteRecurring(id: string): Promise<void>;
  /** The notices of "Contas do mês": on or off, the time and whether they insist. */
  saveRecurringSettings(settings: RecurringSettings): Promise<void>;

  /** Creates or updates a plan, rebuilding every expense line it owns (see the server's version). */
  saveInstallment(plan: InstallmentPlan): Promise<void>;
  /** Deletes the plan and every expense line it created. */
  deleteInstallment(id: string): Promise<void>;
  /** "Adiantar parcelas": shortens the plan and records what was actually paid. */
  advanceInstallment(id: string, input: AdvanceInstallmentInput): Promise<void>;

  /** Everything on the bills due in `month`, every card's (see `billLines`). */
  getBillLines(month: Month): Promise<BillLine[]>;
  saveCard(card: CreditCard): Promise<void>;
  /** Deletes the card; its purchases stay, untied (they join the "Não informado" bill). */
  deleteCard(id: string): Promise<void>;
  /** "Fatura paga": the only thing that takes a bill out of the debt. */
  payBill(input: BillRef): Promise<void>;
  /** Undoes it, when the button was tapped by mistake. */
  unpayBill(input: BillRef): Promise<void>;
  saveCardSettings(settings: CardSettings): Promise<void>;

  /** A place of the emergency reserve ("Onde está a sua reserva"), typed or tied to a bank. */
  savePlace(place: ReservePlace): Promise<void>;
  deletePlace(id: string): Promise<void>;
  /** An investment of the Reserva investida (AUPO11, a fund…). */
  saveAsset(asset: ReserveAsset): Promise<void>;
  /** Deletes the investment and its partes (their expenses stay). */
  deleteAsset(id: string): Promise<void>;
  /** Buys (positive) or sells (negative) quotas of one investment. */
  tradeAssetQuotas(id: string, delta: number): Promise<void>;
  saveBucket(bucket: InvestmentBucket): Promise<void>;
  deleteBucket(id: string): Promise<void>;
  /** "Separar / Retirar": money in or out of a parte; its quotas follow, and so does its category. */
  allocate(input: AllocateInput): Promise<void>;
  /** Asks the server for fresh quotes of every investment. */
  refreshPrice(): Promise<void>;

  saveCashSettings(settings: CashSettings): Promise<void>;

  /** Cria ou ajusta o plano de recompor a reserva. */
  saveReservePlan(plan: ReservePlan): Promise<void>;
  /** Desiste do plano; as parcelas já lançadas continuam nos meses. */
  deleteReservePlan(): Promise<void>;
  /** Lança uma parcela do plano: o gasto do mês, que é o que o plano acompanha. */
  contributeToReserve(input: ReserveContributionInput): Promise<void>;
}
