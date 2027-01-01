'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { TriangleAlert } from 'lucide-react';
import {
  BILL_STATUS_LABELS,
  billComposition,
  billDueDate,
  billKey,
  billMonthNear,
  billLinesTotal,
  billStateLabel,
  cardBillMonth,
  cardBillOf,
  cardLimitUse,
  cardNameOf,
  computeProgressState,
  currentMonthKey,
  formatBRL,
  formatDayMonth,
  formatMonthLabel,
  formatMonthName,
  formatMonthShort,
  formatWeekdayDayMonth,
  futureInstallmentTotal,
  installmentAmount,
  installmentEndDate,
  isInstallmentFinished,
  nextMonth,
  openBillMonth,
  openBillMonthOf,
  openBills,
  plannedCharges,
  previousMonth,
  remainingInstallments,
  isUnassignedCard,
  UNASSIGNED_CARD_ID,
  UNASSIGNED_CARD_LABEL,
  type BillLine,
  type BillStatus,
  type BudgetSettings,
  type CardBill,
  type CardSettings,
  type CreditCard,
  type Expense,
  type InstallmentPlan,
  type Month,
  type SpecialCategoryLabels,
  type TopicConfig,
} from '@/lib/budget';
import { formatAgo, type BankBillCheck, type BankCardDebt, type BillMissing } from '@/lib/banks';
import { useAppReturn } from '@/lib/hooks/useAppReturn';
import { isModuleOn, mayUseModule } from '@/lib/modules';
import { banksRepository, budgetRepository, walletRepository } from '@/lib/storage';
import { AdvanceInstallmentSheet } from '@/components/card/AdvanceInstallmentSheet';
import { CardFormSheet, notifyBeforeLabel } from '@/components/card/CardFormSheet';
import { InstallmentEditor, type InstallmentEditRequest } from '@/components/card/InstallmentEditor';
import { InstallmentFormSheet } from '@/components/card/InstallmentFormSheet';
import { PageHeader } from '@/components/layout/PageHeader';
import { ExpenseFormSheet } from '@/components/month/ExpenseFormSheet';
import { MonthSwipe, useMonthSwipe } from '@/components/month/MonthSwipe';
import { MonthSwipeHint } from '@/components/month/MonthSwipeHint';
import { ModuleGate } from '@/components/modules/ModuleGate';
import { ModuleHelpButton, ModuleSettingsButton } from '@/components/modules/ModuleHelpButton';
import { ModuleSettingsSheet } from '@/components/modules/ModuleSettingsSheet';
import { useHomeHref } from '@/components/modules/useHomeHref';
import { useCards } from '@/components/cards/CardsProvider';
import { useAuth } from '@/components/providers/AuthProvider';
import { useSettings } from '@/components/providers/SettingsProvider';
import { NotificationsSection } from '@/components/settings/NotificationsSection';
import { Chip } from '@/components/ui/Chip';
import { useConfirm } from '@/components/ui/ConfirmSheet';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Switch } from '@/components/ui/Switch';
import { useToast } from '@/components/ui/Toast';
import { useWallet } from '@/components/wallet/WalletProvider';

export type CardTab = 'fatura' | 'parcelados' | 'cartoes';

const TABS: { key: CardTab; label: string }[] = [
  { key: 'fatura', label: 'Fatura' },
  { key: 'parcelados', label: 'Parcelados' },
  { key: 'cartoes', label: 'Cartões' },
];

const INPUT =
  'border-border bg-background text-foreground focus:ring-primary min-h-[44px] rounded-lg border px-3 py-2 text-base outline-none focus:ring-2';

/** The bill the screen opens on (the one the Início card shows), instead of the default card's. */
export interface InitialBill {
  cardId: string;
  month: Month;
}

export function CartaoScreen({ initialTab, initialBill }: { initialTab?: CardTab; initialBill?: InitialBill }) {
  return (
    <ModuleGate module="card">
      <Cartao initialTab={initialTab} initialBill={initialBill} />
    </ModuleGate>
  );
}

/**
 * The card, all of it, the way a bank app shows it: the bill of one card at a time (named by the
 * month it is due), what is already committed in the months ahead, and the cards themselves.
 */
