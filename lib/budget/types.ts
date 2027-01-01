/**
 * Domain types for the Capital budgeting app.
 * These types have no dependency on React or on any storage technology,
 * so the same definitions serve the pure calculation layer, the storage
 * layer, and the UI.
 */
import type { NotificationCategory } from '../notifications/types';

/** Competence month, formatted "YYYY-MM" (e.g. "2026-09"). */
export type Month = string;

/**
 * Kind of expense category. 'reimbursable' ("Reembolso") is money paid for someone else who will
 * pay it back: it consumes no category's budget, and it lands on the card bill when it was a card
 * purchase — but it does not have to be one, because lending someone cash is the same thing.
 * 'uncounted' ("Fora do orçamento") is the escape hatch: the expense is recorded and, when it
 * is a card purchase, lands on the bill, but it consumes no category's budget either — which is why the
 * app marks it as "Não recomendado" wherever it is offered.
 */
export type CategoryKind = 'topic' | 'fixedCost' | 'unforeseen' | 'reimbursable' | 'uncounted';

/** The categories every account starts with (see DEFAULT_TOPICS). */
export type TopicPreset = 'diversos' | 'investimentos' | 'metas' | 'conhecimentos';

/**
 * A budget category: one of the four of every account ("Prazeres", "Investimentos",
 * "Metas", "Conhecimentos"; see `DEFAULT_TOPICS`). They are never created, archived or renamed any
 * more; `archived` and categories other than the four only exist in older data and past months.
 */
export interface TopicConfig {
  id: string;
  name: string;
  /** What the category is for. Absent in older data; resolve with `topicDescription`. */
  description?: string;
  /** Set on the default categories, so "restore defaults" finds them even after a rename. */
  preset?: TopicPreset;
  /** Target percentage of income allocated to this topic, expressed as 0..1. */
  targetPct: number;
  order: number;
  archived?: boolean;
  /** Hex color (e.g. "#2a78d6") for this category in charts and card accents. Optional for older data. */
  color?: string;
}

/**
 * User-configurable labels for the special categories. 'reimbursable' and
 * 'uncounted' may be absent in older data; resolve with `resolveSpecialCategoryLabels`.
 */
export interface SpecialCategoryLabels {
  fixedCost: string;
  unforeseen: string;
  reimbursable?: string;
  uncounted?: string;
}

/** Every special-category label filled in (what the UI renders). */
export type ResolvedSpecialCategoryLabels = Required<SpecialCategoryLabels>;

/** Hex colors for the special categories. */
export interface SpecialCategoryColors {
  fixedCost: string;
  unforeseen: string;
  reimbursable: string;
  uncounted: string;
}

/**
 * Everything the app does is a module ("módulo") each user turns on. Nothing is on for a new
 * account; the rules (dependencies, navigation, home cards) live in `lib/modules`.
 */
export interface ModuleFlags {
  /** Expenses and incomes of the month (the "Lançamentos" screen and the expense form). */
  expenses: boolean;
  /** Budgeting by category: targets, "posso gastar", leftovers and closing the month. */
  budget: boolean;
  /**
   * The whole credit card: the "foi no cartão?" question, the registered cards, splitting a
   * purchase into instalments and the bill of each month, with its due date and "Fatura paga".
   */
  card: boolean;
  /** The "Reembolso" category (see CategoryKind). */
  reimbursable: boolean;
  /** History charts and the month-by-month table. */
  history: boolean;
  /** Recurring-expense templates. */
  recurring: boolean;
  /**
   * The Reserva: the emergency reserve (card and instalment debt vs. reserve) and, in its
   * "Investida" tab, the reserve in quotas split into buckets. It used to be two modules; the
   * old key `investments` is gone (lib/modules/migration.ts).
   */
  cash: boolean;
  /** Reminders and daily tasks, with push notifications. */
  reminders: boolean;
  /** Open Finance: the person's banks, read once a day through their own Meu Pluggy (VIP). */
  banks: boolean;
  /** Missões: small tasks that give XP and raise the person's level. */
  missions: boolean;
}

export type ModuleKey = keyof ModuleFlags;

/** A screen of the app: the Início or a module that has a screen. */
export type NavKey = 'inicio' | ModuleKey;

/**
 * A widget of the Início: the card of a module (keyed by the module itself) or one of the extra
 * widgets a module brings besides its card — `calendar`, the next 30 days of Lembretes.
 */