function Cartao({ initialTab, initialBill }: { initialTab?: CardTab; initialBill?: InitialBill }) {
  const backHref = useHomeHref();
  const { settings } = useSettings();
  const { snapshot, loading, error, refresh } = useWallet();
  const { refresh: refreshCards } = useCards();
  const { showToast } = useToast();
  const [tab, setTab] = useState<CardTab>(initialTab ?? 'fatura');
  /** The bill's month (the month it is due); null: the open bill of the card on the screen. */
  const [month, setMonth] = useState<Month | null>(initialBill?.month ?? null);
  /** The card whose bill is on the screen; null: the default one. */
  const [selected, setSelected] = useState<string | null>(initialBill?.cardId ?? null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (initialTab) setTab(initialTab);
  }, [initialTab]);

  // The lines of the bill are read apart from the wallet, which reads itself again on its own.
  useAppReturn(() => setVersion((current) => current + 1));

  const reload = useCallback(async () => {
    await Promise.all([refresh(), refreshCards()]);
    setVersion((current) => current + 1);
  }, [refresh, refreshCards]);

  if ((loading && !snapshot) || !snapshot || !settings) {
    return <div className="text-muted flex flex-1 items-center justify-center px-4 py-16">Carregando…</div>;
  }

  const cardId =
    selected ??
    snapshot.cards.find((card) => card.isDefault)?.id ??
    snapshot.cards[0]?.id ??
    UNASSIGNED_CARD_ID;
  const shownMonth = month ?? openBillMonth(snapshot.cards.find((card) => card.id === cardId), snapshot.today);

  async function handleSettings(next: CardSettings) {
    try {
      await walletRepository.saveCardSettings(next);
      await refresh();
      showToast('Configuração salva.');
    } catch {
      showToast('Não foi possível salvar. Tente de novo.', 'error');
    }
  }

  return (
    <div className="flex flex-1 flex-col gap-3 pb-10">
      <PageHeader
        title="Cartão"
        backHref={backHref}
        action={
          <>
            <ModuleHelpButton module="card" />
            <ModuleSettingsButton
              module="card"
              onClick={() => setSettingsOpen(true)}
              tourAnchor="cartao-config"
            />
          </>
        }
      />

      {error && <p className="bg-danger-bg text-danger mx-4 rounded-lg px-3 py-2 text-sm">{error}</p>}

      <div className="flex gap-2 overflow-x-auto px-4" data-no-swipe-nav>
        {TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={`min-h-[40px] shrink-0 rounded-full border px-4 py-1.5 text-sm font-medium ${
              tab === item.key
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border text-muted'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'fatura' && (
        <MonthSwipe
          month={shownMonth}
          onMonth={setMonth}
          ghostLabel={(other) => billTitle(other, snapshot.today)}
        >
          <BillTab
            snapshot={snapshot}
            month={shownMonth}
            onMonth={setMonth}
            cardId={cardId}
            onCard={setSelected}
            version={version}
            topics={settings.topics}
            specialCategories={settings.specialCategories}
            reimbursableEnabled={isModuleOn(settings, 'reimbursable')}
            onChanged={reload}
            onAddCard={() => setTab('cartoes')}
          />
        </MonthSwipe>
      )}

      {tab === 'parcelados' && <InstallmentsTab snapshot={snapshot} settings={settings} onChanged={reload} />}

      {tab === 'cartoes' && <CardsTab snapshot={snapshot} onChanged={reload} />}

      {settingsOpen && (
        <ModuleSettingsSheet module="card" onClose={() => setSettingsOpen(false)}>
          <CardSettingsSection settings={snapshot.cardSettings} onSave={handleSettings} />
          <NotificationsSection />
        </ModuleSettingsSheet>
      )}
    </div>
  );
}

type Snapshot = NonNullable<ReturnType<typeof useWallet>['snapshot']>;

// ---------------------------------------------------------------------------
// Fatura
// ---------------------------------------------------------------------------

/** "Fatura de novembro", with the year when it is not this one. */
function billTitle(month: Month, today: string): string {
  const name = formatMonthName(month).toLowerCase();
  return month.slice(0, 4) === today.slice(0, 4) ? `Fatura de ${name}` : `Fatura de ${name} de ${month.slice(0, 4)}`;
}

const STATUS_TONE: Record<BillStatus, string> = {
  open: 'bg-primary/10 text-primary',
  closed: 'bg-warning-bg text-warning',
  late: 'bg-danger-bg text-danger',
  paid: 'bg-success-bg text-success',
  next: 'border-border text-muted border',
};

/** An expense of the bill being edited, with the budget month it is in. */
type Editing = { expense: Expense; month: Month };

function BillTab({
  snapshot,
  month,
  onMonth,
  cardId,
  onCard,
  version,
  topics,
  specialCategories,
  reimbursableEnabled,
  onChanged,
  onAddCard,
}: {
  snapshot: Snapshot;
  month: Month;
  onMonth: (month: Month) => void;
  cardId: string;
  onCard: (cardId: string) => void;
  /** Goes up after every change, to read the bill again. */
  version: number;
  topics: TopicConfig[];
  specialCategories: SpecialCategoryLabels;
  reimbursableEnabled: boolean;
  onChanged: () => Promise<void>;
  /** "Cadastrar cartão": goes to the Cartões tab. */
  onAddCard: () => void;
}) {
  const [loaded, setLoaded] = useState<{ month: Month; version: number; lines: BillLine[] } | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  /** "Lançar compra no cartão" from an empty bill: a new purchase, saved in today's month. */
  const [adding, setAdding] = useState(false);
  const [installmentEdit, setInstallmentEdit] = useState<InstallmentEditRequest | null>(null);
  const { showToast } = useToast();
  // Inside the MonthSwipe of the Cartão, the ‹ › slide the bill like a swipe does.
  const slide = useMonthSwipe();
  const today = snapshot.today;

  useEffect(() => {
    let active = true;
    walletRepository
      .getBillLines(month)
      .then((lines) => {
        if (active) setLoaded({ month, version, lines });
      })
      .catch(() => {
        if (active) setLoaded({ month, version, lines: [] });
      });
    return () => {
      active = false;
    };
  }, [month, version]);

  // Só as linhas da fatura que está na tela: trocando de mês, a anterior não pisca aqui.
  const lines = loaded?.month === month ? loaded.lines : null;
  const card = snapshot.cards.find((item) => item.id === cardId);
  const hasUnassigned =
    snapshot.bills.some((bill) => isUnassignedCard(bill.cardId)) ||
    (lines ?? []).some((line) => isUnassignedCard(line.cardId)) ||
    isUnassignedCard(cardId);
  const options = [
    ...snapshot.cards.map((item) => ({ id: item.id, name: item.name })),
    ...(hasUnassigned ? [{ id: UNASSIGNED_CARD_ID, name: UNASSIGNED_CARD_LABEL }] : []),
  ];
  const visible = (lines ?? []).filter((line) => line.cardId === cardId);
  const bill = cardBillOf(snapshot.cards, snapshot.bills, cardId, month, today);
  // The bank's total, once it closed the bill; what was launched here, otherwise.
  const byBank = bill.launchedTotal !== undefined;
  const launched = lines ? billLinesTotal(visible) : (bill.launchedTotal ?? bill.total);
  const total = byBank ? bill.total : launched;
  // The bank sends no total before it closes: this number is only what was launched, not the debt.
  const launchedOnly =
    !byBank && !bill.paid && snapshot.bankCards.some((item) => item.cardId === cardId);
  const composition = billComposition(visible);

  const bank = useBankCard(card ?? null, month, bill.status, version);
  // "fecha em 23/12", "vence hoje", "atrasada há 3 dias": only when it says more than the badge.
  const label = billStateLabel(bill);
  const stateLine =
    label.toLowerCase() === BILL_STATUS_LABELS[bill.status].toLowerCase() || label === 'em aberto' ? null : label;

  function openLine(line: BillLine) {
    if (line.installmentId && (line.virtual || line.installmentNumber === 0)) {
      setInstallmentEdit({ kind: 'plan', installmentId: line.installmentId });
    } else if (line.installmentId && line.expense) {
      setInstallmentEdit({
        kind: 'scope',
        expense: line.expense,
        installmentId: line.installmentId,
        number: line.installmentNumber ?? 1,
        count: line.installmentCount,
      });
    } else if (line.expense && line.budgetMonth) {
      setEditing({ expense: line.expense, month: line.budgetMonth });
    }
  }

  /** "Mover para a de 30/12": the purchase goes to the bill the bank has it on. */
  async function moveLine(lineId: string, bankDueDate: string) {
    const line = visible.find((item) => item.id === lineId);
    if (!card || !line?.expense || !line.budgetMonth) return;
    const target = billMonthNear(card, bankDueDate);
    const auto = cardBillMonth(card, line.expense.date);
    const rest = { ...line.expense };
    delete rest.billMonth;
    try {
      await budgetRepository.saveExpense(line.budgetMonth, target === auto ? rest : { ...rest, billMonth: target });
      await onChanged();
      showToast(`Foi para a fatura que vence em ${formatDayMonth(billDueDate(card, target))}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Não foi possível mover. Tente de novo.', 'error');
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2 px-4" data-tour="cartao-fatura">
        <button
          type="button"
          onClick={() => (slide ? slide(-1) : onMonth(previousMonth(month)))}
          aria-label="Fatura anterior"
          className="text-foreground hover:bg-card flex h-11 w-11 items-center justify-center rounded-full text-xl"
        >
          ‹
        </button>
        <span className="flex flex-col items-center">
          <span className="text-foreground text-lg font-semibold">{billTitle(month, today)}</span>
          <MonthSwipeHint month={month} />
        </span>
        <button
          type="button"
          onClick={() => (slide ? slide(1) : onMonth(nextMonth(month)))}
          aria-label="Próxima fatura"
          className="text-foreground hover:bg-card flex h-11 w-11 items-center justify-center rounded-full text-xl"
        >
          ›
        </button>
      </div>

      {/* One card at a time: two cards' bills are never added together. */}
      {options.length > 1 && (
        <div className="flex gap-2 overflow-x-auto px-4" data-no-swipe-nav data-tour="cartao-qual-cartao">
          {options.map((option) => (
            <Chip
              key={option.id}
              label={option.name}
              selected={cardId === option.id}
              onClick={() => onCard(option.id)}
            />
          ))}
        </div>
      )}

      <section className="border-border bg-card mx-4 flex flex-col gap-3 rounded-2xl border p-4 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-muted text-sm">
              {bill.dueDate
                ? `vence ${formatWeekdayDayMonth(bill.dueDate)}${
                    bill.closingDate ? ` · fecha ${formatDayMonth(bill.closingDate)}` : ''
                  }`
                : `${UNASSIGNED_CARD_LABEL} · compras de ${formatMonthName(month).toLowerCase()}`}
            </p>
            <p className="text-foreground flex items-center gap-2 text-3xl font-bold tracking-tight tabular-nums">
              {formatBRL(total)}
              {/* Typed by hand and checked by no bank: it may not be the whole bill. */}
              {bank.unlinked && (
                <TriangleAlert
                  role="img"
                  aria-label="Sem conferir com o banco: o valor pode não bater com a fatura"
                  className="text-warning h-5 w-5 shrink-0"
                />
              )}
            </p>
          </div>
          <span
            className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_TONE[bill.status]}`}
            data-tour="cartao-selo"
          >
            {BILL_STATUS_LABELS[bill.status]}
          </span>
        </div>
        {(stateLine || bill.postponedFrom || byBank || launchedOnly) && (
          <p className="text-muted -mt-2 text-xs">
            {[byBank && 'total do banco', launchedOnly && 'só o que você lançou', stateLine, bill.postponedFrom && `o dia ${formatDayMonth(bill.postponedFrom)} caiu num fim de semana`]
              .filter(Boolean)
              .join(' · ')}
          </p>
        )}

        {card && <LimitBar card={card} snapshot={snapshot} debt={bank.debt} now={bank.now} />}

        <BillPayButton bill={bill} onChanged={onChanged} />
      </section>

      {card && bank.unlinked && (
        <Link
          href="/bancos"
          className="border-border mx-4 flex min-h-[44px] items-center gap-2.5 rounded-xl border border-dashed px-4 py-2 text-sm"
        >
          <TriangleAlert aria-hidden className="text-warning h-4 w-4 shrink-0" />
          <span className="text-muted min-w-0 flex-1">Sem conferir com o banco. Pode faltar algum gasto.</span>
          <span className="text-primary shrink-0 font-semibold">Conectar</span>
        </Link>
      )}

      {card && bank.check && lines && (
        <BankBillBlock
          check={bank.check}
          total={launched}
          used={byBank}
          cardId={card.id}
          now={bank.now}
          onLaunch={bank.launch}
          onMove={moveLine}
        />
      )}

      <section className="flex flex-col gap-2 px-4" data-tour="cartao-lancamentos">
        <h2 className="text-muted text-sm font-semibold">Lançamentos desta fatura</h2>
        {lines === null ? (
          <p className="text-muted py-4 text-center text-sm">Carregando…</p>
        ) : visible.length === 0 ? (
          // Nothing yet: say what to do, with the button that does it. A bill already gone by only
          // says it was empty — a purchase made today never lands there.
          <div className="border-border flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-6 text-center">
            <p className="text-muted text-sm">
              {bill.status === 'closed' || bill.status === 'late' || bill.status === 'paid'
                ? 'Nenhuma compra nesta fatura.'
                : snapshot.cards.length === 0
                  ? 'Nenhuma compra ainda. Cadastre seu cartão para saber quando a fatura vence.'
                  : 'Nenhuma compra nesta fatura ainda.'}
            </p>
            {(bill.status === 'open' || snapshot.cards.length === 0) && (
              <button
                type="button"
                onClick={() => (snapshot.cards.length === 0 ? onAddCard() : setAdding(true))}
                className="border-primary text-primary min-h-[44px] rounded-lg border px-4 text-sm font-semibold"
              >
                {snapshot.cards.length === 0 ? 'Cadastrar cartão' : 'Lançar compra no cartão'}
              </button>
            )}
          </div>
        ) : (
          <>
            <ul className="flex flex-col gap-2">
              {visible.map((line) => (
                <li key={`${line.cardId}:${line.id}`}>
                  <button
                    type="button"
                    onClick={() => openLine(line)}
                    className="border-border bg-card flex min-h-[56px] w-full items-center justify-between gap-2 rounded-xl border px-4 py-3 text-left shadow-sm"
                  >
                    <span className="min-w-0">
                      <span className="text-foreground block truncate font-medium">{line.description}</span>
                      <span className="text-muted block text-xs">
                        {formatDayMonth(line.purchaseDate ?? line.date)}
                        {line.installmentId &&
                          line.installmentCount &&
                          ` · parcela ${line.installmentNumber}/${line.installmentCount}`}
                        {line.expense?.billMonth && ' · trocada de fatura'}
                      </span>
                    </span>
                    <span className="text-foreground shrink-0 font-semibold tabular-nums">
                      {formatBRL(line.amount)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="text-muted text-xs">
              {formatBRL(composition.purchases)} em compras · {formatBRL(composition.installments)} em
              parcelas
            </p>
          </>
        )}
      </section>

      {editing && (
        <ExpenseFormSheet
          month={editing.month}
          topics={topics}
          specialCategories={specialCategories}
          reimbursableEnabled={reimbursableEnabled}
          initial={editing.expense}
          onClose={() => setEditing(null)}
          onSave={async (expense) => {
            await budgetRepository.saveExpense(editing.month, expense);
            await onChanged();
            showToast('Gasto salvo.');
          }}
          onDelete={async (id) => {
            await budgetRepository.deleteExpense(editing.month, id);
            await onChanged();
            showToast('Gasto excluído.');
          }}
        />
      )}

      {adding && (
        <ExpenseFormSheet
          month={currentMonthKey()}
          topics={topics}
          specialCategories={specialCategories}
          reimbursableEnabled={reimbursableEnabled}
          cardEnabled
          startOnCard
          closedMonths={snapshot.closedMonths}
          onClose={() => setAdding(false)}
          onSave={async (expense) => {
            await budgetRepository.saveExpense(currentMonthKey(), expense);
            await onChanged();
            showToast('Compra salva.');
          }}
          onSaveInstallment={async (plan) => {
            await walletRepository.saveInstallment(plan);
            await onChanged();
            showToast('Compra parcelada salva.');
          }}
        />
      )}

      {bank.launching && card && (
        <ExpenseFormSheet
          month={bank.launching.date.slice(0, 7)}
          topics={topics}
          specialCategories={specialCategories}
          reimbursableEnabled={reimbursableEnabled}
          draft={{
            description: bank.launching.description,
            amount: bank.launching.amount,
            date: bank.launching.date,
            singleInstallmentCard: true,
            cardId: card.id,
            source: 'import',
          }}
          onClose={() => bank.launch(null)}
          onSave={async (expense) => {
            const missing = bank.launching!;
            await banksRepository.review({
              action: 'expense',
              transactionIds: [missing.id],
              month: missing.date.slice(0, 7),
              expense,
            });
            await onChanged();
            showToast('Compra lançada.');
          }}
        />
      )}

      {installmentEdit && (
        <InstallmentEditor
          request={installmentEdit}
          data={{
            plans: snapshot.installments,
            cards: snapshot.cards,
            closedMonths: snapshot.closedMonths,
          }}
          onClose={() => setInstallmentEdit(null)}
          onChanged={onChanged}
          onEditSingle={(expense) => {
            setInstallmentEdit(null);
            const line = visible.find((item) => item.expense?.id === expense.id);
            setEditing({ expense, month: line?.budgetMonth ?? expense.date.slice(0, 7) });
          }}
        />
      )}
    </div>
  );
}

/**
 * What the bank says about the card on the screen (the Bancos module, for the accounts that have
 * it): the limit used, and this bill next to the bank's. Everything stays null without the module,
 * while it loads, or when the read fails: the bill shows the same without it.
 */
function useBankCard(card: CreditCard | null, month: Month, status: BillStatus, version: number) {
  const { settings } = useSettings();
  const { user } = useAuth();
  const on = mayUseModule(user, 'banks') && isModuleOn(settings, 'banks') && isModuleOn(settings, 'expenses');
  const [debts, setDebts] = useState<BankCardDebt[] | null>(null);
  const [check, setCheck] = useState<{ key: string; value: BankBillCheck | null } | null>(null);
  const [launching, setLaunching] = useState<BillMissing | null>(null);
  const [now] = useState(() => Date.now());
  const cardId = card?.id ?? null;
  const debt = cardId ? (debts?.find((item) => item.cardId === cardId) ?? null) : null;
  const linked = debts !== null && debt !== null;
  const key = `${cardId}:${month}:${version}`;
  // A bill after the open one has nothing of the bank yet.
  const wanted = on && linked && status !== 'next';

  useEffect(() => {
    if (!on) return;
    let active = true;
    banksRepository
      .getCardDebts()
      .then((next) => {
        if (active) setDebts(next);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [on, version]);

  useEffect(() => {
    if (!wanted || !cardId) return;
    let active = true;
    banksRepository
      .getCardBillCheck(cardId, month)
      .then((value) => {
        if (active) setCheck({ key, value });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [wanted, cardId, month, key]);

  return {
    debt: on ? debt : null,
    /** A card no bank card is tied to: nothing checks its bill. */
    unlinked: on && debts !== null && cardId !== null && debt === null,
    check: wanted && check?.key === key ? check.value : null,
    now,
    /** The bank's purchase being launched from "Faltam aqui". */
    launching,
    launch: (missing: BillMissing | null) => setLaunching(missing),
  };
}

/**
 * This bill next to the bank's. A closed bill: the bank's total, which is the one that counts, beside
 * what was launched (`total`), what the bank has that is not here ("Lançar") and what is here but on another bill of the bank ("Mover"). The open
 * one: only how many of the bank's purchases so far are here (the bank sends no total before it
 * closes). Nothing changes by itself.
 */
function BankBillBlock({
  check,
  total,
  used,
  cardId,
  now,
  onLaunch,
  onMove,
}: {
  check: BankBillCheck;
  /** What was launched here adds up to. */
  total: number;
  /** The bill above already shows the bank's total. */
  used: boolean;
  cardId: string;
  now: number;
  onLaunch: (missing: BillMissing) => void;
  onMove: (lineId: string, bankDueDate: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const updated = check.updatedAt ? `Dados do banco ${formatAgo(check.updatedAt, now)}.` : null;
  const review = `/bancos/conferir?tipo=gastos&cartao=${encodeURIComponent(cardId)}`;

  if (check.kind === 'open') {
    if (check.count === 0) return null;
    // Launched on the bill next to this one is launched all the same.
    const left = check.missing.length;
    return (
      <section
        className="border-border mx-4 flex flex-col gap-1.5 rounded-xl border px-4 py-3 text-sm"
        data-tour="cartao-banco"
      >
        <p className="text-foreground font-medium">No banco, até agora</p>
        <p className="text-muted">
          {check.count === 1 ? '1 compra desta fatura' : `${check.count} compras desta fatura`}
          {left === 0
            ? ', todas aqui.'
            : `, ${check.count - left} aqui. ${left === 1 ? 'Falta 1.' : `Faltam ${left}.`}`}
        </p>
        {left > 0 && (
          <Link href={review} className="text-primary min-h-[40px] self-start py-2 font-semibold">
            Conferir
          </Link>
        )}
        <p className="text-muted text-xs">O banco só manda o total quando a fatura fecha. {updated}</p>
      </section>
    );
  }

  const diff = check.bankTotal === null ? null : Math.round((check.bankTotal - total) * 100) / 100;
  const clean =
    diff === 0 && check.missing.length === 0 && check.elsewhere.length === 0 && check.onOther.count === 0;
  return (
    <section
      className="border-border mx-4 flex flex-col gap-2 rounded-xl border px-4 py-3 text-sm"
      data-tour="cartao-banco"
    >
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-muted">
          Fatura do banco{check.bankDueDate ? ` (vence ${formatDayMonth(check.bankDueDate)})` : ''}
        </span>
        <span className="text-foreground font-semibold tabular-nums">
          {check.bankTotal === null ? '—' : formatBRL(check.bankTotal)}
        </span>
      </div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-muted">Lançado aqui</span>
        <span className="text-foreground font-semibold tabular-nums">{formatBRL(total)}</span>
      </div>
      {clean ? (
        <p className="text-success font-medium">✓ Confere com o banco</p>
      ) : (
        diff !== null &&
        diff !== 0 && (
          <p className="text-muted">
            {diff > 0 ? `O banco tem ${formatBRL(diff)} a mais.` : `Aqui tem ${formatBRL(-diff)} a mais.`}
            {used && ' A fatura e a dívida já usam o valor do banco.'}
            {check.missing.length === 0 &&
              check.elsewhere.length === 0 &&
              check.onOther.count === 0 &&
              ' Pode ser juros, um estorno ou algo que o banco não detalhou.'}
          </p>
        )
      )}

      {check.onOther.count > 0 && (
        <p className="text-muted">
          {check.onOther.count === 1 ? '1 compra desta fatura está' : `${check.onOther.count} compras desta fatura estão`}{' '}
          aqui em outra fatura ({formatBRL(check.onOther.amount)}).
        </p>
      )}

      {check.missing.length > 0 && (
        <div className="flex flex-col gap-1">
          <p className="text-foreground font-medium">
            {check.missing.length === 1 ? 'Falta aqui 1 compra' : `Faltam aqui ${check.missing.length} compras`}
          </p>
          <ul className="divide-border flex flex-col divide-y">
            {check.missing.map((missing) => (
              <li key={missing.id} className="flex items-center gap-2 py-1.5">
                <span className="min-w-0 flex-1">
                  <span className="text-foreground block truncate">{missing.description}</span>
                  <span className="text-muted block text-xs">
                    {formatDayMonth(missing.date)}
                    {missing.installment && ` · parcela ${missing.installment}`} · {formatBRL(missing.amount)}
                  </span>
                </span>
                {/* An instalment is launched as the whole purchase, where the check of the month does it. */}
                {missing.installment ? (
                  <Link href={review} className="text-primary min-h-[40px] shrink-0 px-1 py-2 font-semibold">
                    Conferir
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => onLaunch(missing)}
                    className="text-primary min-h-[40px] shrink-0 px-1 font-semibold"
                  >
                    Lançar
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {check.elsewhere.length > 0 && (
        <div className="flex flex-col gap-1">
          <p className="text-foreground font-medium">No banco, em outra fatura</p>
          <ul className="divide-border flex flex-col divide-y">
            {check.elsewhere.map((line) => (
              <li key={line.lineId} className="flex items-center gap-2 py-1.5">
                <span className="min-w-0 flex-1">
                  <span className="text-foreground block truncate">{line.description}</span>
                  <span className="text-muted block text-xs">{formatBRL(line.amount)}</span>
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setBusy(true);
                    void onMove(line.lineId, line.bankDueDate).finally(() => setBusy(false));
                  }}
                  className="text-primary min-h-[40px] shrink-0 px-1 text-right font-semibold disabled:opacity-50"
                >
                  Mover para a de {formatDayMonth(line.bankDueDate)}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {updated && <p className="text-muted text-xs">{updated}</p>}
    </section>
  );
}

/** "Marcar como paga" (or "Marcar como não paga"): the one thing a bill asks of the person. */
function BillPayButton({ bill, onChanged }: { bill: CardBill; onChanged: () => Promise<void> }) {
  const confirm = useConfirm();
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<void>, message: string) {
    setBusy(true);
    try {
      await action();
      await onChanged();
      showToast(message);
    } catch {
      showToast('Não foi possível salvar. Tente de novo.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handlePay() {
    const confirmed = await confirm({
      title: 'Marcar como paga?',
      message: (
        <>
          <strong>{bill.cardName}</strong> (fatura de {formatMonthName(bill.month).toLowerCase()}),{' '}
          {formatBRL(bill.total)}: sai da dívida{isUnassignedCard(bill.cardId) ? '.' : ' e os avisos param.'}
        </>
      ),
      confirmLabel: 'Marcar como paga',
      cancelLabel: 'Ainda não',
    });
    if (!confirmed) return;
    await run(
      () => walletRepository.payBill({ cardId: bill.cardId, month: bill.month }),
      'Fatura marcada como paga.',
    );
  }

  if (bill.paid) {
    return (
      <button
        type="button"
        disabled={busy}
        onClick={() =>
          void run(
            () => walletRepository.unpayBill({ cardId: bill.cardId, month: bill.month }),
            'Fatura marcada como não paga.',
          )
        }
        className="text-primary min-h-[40px] self-start text-sm font-semibold disabled:opacity-50"
        data-tour="cartao-pagar"
      >
        Marcar como não paga
      </button>
    );
  }
  // Nothing to pay on a bill with nothing in it, nor on one after the open bill.
  if (bill.total <= 0 || bill.future) return null;
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => void handlePay()}
      className="bg-primary text-primary-foreground min-h-[44px] rounded-lg px-4 text-sm font-semibold disabled:opacity-50"
      data-tour="cartao-pagar"
    >
      Marcar como paga
    </button>
  );
}

/**
 * How much of the limit is still free, when the person chose to track one, and what the bank says
 * is used. A card tied to a bank uses the bank's number alone (the same as the Reserva's debt);
 * only when the bank sent none is the bar what was launched.
 */
function LimitBar({
  card,
  snapshot,
  debt,
  now,
}: {
  card: CreditCard;
  snapshot: Snapshot;
  debt: BankCardDebt | null;
  now: number;
}) {
  const byBank = snapshot.bankCards.find((item) => item.cardId === card.id);
  const limitOfBank = byBank?.limit ?? card.limit ?? null;
  if (byBank) {
    const read = byBank.updatedAt ? `pelo banco, ${formatAgo(byBank.updatedAt, now)}` : 'pelo banco';
    if (limitOfBank === null) {
      return (
        <p className="text-muted text-xs">
          {formatBRL(byBank.debt)} em uso no cartão, {read}.
        </p>
      );
    }
    const use = cardLimitUse(limitOfBank, byBank.debt, 0);
    return <LimitUse use={use} note={`${formatBRL(use.used)} em uso com as parcelas a vencer, ${read}.`} />;
  }
  const bankUsed = debt?.amount ?? null;
  const bankLimit = debt?.creditLimit ?? null;
  const when = debt?.updatedAt ? `, ${formatAgo(debt.updatedAt, now)}` : '';
  if (card.limit === undefined && (bankUsed === null || bankLimit === null)) {
    return bankUsed === null ? null : (
      <p className="text-muted text-xs">
        No banco: {formatBRL(bankUsed)} usados{when}.
      </p>
    );
  }
  // The bills of this card still to pay, and those after the open one (instalments, and a purchase
  // in 1× moved ahead by hand): all of it is limit in use.
  const unpaid = snapshot.bills.filter((bill) => bill.cardId === card.id && !bill.paid);
  const sumOf = (bills: CardBill[]) => bills.reduce((sum, bill) => sum + bill.total, 0);
  const use =
    card.limit !== undefined
      ? cardLimitUse(
          card.limit,
          sumOf(unpaid.filter((bill) => !bill.future)),
          sumOf(unpaid.filter((bill) => bill.future)),
        )
      : cardLimitUse(bankLimit ?? 0, bankUsed ?? 0, 0);

  return (
    <LimitUse
      use={use}
      note={card.limit !== undefined ? 'já sem as faturas e parcelas a vencer' : 'pelo que o banco diz'}
    >
      {bankUsed !== null && (
        <p className="text-muted text-xs">
          No banco: {formatBRL(bankUsed)} usados{bankLimit !== null ? ` de ${formatBRL(bankLimit)}` : ''}
          {when}.
        </p>
      )}
    </LimitUse>
  );
}

function LimitUse({
  use,
  note,
  children,
}: {
  use: ReturnType<typeof cardLimitUse>;
  note: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5" data-tour="cartao-limite">
      <p className={`text-sm font-medium ${use.over ? 'text-danger' : 'text-foreground'}`}>
        {use.over
          ? `${formatBRL(Math.abs(use.available))} acima do limite`
          : `${formatBRL(use.available)} de ${formatBRL(use.limit)} disponíveis`}
      </p>
      <ProgressBar usedPct={use.usedPct} state={use.over ? 'danger' : computeProgressState(use.usedPct)} />
      <p className="text-muted text-xs">{note}</p>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Parcelados
// ---------------------------------------------------------------------------

function InstallmentsTab({
  snapshot,
  settings,
  onChanged,
}: {
  snapshot: Snapshot;
  settings: BudgetSettings;
  onChanged: () => Promise<void>;
}) {
  const { showToast } = useToast();
  const [showFinished, setShowFinished] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  /** The purchase whose remaining charges are being paid ahead of time. */
  const [advancing, setAdvancing] = useState<InstallmentPlan | null>(null);
  const topics = settings.topics;
  const today = snapshot.today;
  const openOf = openBillMonthOf(snapshot.cards, today);
  const plans = [...snapshot.installments].sort(
    (a, b) =>
      remainingInstallments(a, today) - remainingInstallments(b, today) ||
      a.name.localeCompare(b.name, 'pt-BR'),
  );
  const active = plans.filter((plan) => !isInstallmentFinished(plan, today));
  const finished = plans.filter((plan) => isInstallmentFinished(plan, today));

  const charges = plannedCharges(snapshot.installments);
  const openKeys = new Set(openBills(snapshot.bills).map(billKey));
  const inOpenBills = charges
    .filter((charge) => openKeys.has(`${charge.cardId}:${charge.month}`))
    .reduce((sum, charge) => sum + charge.amount, 0);
  const ahead = futureInstallmentTotal(snapshot.installments, snapshot.cards, today);

  // The bills after each card's open one, by the month they are due.
  const nextMonths = new Map<Month, number>();
  for (const charge of charges) {
    if (charge.month <= openOf(charge.cardId)) continue;
    nextMonths.set(charge.month, (nextMonths.get(charge.month) ?? 0) + charge.amount);
  }

  function planRow(plan: InstallmentPlan) {
    const left = remainingInstallments(plan, today);
    const topic = plan.topicId ? topics.find((item) => item.id === plan.topicId)?.name : undefined;
    const paid = plan.paidCount ?? 0;
    const advanced = plan.advancedCount ?? 0;
    return (
      <li key={plan.id} className="border-border bg-card rounded-xl border shadow-sm">
        <button
          type="button"
          onClick={() => setEditing(plan.id)}
          className="flex w-full items-center gap-3 px-4 py-3 text-left"
        >
          <div className="min-w-0 flex-1">
            <p className="text-foreground truncate font-medium">{plan.name}</p>
            <p className="text-muted text-xs">
              {cardNameOf(snapshot.cards, plan.cardId ?? UNASSIGNED_CARD_ID)}
              {topic ? ` · ${topic}` : ''} · {left} de {plan.count} a pagar · fim{' '}
              {formatMonthShort(installmentEndDate(plan).slice(0, 7))}
            </p>
            <p className="text-muted text-xs">
              {plan.accounting === 'upfront'
                ? `contou tudo em ${formatMonthShort((plan.purchaseDate ?? plan.firstDebitDate).slice(0, 7))}`
                : `conta ${formatBRL(installmentAmount(plan))} por mês`}
            </p>
            {(paid > 0 || advanced > 0) && (
              <p className="text-muted text-xs">
                {[
                  paid > 0
                    ? `${paid} ${paid === 1 ? 'parcela paga' : 'parcelas pagas'} antes do cadastro`
                    : null,
                  advanced > 0
                    ? `${advanced} ${advanced === 1 ? 'parcela adiantada' : 'parcelas adiantadas'}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            )}
          </div>
          <p className="text-foreground shrink-0 font-semibold tabular-nums">
            {formatBRL(installmentAmount(plan))}
          </p>
        </button>
        {left > 0 && (
          <div className="border-border flex border-t">
            <button
              type="button"
              onClick={() => setAdvancing(plan)}
              className="text-primary min-h-[44px] flex-1 text-sm font-semibold"
            >
              Adiantar parcelas
            </button>
          </div>
        )}
      </li>
    );
  }

  return (
    <div className="flex flex-col gap-3" data-tour="cartao-aba-parcelados">
      <section className="border-border bg-card mx-4 flex flex-col gap-2 rounded-2xl border p-4 shadow-sm">
        <p className="text-muted text-sm">Já comprometido</p>
        <div className="grid grid-cols-2 gap-2">
          <div className="bg-background rounded-xl px-3 py-2">
            <p className="text-muted text-xs">Nas faturas em aberto</p>
            <p className="text-foreground text-base font-semibold tabular-nums">{formatBRL(inOpenBills)}</p>
          </div>
          <div className="bg-background rounded-xl px-3 py-2">
            <p className="text-muted text-xs">Nos próximos meses</p>
            <p className="text-foreground text-base font-semibold tabular-nums">{formatBRL(ahead)}</p>
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-2 px-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-muted text-sm font-semibold">Compras parceladas</h2>
          <button
            type="button"
            onClick={() => setCreating(true)}
            aria-label="Cadastrar compra parcelada"
            data-tour="cartao-parcelado-novo"
            className="bg-primary text-primary-foreground flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
          >
            +
          </button>
        </div>
        {active.length === 0 ? (
          <div className="border-border text-muted flex flex-col gap-3 rounded-xl border border-dashed px-4 py-6 text-center text-sm">
            <p>Nenhuma compra parcelada.</p>
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="bg-primary text-primary-foreground mx-auto min-h-[44px] rounded-lg px-4 text-sm font-semibold"
            >
              Cadastrar uma que já vinha pagando
            </button>
          </div>
        ) : (
          <ul className="flex flex-col gap-2">{active.map(planRow)}</ul>
        )}
      </section>

      {nextMonths.size > 0 && (
        <section className="flex flex-col gap-2 px-4">
          <h2 className="text-muted text-sm font-semibold">Próximas faturas</h2>
          <ul className="border-border bg-card divide-border flex flex-col divide-y rounded-xl border px-4 shadow-sm">
            {[...nextMonths.entries()]
              .sort(([a], [b]) => a.localeCompare(b))
              .slice(0, 12)
              .map(([key, amount]) => (
                <li key={key} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span className="text-muted">{formatMonthLabel(key)}</span>
                  <span className="text-foreground font-medium tabular-nums">{formatBRL(amount)}</span>
                </li>
              ))}
          </ul>
        </section>
      )}

      {finished.length > 0 && (
        <section className="px-4">
          <button
            type="button"
            onClick={() => setShowFinished((open) => !open)}
            className="border-border text-muted min-h-[44px] w-full rounded-lg border text-sm font-medium"
          >
            {showFinished ? 'Ocultar' : 'Mostrar'} encerrados ({finished.length})
          </button>
          {showFinished && <ul className="mt-2 flex flex-col gap-2 opacity-60">{finished.map(planRow)}</ul>}
        </section>
      )}

      {editing && (
        <InstallmentEditor
          request={{ kind: 'plan', installmentId: editing }}
          data={{
            plans: snapshot.installments,
            cards: snapshot.cards,
            closedMonths: snapshot.closedMonths,
            today: snapshot.today,
          }}
          onClose={() => setEditing(null)}
          onChanged={onChanged}
          onEditSingle={() => setEditing(null)}
        />
      )}

      {creating && (
        <InstallmentFormSheet
          topics={topics}
          specialCategories={settings.specialCategories}
          showReimbursable={isModuleOn(settings, 'reimbursable')}
          cards={snapshot.cards}
          closedMonths={snapshot.closedMonths}
          today={today}
          onClose={() => setCreating(false)}
          onSave={async (plan) => {
            await walletRepository.saveInstallment(plan);
            await onChanged();
            showToast('Compra parcelada cadastrada.');
          }}
        />
      )}

      {advancing && (
        <AdvanceInstallmentSheet
          plan={advancing}
          today={today}
          onClose={() => setAdvancing(null)}
          onConfirm={async (input) => {
            await walletRepository.advanceInstallment(advancing.id, input);
            await onChanged();
            showToast('Parcelas adiantadas.');
          }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Cartões
// ---------------------------------------------------------------------------

function CardsTab({ snapshot, onChanged }: { snapshot: Snapshot; onChanged: () => Promise<void> }) {
  const confirm = useConfirm();
  const { showToast } = useToast();
  const [editing, setEditing] = useState<CreditCard | 'new' | null>(null);
  const { cards } = snapshot;
  const debts = useBankDebts();

  async function write(action: () => Promise<void>, message: string) {
    try {
      await action();
      await onChanged();
      showToast(message);
    } catch {
      showToast('Não foi possível salvar. Tente de novo.', 'error');
    }
  }

  async function handleDelete(card: CreditCard) {
    const confirmed = await confirm({
      title: 'Excluir cartão',
      message: (
        <>
          As compras de <strong>{card.name}</strong> passam para a fatura &ldquo;{UNASSIGNED_CARD_LABEL}
          &rdquo;.
        </>
      ),
      confirmLabel: 'Excluir',
      cancelLabel: 'Manter',
      destructive: true,
    });
    if (!confirmed) {
      showToast('Operação cancelada. Nenhuma alteração foi realizada.', 'info');
      return;
    }
    await write(() => walletRepository.deleteCard(card.id), 'Cartão excluído.');
    setEditing(null);
  }

  return (
    <div className="flex flex-col gap-3" data-tour="cartao-aba-cartoes">
      <section className="flex flex-col gap-2 px-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-muted text-sm font-semibold">Seus cartões</h2>
          <button
            type="button"
            onClick={() => setEditing('new')}
            aria-label="Novo cartão"
            className="bg-primary text-primary-foreground flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
          >
            +
          </button>
        </div>

        {cards.length === 0 ? (
          <div className="border-border bg-card flex flex-col gap-3 rounded-xl border p-4 text-sm shadow-sm">
            <p className="text-muted">
              Cadastre seu cartão para saber quando a fatura vence e acompanhar o limite.
            </p>
            <button
              type="button"
              onClick={() => setEditing('new')}
              className="bg-primary text-primary-foreground min-h-[44px] rounded-lg px-4 text-sm font-semibold"
            >
              Cadastrar cartão
            </button>
          </div>
        ) : (
          <ul className="flex flex-col gap-2">
            {cards.map((card) => (
              <li key={card.id} className="border-border bg-card rounded-xl border shadow-sm">
                <button
                  type="button"
                  onClick={() => setEditing(card)}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-foreground truncate font-medium">
                      {card.name}
                      {card.isDefault && cards.length > 1 && (
                        <span className="text-muted text-xs font-normal"> · padrão</span>
                      )}
                    </p>
                    <p className="text-muted text-xs">
                      Vence dia {card.dueDay}
                      {card.closingDay ? ` · fecha dia ${card.closingDay}` : ''} ·{' '}
                      {card.notifyEnabled
                        ? notifyBeforeLabel(card.notifyBeforeDays).toLowerCase()
                        : 'sem aviso'}
                      {card.limit !== undefined && ` · limite de ${formatBRL(card.limit)}`}
                    </p>
                  </div>
                  <span className="text-muted shrink-0 text-sm">Editar</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="text-muted px-4 text-xs">
        Compra sem cartão escolhido vai para a fatura &ldquo;{UNASSIGNED_CARD_LABEL}&rdquo;.
      </p>

      {editing && (
        <CardFormSheet
          initial={editing === 'new' ? undefined : editing}
          isFirst={cards.length === 0}
          order={cards.length}
          bankDays={editing === 'new' ? null : (debts?.find((debt) => debt.cardId === editing.id) ?? null)}
          onClose={() => setEditing(null)}
          onSave={async (card) => {
            await write(() => walletRepository.saveCard(card), 'Cartão salvo.');
            setEditing(null);
          }}
          onDelete={editing === 'new' ? undefined : () => handleDelete(editing)}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Configurações do módulo
// ---------------------------------------------------------------------------

function CardSettingsSection({
  settings,
  onSave,
}: {
  settings: CardSettings;
  onSave: (settings: CardSettings) => Promise<void>;
}) {
  const [notifyTime, setNotifyTime] = useState(settings.notifyTime);

  return (
    <section className="flex flex-col gap-3 px-4">
      <h2 className="text-muted text-sm font-semibold">Avisos da fatura</h2>
      <div className="border-border bg-card flex flex-col gap-4 rounded-xl border p-4 shadow-sm">
        <label className="text-muted flex items-center justify-between gap-3 text-sm font-medium">
          Horário do aviso
          <input
            type="time"
            value={notifyTime}
            onChange={(event) => {
              setNotifyTime(event.target.value);
              if (/^\d{2}:\d{2}$/.test(event.target.value)) {
                void onSave({ ...settings, notifyTime: event.target.value });
              }
            }}
            className={`${INPUT} w-32`}
          />
        </label>
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-foreground text-sm font-medium">Insistir até marcar como paga</p>
            <p className="text-muted text-xs">Um aviso por dia, até uma semana, até pagar.</p>
          </div>
          <Switch
            checked={settings.repeatUntilPaid}
            label="Insistir até marcar como paga"
            onChange={(checked) => void onSave({ ...settings, repeatUntilPaid: checked })}
          />
        </div>
      </div>
    </section>
  );
}

/** What the banks say about each card tied to one (the Bancos module); null without it. */
function useBankDebts(): BankCardDebt[] | null {
  const { settings } = useSettings();
  const { user } = useAuth();
  const on = mayUseModule(user, 'banks') && isModuleOn(settings, 'banks');
  const [debts, setDebts] = useState<BankCardDebt[] | null>(null);
  useEffect(() => {
    if (!on) return;
    let active = true;
    banksRepository
      .getCardDebts()
      .then((next) => {
        if (active) setDebts(next);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [on]);
  return on ? debts : null;
}