export type HomeWidgetKey = ModuleKey | 'calendar';

/**
 * A category as the expense form lists it: `topic:<id>` for a category of the budget, or the
 * special kind itself ("fixedCost", "unforeseen", "reimbursable", "uncounted").
 */
export type QuickCategoryKey = `topic:${string}` | Exclude<CategoryKind, 'topic'>;

/** Global (not month-scoped) budget configuration. */
export interface BudgetSettings {
  topics: TopicConfig[];
  specialCategories: SpecialCategoryLabels;
  /** May be absent or partial in older data; resolve with `resolveSpecialCategoryColors`. */
  specialCategoryColors?: Partial<SpecialCategoryColors>;
  /**
   * True once this account has finished (or skipped) the new-user wizard/tour at least
   * once. Absent/undefined is treated as true (already onboarded) — only a brand-new
   * account's first-ever settings row is created with this explicitly false.
   */
  onboardingCompleted?: boolean;
  /** Which modules this user turned on. Absent/partial means "off"; resolve with `resolveModules`. */
  modules?: Partial<ModuleFlags>;
  /**
   * @deprecated The bottom bar the user picked, from when there was one. Still accepted (older
   * backups and clients send it) and ignored everywhere.
   */
  nav?: NavKey[] | null;
  /** One-time notices ("Novidade" cards and the like) this account already dismissed, by key. */
  dismissedNotices?: string[];
  /** Which notification categories push to this account's devices; see `isNotificationCategoryOn`. */
  notificationPrefs?: Partial<Record<NotificationCategory, boolean>>;
  /**
   * The áreas de trabalho of the Início, in order, each with its widgets in order. Absent or null
   * means the default, one page (see `resolveHomePages`).
   */
  homePages?: HomeWidgetKey[][] | null;
  /**
   * @deprecated The Início as a single list, from before it had pages. Read as one page while
   * `homePages` is null; the app only ever writes null here now.
   */
  homeOrder?: HomeWidgetKey[] | null;
  /** Which of the resizable Início cards (the half-width tiles) the user stretched to full width. */
  homeCardSizes?: Partial<Record<HomeWidgetKey, 'half' | 'full'>>;
  /** The widgets the user took off the Início (edit mode); they wait in the widget tray to come back. */
  homeHidden?: HomeWidgetKey[];
  /**
   * The categories the expense form shows straight away; the rest wait behind "Outras". Absent or
   * null means the default (see `resolveQuickCategories`).
   */
  quickCategories?: QuickCategoryKey[] | null;
  /**
   * How much the person said their fixed costs add up to in a month (the questions of Categorias).
   * Until they are launched or registered in "Contas do mês", it still counts in "Depois das
   * contas". Null or absent: they did not say.
   */
  fixedCostsEstimate?: number | null;
  /**
   * The tags the person made, for expenses and for incomes (see `Tag`). Absent in older data, which
   * simply has none. Changed only through the tag operations (lib/storage/tags.ts), never by an
   * ordinary save of the settings.
   */
  tags?: Tag[];
}

/** Which entries a tag is for: a tag of expenses never shows on an income, and vice versa. */
export type TagKind = 'expense' | 'income';

/**
 * A label the person puts on expenses ("Mercado", "Viagem") or on incomes ("Bico"), to find and
 * add them up later in Lançamentos. Unlike a category it changes **no number**: nothing in the
 * budget, the leftovers, the bill or the history ever reads it. Entries keep the tag's id, so
 * renaming it renames it everywhere.
 */
export interface Tag {
  id: string;
  name: string;
  kind: TagKind;
  /** Hex colour of its dot, chosen when it is created; absent (older tags) means a palette slot by `order`. */
  color?: string;
  order: number;
}

export interface Income {
  id: string;
  source: string;
  amount: number;
  date?: string;
  /**
   * The one category that gets this whole income. Absent means the income is split across every
   * category by its % — the recommended way; sending it all to one category is allowed, but the
   * app marks it as "Não recomendado" wherever it is offered.
   */
  topicId?: string;
  /** Ids of its tags (of kind 'income'). Absent or empty: none. */
  tagIds?: string[];
  /**
   * "Repete todo mês": the series this income belongs to (the id of the first one), shared by its
   * copies in the other months (lib/budget/incomes.ts). Null or absent: it does not repeat — but in
   * what is sent to be saved, absent means "as it was" (an older client does not know about it).
   */
  repeatId?: string | null;
}

/**
 * Where an expense came from. Absent means the expense form (the default). `voice` and `text`
 * came from "Lançar por voz ou texto", retired: only older expenses have them.
 */
export type ExpenseSource =
  'form' | 'voice' | 'text' | 'recurring' | 'investment' | 'installment' | 'reserve' | 'import';

export interface Expense {
  id: string;
  categoryKind: CategoryKind;
  /** Required when categoryKind is 'topic'. */
  topicId?: string;
  description: string;
  /**
   * What the bank called it ("Minuto Pa 5573 G"), when it came from the banks. Kept apart from
   * `description`, which is what the person says it was: while they said nothing the two are the
   * same, and the form then opens "Descrição" empty (`ownText`).
   */
  bankDescription?: string;
  /** Always positive. */
  amount: number;
  /** ISO date (YYYY-MM-DD). */
  date: string;
  /** Marks a purchase that lands on the credit-card bill. */
  singleInstallmentCard?: boolean;
  /** Which registered card it landed on (module "Cartões"); absent means no card in particular. */
  cardId?: string;
  source?: ExpenseSource;
  /** Set when this expense is one instalment of a plan (see InstallmentPlan). */
  installmentId?: string;
  /** 1-based position of this instalment in its plan. */
  installmentNumber?: number;
  /**
   * For an instalment, the day the purchase was made (the plan's purchase date, or its first
   * charge when that was never given). Filled in when the month is read and never stored — `date`
   * stays the day the bank debits it, which is what decides the competence.
   */
  purchaseDate?: string;
  /**
   * When the person got this money back, for a "Reembolso" purchase (ISO instant). Absent means
   * they still owe it. It changes nothing in the budget — the category was never charged — it is
   * only how the person keeps track of who already paid them.
   */
  reimbursedAt?: string;
  /** The recurring template ("Contas do mês") this expense was launched from. */
  recurringId?: string;
  /** Ids of its tags (of kind 'expense'). Absent or empty: none. They change no number. */
  tagIds?: string[];
  /**
   * A card purchase: the bill it is on, by the month that bill is due (YYYY-MM). Absent means
   * "by the rule": the card's closing and due days decide it from `date` (`cardBillMonth`). It is
   * set when the person moves the purchase to another bill, and when a card's days change, on the
   * purchases of bills already due or paid, so those never move. Instalment lines ignore it: their
   * bill comes from the plan (`chargeBillMonth`).
   */
  billMonth?: Month;
}

/** What the person wrote: empty while an entry only has the name the bank gave it. */
export function ownText(text: string | undefined, bankDescription: string | undefined): string {
  return text === undefined || text === bankDescription ? '' : text;
}

/** A "Reembolso" expense still not paid back, with the month it was recorded in. */
export interface PendingReimbursable {
  month: Month;
  expense: Expense;
}

/** How an instalment plan is accounted for (bot spec §4.8 and correction 9). */
export type InstallmentAccounting = 'installment' | 'upfront';

/**
 * A purchase split into `count` monthly charges on the card. The due dates, the instalment
 * amount, how many are left and when it ends are all computed (lib/budget/installments.ts),
 * never stored — that is what kept the spreadsheet showing plans that had already finished.
 */
export interface InstallmentPlan {
  id: string;
  name: string;
  /** What the bank called it, when it came from the banks (see `Expense.bankDescription`). */
  bankDescription?: string;
  categoryKind: CategoryKind;
  /** Required when categoryKind is 'topic'. */
  topicId?: string;
  /** ISO date (YYYY-MM-DD) of the first charge. */
  firstDebitDate: string;
  /**
   * ISO date (YYYY-MM-DD) of the purchase itself — the day it was bought, which is the month
   * the whole amount lands in the category when the plan is "à vista". Absent in older data;
   * fall back to `firstDebitDate`.
   */
  purchaseDate?: string;
  count: number;
  totalAmount: number;
  accounting: InstallmentAccounting;
  /** The card every charge of this plan lands on (module "Cartões"). */
  cardId?: string;
  /**
   * How many of the first charges were already paid **before** the purchase was registered here
   * — what makes it possible to enter a purchase that started months ago. Those charges are not
   * part of any bill, of any budget and of the debt: the months that already happened stay
   * exactly as they were. Absent means zero (the purchase starts with the app).
   */
  paidCount?: number;
  /**
   * How many of the **last** charges were paid ahead of time ("adiantar parcelas"). They leave
   * the plan the same way: no bill, no budget, no debt — what was actually paid becomes one
   * expense of its own, in the competence the person paid it.
   */
  advancedCount?: number;
  /**
   * Added to the month of each charge to find its bill. 0 (absent) for every purchase made since
   * the bills are named by their due month: a charge dated on the bill's due day is on that bill.
   * 1 for purchases of before, on cards whose bill was due "in the next month", that already had a
   * charge on a bill gone by: they stay on the bills they were on (2026-12-06).
   */
  billOffset?: number;
  /** The recurring template ("Contas do mês") this purchase was launched from, when it was. */
  recurringId?: string;
  /** Tags every charge of this purchase is born with (see `Tag`). */
  tagIds?: string[];
}

/** A template for an expense that repeats every month (the bot's "custos fixos"). */
export interface RecurringExpense {
  id: string;
  categoryKind: CategoryKind;
  /** Required when categoryKind is 'topic'. */
  topicId?: string;
  description: string;
  amount: number;
  /** Whether launching it marks the expense as a card purchase. */
  card: boolean;
  /** The card it is paid with, when it is a card purchase (module "Cartões"). */
  cardId?: string;
  /**
   * In how many times this purchase is split on the card (2..120). Absent means à vista — an
   * ordinary expense. The template keeps only the number: the day of the first charge is only
   * known when it is launched, and comes from the card itself.
   */
  installmentCount?: number;
  /** How a split launch enters the budget; only meaningful with `installmentCount`. */
  installmentAccounting?: InstallmentAccounting;
  /**
   * The day of the month it falls due (1–31; 29–31 fall on the last day of shorter months), for
   * the "Contas do mês" checklist and the notice on the day. Absent: the person did not say.
   */
  dueDay?: number;
  /** Tags the expense launched from it is born with; changing them leaves past launches alone. */
  tagIds?: string[];
  /** The day it was registered; only read. A due day from before that is not a bill gone late. */
  createdOn?: string;
}

/**
 * For a card without a closing day only (the rule before 2026-12-06): whether the purchases of a
 * month go to the bill due that same month or the next one. New cards are 'next'; the screen no
 * longer asks, since the closing day says it better.
 */
export type CardDueMonth = 'same' | 'next';

/**
 * A credit card the person registered (module "Cartões"). Only what they typed is stored: the
 * due date of each bill, whether it was pushed off a weekend and how late it is are computed
 * (lib/budget/cards.ts).
 */
export interface CreditCard {
  id: string;
  name: string;
  /** Day of the month the bill is due; a month without that day uses its last day. */
  dueDay: number;
  /**
   * The last day of purchases of each bill ("fecha no dia"), 1–31 (the last day in shorter
   * months). Absent: the person did not say, and a bill takes the purchases of a whole month.
   */
  closingDay?: number;
  dueMonth: CardDueMonth;
  /** Whether this card's bill notifies at all. */
  notifyEnabled: boolean;
  /** Extra notice before the due date, in days (0 = only on the day itself). */
  notifyBeforeDays: number;
  /** Pre-selected wherever a purchase picks a card; at most one card per person has it. */
  isDefault: boolean;
  /** Credit limit, to show how much of it is still free. Absent means "not being tracked". */
  limit?: number;
  /** Hex color (e.g. "#2a78d6") that identifies the card in the lists. */
  color?: string;
  order: number;
}

/**
 * "Fatura paga": one bill of one card, named by the month it is due (YYYY-MM); for "Não
 * informado", by the month of its purchases. `cardId` is a registered card's id or
 * `UNASSIGNED_CARD_ID` — the "Não informado" bill leaves the debt the same way, by being marked
 * as paid, and no bill in Capital ever leaves on its own.
 */
export interface CardBillPayment {
  cardId: string;
  month: Month;
  /** What the bill was worth when it was marked as paid. */
  amount: number;
  /** ISO instant. */
  paidAt: string;
}

/** Each person's own settings for the bill notices. */
export interface CardSettings {
  /** "HH:MM" the notices go out at. */
  notifyTime: string;
  /** Keep warning once a day while a bill is not marked as paid. */
  repeatUntilPaid: boolean;
}

/** Each person's own settings for the notices of "Contas do mês". */
export interface RecurringSettings {
  /** Warn on the day a bill falls due, while it is not launched. */
  notifyEnabled: boolean;
  /** "HH:MM" the notices go out at. */
  notifyTime: string;
  /** Keep warning once a day, for a few days, while a bill that fell due is not launched. */
  repeatUntilLaunched: boolean;
}

/**
 * One investment of the Reserva investida (AUPO11, a fund…). The value of one quota comes, in this
 * order, from the market (B3 by `ticker`, the CVM by `cnpj`), from the bank it is tied to, or as
 * typed (`manualPrice`). Without quotas (`quotas` null: "não sei") it is only a balance — the
 * bank's or `manualValue` — and takes no partes da reserva.
 */
export interface ReserveAsset {
  id: string;
  /** What the screens call it: "AUPO11", "Fundo XP Reserva"… */
  name: string;
  /** B3 code, upper case. */
  ticker?: string;
  /** The fund's CNPJ, 14 digits. */
  cnpj?: string;
  /** The investment a bank sent (Open Finance) that this one follows: its quotas and quota value. */
  bankInvestmentId?: string;
  /** Quotas held, as typed; null when not known (then it is only a balance). */
  quotas: number | null;
  /** The value of one quota, as typed: used while no source has one. */
  manualPrice?: number;
  /** The balance, as typed, when the quotas are not known. */
  manualValue?: number;
  /** When the typed price or balance was last changed (ISO). */
  manualAt?: string;
}

/** A slice of one investment of the reserve earmarked for a topic: a "parte da reserva", never "balde". */
export interface InvestmentBucket {
  id: string;
  name: string;
  /** The category this bucket saves for; the allocation expense lands there. */
  topicId?: string;
  /** The investment (`ReserveAsset.id`) whose quotas these are. */
  assetId?: string;
  quotas: number;
}

/**
 * Where a quote came from: B3's own quotation service, Yahoo Finance when B3 fails, or the CVM's
 * daily report of the funds (Informe Diário), by the fund's CNPJ.
 */
export type PriceSource = 'b3' | 'yahoo' | 'cvm';

/** Last known price of a ticker (or of a fund, "CVM:<cnpj>"), shared by every account. */
export interface PriceQuote {
  ticker: string;
  price: number;
  /** ISO timestamp of when the price was fetched. */
  fetchedAt: string;
  /** The day the price is of, when the source says (a fund's quota): YYYY-MM-DD. */
  quoteDate?: string;
  /** The asset's name as the source gave it. */
  name?: string;
  source?: PriceSource;
}

/**
 * One place the emergency reserve is kept ("Onde está a sua reserva"): typed, or tied to an
 * account or an investment a bank sent, whose balance it then follows.
 */
export interface ReservePlace {
  id: string;
  name: string;
  /** As typed, or the last balance the bank sent; null: "não informado". */
  amount: number | null;
  /** When `amount` was typed or last came from the bank (ISO). */
  amountAt?: string;
  bankAccountId?: string;
  bankInvestmentId?: string;
}

/** One line of the "if I lost my income" monthly cost. */
export interface EmergencyCost {
  label: string;
  amount: number;
}

/**
 * The target of the emergency reserve, per account. Where the money is kept is no longer here
 * (it was one typed "Reserva em conta" number until 2026-12-07): see `ReservePlace`.
 */
export interface CashSettings {
  emergencyCosts: EmergencyCost[];
  /** How many months of emergency costs the reserve should cover (6 by default). */
  reserveMultiplier: number;
}

/** All data for a single competence month. */
export interface MonthData {
  month: Month;
  incomes: Income[];
  expenses: Expense[];
  /**
   * Rollover from the previous month's `remaining`, keyed by topic id: zero until that month is
   * closed bringing its leftovers (see `carrySource`), and back to zero if it is reopened.
   */
  carryIn: Record<string, number>;
  /**
   * Snapshot of the topic configuration in effect for this month (id, name, targetPct, order).
   * Captured when the month is created so that later edits to BudgetSettings never
   * change the math of a past month.
   */
  topicsSnapshot: TopicConfig[];
  closed?: boolean;
  /** Closed saying no to bringing the leftovers: the month after it starts with no carryIn. */
  leftoversDropped?: boolean;
}
