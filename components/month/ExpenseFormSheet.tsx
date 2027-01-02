'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { CreditCard } from 'lucide-react';
import {
  createId,
  amountToInputValue,
  billDueDate,
  cardBillMonth,
  defaultDateForMonth,
  describeSplit,
  formatBRL,
  formatMonthName,
  formatWeekdayDayMonth,
  investmentTopicId,
  monthsTouchedBy,
  nextChargeDate,
  ownText,
  parseAmountInput,
  purchaseTotal,
  resolveQuickCategories,
  resolveSpecialCategoryLabels,
  shiftMonth,
  specialCategoryLabel,
  validateExpense,
  type CategoryKind,
  type Expense,
  type ExpenseSource,
  type InstallmentAccounting,
  type InstallmentPlan,
  type LateExpenseDestination,
  type Month,
  type SpecialCategoryLabels,
  type TopicConfig,
} from '@/lib/budget';
import { useCards } from '@/components/cards/CardsProvider';
import { useOptionalSettings } from '@/components/providers/SettingsProvider';
import { ClosedMonthsNotice, closedMonthsOf, joinMonths } from '@/components/card/ClosedMonthsNotice';
import { InstallmentOptions, MAX_INSTALLMENTS } from '@/components/card/InstallmentOptions';
import { AmountInput } from '@/components/ui/AmountInput';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { CardPicker } from '@/components/ui/CardPicker';
import { CategoryPicker } from '@/components/ui/CategoryPicker';
import { Chip } from '@/components/ui/Chip';
import { UsedNameChip } from '@/components/ui/UsedNameChip';
import { useConfirm } from '@/components/ui/ConfirmSheet';
import { TagPicker } from '@/components/tags/TagPicker';
import { useReopenMonths } from './useReopenMonths';

/** What happens to a new expense dated in an earlier month, said before it is saved. */
function lateExpenseNotice(destination: LateExpenseDestination, from: Month): string {
  const there = formatMonthName(destination.month);
  const here = formatMonthName(from).toLowerCase();
  if (!destination.closed) {
    return `Esse gasto vai para ${there.toLowerCase()}, o mês da data, e sai das categorias de lá.`;
  }
  const closed = `${there} já está fechado, mas o gasto entra nele assim mesmo e sai das categorias de lá.`;
  return destination.reachesFrom
    ? `${closed} Como a sobra veio para ${here}, ${here} diminui junto.`
    : `${closed} A sobra de ${there.toLowerCase()} não veio para ${here}, então ${here} não muda.`;
}

interface ExpenseFormSheetProps {
  month: Month;
  topics: TopicConfig[];
  specialCategories: SpecialCategoryLabels;
  /** Whether the "Reembolso" module is on for this user. */
  reimbursableEnabled?: boolean;
  /** Whether the card module is on: without it the card question is not asked. */
  cardEnabled?: boolean;
  initial?: Expense;
  /** A new expense filled in ahead (from the bank review or a bill of Contas do mês), still to be checked. */
  draft?: Partial<Expense>;
  /** What the person called the last purchase of this shop, offered under the empty description. */
  usedName?: string | null;
  /** Overrides the sheet's title, e.g. when the form is confirming a recurring expense. */
  title?: string;
  /** The category is already decided by whoever opened the form (a "Reembolso" from the bank): not asked. */
  hideCategory?: boolean;
  /** A line above the fields, e.g. the warning shown while editing a single instalment. */
  note?: ReactNode;
  defaultCategoryKind?: CategoryKind;
  /** The category of the four a new expense starts on, instead of the first one. */
  defaultTopicId?: string;
  /** A new expense that opens already as a card purchase ("Lançar compra no cartão" in Cartão). */
  startOnCard?: boolean;
  /** False when the form is opened only to be shown (a tour step): no keyboard over it. */
  autoFocusAmount?: boolean;
  /**
   * Saves a purchase split into instalments. Without it the form never offers to split one.
   */
  onSaveInstallment?: (plan: InstallmentPlan) => Promise<void>;
  /**
   * Whether "À vista / Parcelado" may be offered at all. The default is "only a purchase that
   * does not exist yet": editing a line of a month must not turn it into a series that rewrites
   * months it never touched. A recurring expense being launched *is* a new purchase, so it says
   * so explicitly and gets the choice like any other.
   */
  allowSplit?: boolean;
  /**
   * A split already decided elsewhere, which the form opens with instead of "À vista": a
   * recurring template that says it is paid in N times brings its own number and mode, so
   * launching it is a confirmation, not a form to fill again.
   */
  installmentDraft?: { count: number; accounting: InstallmentAccounting };
  /** Competences already closed: a purchase whose charges land in one is refused here too. */
  closedMonths?: Month[];
  /**
   * Where a new expense dated in an earlier month goes (see `lateExpenseDestination`), so the form
   * says it before saving. Without it, a date outside `month` is only a warning.
   */
  lateDestinationOf?: (date: string) => Promise<LateExpenseDestination | null>;
  /**
   * The expense is in a closed month: only its tags may change (they change no number), saved
   * with `onSaveTags`; every other field is shown but locked.
   */
  tagsOnly?: boolean;
  onSaveTags?: (tagIds: string[]) => Promise<void>;
  onClose: () => void;
  onSave: (expense: Expense) => Promise<void>;
  onDelete?: (expenseId: string) => Promise<void>;
}

export function ExpenseFormSheet({
  month,
  topics,
  specialCategories,
  reimbursableEnabled = false,
  cardEnabled = true,
  initial,
  draft,
  usedName,
  title,
  hideCategory = false,
  note,
  defaultCategoryKind,
  defaultTopicId,
  startOnCard,
  autoFocusAmount = true,
  onSaveInstallment,
  allowSplit,
  installmentDraft,
  closedMonths = [],
  lateDestinationOf,
  tagsOnly = false,
  onSaveTags,
  onClose,
  onSave,
  onDelete,
}: ExpenseFormSheetProps) {
  const confirm = useConfirm();
  const reopenMonths = useReopenMonths();
  const activeTopics = useMemo(
    () => topics.filter((t) => !t.archived).sort((a, b) => a.order - b.order),
    [topics],
  );
  const labels = resolveSpecialCategoryLabels(specialCategories);
  // Which categories show straight away (the rest wait behind "Outras"): the person's own choice.
  const settingsContext = useOptionalSettings();
  const currentSettings = settingsContext?.settings;
  const quick = currentSettings
    ? resolveQuickCategories(currentSettings.quickCategories, activeTopics)
    : undefined;
  // Turning the module off never hides an expense that is already "Reembolso": it stays
  // editable (and the user can move it to another category) instead of becoming unreachable.
  const showReimbursable = reimbursableEnabled || initial?.categoryKind === 'reimbursable';

  const prefill: Partial<Expense> | undefined = initial ?? draft;
  const source: ExpenseSource | undefined = initial ? initial.source : draft?.source;
  const [amount, setAmount] = useState(
    prefill?.amount !== undefined ? amountToInputValue(prefill.amount) : '',
  );
  const [categoryKind, setCategoryKind] = useState<CategoryKind>(
    prefill?.categoryKind ?? defaultCategoryKind ?? 'topic',
  );
  // A draft without a category leaves the choice to the user instead of picking the first one.
  const [topicId, setTopicId] = useState<string | undefined>(
    initial?.topicId ??
      (draft
        ? draft.topicId
        : (activeTopics.find((topic) => topic.id === defaultTopicId) ?? activeTopics[0])?.id),
  );
  // What the bank called it is shown beside the field, which waits for the person's own words.
  const bankDescription = prefill?.bankDescription;
  const [description, setDescription] = useState(ownText(prefill?.description, bankDescription));
  const [date, setDate] = useState(prefill?.date ?? defaultDateForMonth(month));
  const [singleInstallmentCard, setSingleInstallmentCard] = useState(
    prefill?.singleInstallmentCard ?? startOnCard ?? false,
  );
  const { cards, defaultCard } = useCards();
  // A new card purchase starts on the default card; one that already exists keeps its own
  // (and keeps having none, when the person chose not to say which card it was).
  const [cardId, setCardId] = useState<string | undefined>(
    prefill ? prefill.cardId : (defaultCard?.id ?? undefined),
  );
  const [splitting, setSplitting] = useState(Boolean(installmentDraft));
  /** "De cada parcela": the amount typed is one charge, and the purchase is that times the count. */
  const [perCharge, setPerCharge] = useState(false);
  const [installment, setInstallment] = useState(() => {
    // The first charge follows the card the form opened on, which is not always the default one.
    const chosen = cards.find((card) => card.id === cardId) ?? defaultCard;
    return {
      count: installmentDraft ? String(installmentDraft.count) : '',
      // The bill of the purchase's day, not of today: a purchase typed a few days later still
      // starts on the bill it was made in.
      firstDebitDate: chosen ? nextChargeDate(chosen, date) : date,
      accounting: (installmentDraft?.accounting ?? 'upfront') as InstallmentAccounting,
    };
  });
  /**
   * The bill a purchase in 1× was moved to by hand ("Vai para a fatura que vence em …" ‹ ›); null:
   * the one its day and card give. Changing the day or the card goes back to that one.
   */
  const [billMonth, setBillMonth] = useState<Month | null>(prefill?.billMonth ?? null);
  const [tagIds, setTagIds] = useState<string[]>(prefill?.tagIds ?? []);
  const [errors, setErrors] = useState<string[]>([]);
  const [closed, setClosed] = useState<Month[] | null>(null);
  const [late, setLate] = useState<{ date: string; destination: LateExpenseDestination | null } | null>(null);
  const [saving, setSaving] = useState(false);

  const needsTopic = categoryKind === 'topic';
  const onCard = cardEnabled && singleInstallmentCard;
  const chosenCard = cardId ? cards.find((card) => card.id === cardId) : undefined;
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date);
  const autoBill = chosenCard && validDate ? cardBillMonth(chosenCard, date) : null;
  /** Changes the purchase's day or card: the bill and the first charge follow it again. */
  function retarget(nextDate: string, nextCardId: string | undefined) {
    setBillMonth(null);
    const card = nextCardId ? cards.find((item) => item.id === nextCardId) : undefined;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) return;
    setInstallment((current) => ({
      ...current,
      firstDebitDate: card ? nextChargeDate(card, nextDate) : nextDate,
    }));
  }
  // Splitting is offered on a new card purchase only: an expense that already exists is one
  // line of a month, and turning it into a series would rewrite months it never touched.
  const canSplit = Boolean(onSaveInstallment) && onCard && (allowSplit ?? (!initial && !draft));
  const split = canSplit && splitting;
  const typedAmount = parseAmountInput(amount);
  const parsedAmount = split
    ? purchaseTotal(typedAmount, Number.parseInt(installment.count, 10), perCharge)
    : typedAmount;
  // A date of an earlier month may send the expense there: asked as soon as the date says so.
  const earlierDate =
    Boolean(lateDestinationOf) && /^\d{4}-\d{2}-\d{2}$/.test(date) && date.slice(0, 7) < month;
  useEffect(() => {
    if (!earlierDate || !lateDestinationOf) return;
    let current = true;
    lateDestinationOf(date)
      .then((destination) => {
        if (current) setLate({ date, destination });
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [earlierDate, lateDestinationOf, date]);
  const destination = earlierDate && late?.date === date ? late.destination : null;
  const categoryLabel =
    categoryKind === 'topic'
      ? (activeTopics.find((t) => t.id === topicId)?.name ?? 'a categoria')
      : specialCategoryLabel(categoryKind, labels);
  // Investimentos is money set aside to invest, not money gone: the form says so while it is chosen.
  const investing =
    categoryKind === 'topic' && topicId !== undefined && topicId === investmentTopicId(activeTopics);
  // Fixed and unforeseen costs are paid by every category: shown with the amount being typed.
  const shared = categoryKind === 'fixedCost' || categoryKind === 'unforeseen';

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setClosed(null);
    void save();
  }

  /** Saves what is typed, opening `reopen` just for it and closing them again. */
  async function save(reopen: Month[] = []) {
    if (tagsOnly) {
      if (!onSaveTags) return;
      setSaving(true);
      try {
        await onSaveTags(tagIds);
        onClose();
      } catch (err) {
        setErrors([err instanceof Error ? err.message : 'Não foi possível salvar. Tente novamente.']);
      } finally {
        setSaving(false);
      }
      return;
    }
    const result = validateExpense({ categoryKind, topicId, amount: parsedAmount, date });
    if (!result.valid) {
      setErrors(result.errors);
      return;
    }

    const count = Number.parseInt(installment.count, 10);
    // "1 vez" is not a plan: it is an ordinary purchase on the card.
    const asPlan = canSplit && splitting && count >= 2;
    if (canSplit && splitting && !(count >= 2 && count <= MAX_INSTALLMENTS)) {
      setErrors([`O número de parcelas vai de 2 a ${MAX_INSTALLMENTS}. Uma vez só: À vista.`]);
      return;
    }

    // Without a description the entry keeps the bank's name, or takes its category's: never blank.
    const name = description.trim() || bankDescription || categoryLabel;
    const plan: InstallmentPlan | null = asPlan
      ? {
          id: createId(),
          name,
          ...(bankDescription ? { bankDescription } : {}),
          categoryKind,
          ...(needsTopic && topicId ? { topicId } : {}),
          firstDebitDate: installment.firstDebitDate,
          purchaseDate: date,
          count,
          totalAmount: parsedAmount,
          accounting: installment.accounting,
          ...(cardId ? { cardId } : {}),
          // Launched from a bill of "Contas do mês": that bill counts as launched this month.
          ...(prefill?.recurringId ? { recurringId: prefill.recurringId } : {}),
          tagIds,
        }
      : null;

    if (plan) {
      const blocked = monthsTouchedBy(plan).filter((m) => closedMonths.includes(m) && !reopen.includes(m));
      if (blocked.length > 0) {
        setErrors([]);
        setClosed(joinMonths(reopen, blocked));
        return;
      }
    }

    setSaving(true);
    try {
      await reopenMonths(reopen, async () => {
        if (plan && onSaveInstallment) return onSaveInstallment(plan);
        await onSave({
          id: initial?.id ?? createId(),
          categoryKind,
          topicId: needsTopic ? topicId : undefined,
          description: name,
          ...(bankDescription ? { bankDescription } : {}),
          amount: parsedAmount,
          date,
          // With the card module off, an expense keeps whatever it already had.
          singleInstallmentCard: cardEnabled
            ? singleInstallmentCard
            : (prefill?.singleInstallmentCard ?? false),
          ...(cardId ? { cardId } : {}),
          // Moved to another bill by hand: kept only while it is not the one the day gives.
          ...(onCard && autoBill && billMonth && billMonth !== autoBill && !initial?.installmentId
            ? { billMonth }
            : {}),
          source,
          // An instalment being edited on its own keeps its link to the plan.
          ...(initial?.installmentId ? { installmentId: initial.installmentId } : {}),
          ...(initial?.installmentNumber !== undefined
            ? { installmentNumber: initial.installmentNumber }
            : {}),
          // The bill of "Contas do mês" it came from, kept through any edit.
          ...(prefill?.recurringId ? { recurringId: prefill.recurringId } : {}),
          tagIds,
        });
      });
      onClose();
    } catch (err) {
      const blocked = closedMonthsOf(err);
      setErrors([]);
      setClosed(blocked && joinMonths(reopen, blocked));
      if (!blocked) setErrors([err instanceof Error ? err.message : 'Não foi possível salvar. Tente novamente.']);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!initial || !onDelete) return;
    const confirmed = await confirm({
      title: `Excluir ${initial.description || categoryLabel}?`,
      message: `${formatBRL(initial.amount)} sai de ${formatMonthName(month).toLowerCase()}.`,
      confirmLabel: 'Excluir',
      cancelLabel: 'Manter',
      destructive: true,
    });
    if (!confirmed) return;
    setSaving(true);
    try {
      await onDelete(initial.id);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <BottomSheet
      open
      onClose={onClose}
      title={
        title ??
        (initial
          ? 'Editar gasto'
          : draft
            ? 'Conferir gasto'
            : investing
              ? 'Registrar investimento'
              : 'Lançar gasto')
      }
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        {note && <div className="bg-background text-muted rounded-xl px-3 py-2 text-xs">{note}</div>}
        {tagsOnly && (
          <div className="bg-background text-muted rounded-xl px-3 py-2 text-xs">
            Mês fechado: só as tags podem mudar.
          </div>
        )}

        {/* In a closed month every field but the tags is locked. */}
        <fieldset disabled={tagsOnly} className="m-0 flex min-w-0 flex-col gap-5 border-0 p-0">
          <AmountInput
            value={amount}
            onChange={setAmount}
            autoFocus={autoFocusAmount && !prefill}
            trailing={
              cardEnabled ? (
                // "A compra foi no cartão?" as a small card that lights up green, right by the amount.
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={singleInstallmentCard}
                  aria-label="A compra foi no cartão?"
                  title={singleInstallmentCard ? 'Foi no cartão' : 'Foi no cartão? Toque para marcar'}
                  onClick={() => setSingleInstallmentCard((current) => !current)}
                  data-tour="cartao-pergunta"
                  className={`flex shrink-0 flex-col items-center gap-0.5 rounded-xl border px-2 py-1 transition-colors ${
                    singleInstallmentCard
                      ? 'border-success bg-success-bg text-success'
                      : 'border-border text-foreground hover:border-primary/50'
                  }`}
                >
                  <CreditCard aria-hidden className="h-6 w-6" />
                  <span className="text-[10px] leading-none font-semibold">Cartão</span>
                </button>
              ) : undefined
            }
          />

          {!hideCategory && (
            <CategoryPicker
              topics={topics}
              specialCategories={labels}
              value={{ categoryKind, topicId }}
              onChange={(next) => {
                setCategoryKind(next.categoryKind);
                setTopicId(next.topicId);
              }}
              showReimbursable={showReimbursable}
              quick={quick}
              onQuickChange={
                settingsContext && currentSettings
                  ? (next) => settingsContext.saveSettings({ ...currentSettings, quickCategories: next })
                  : undefined
              }
            />
          )}

          {investing && !tagsOnly && (
            <p className="bg-background text-muted -mt-2 rounded-lg px-3 py-2 text-xs">
              É o dinheiro que você separou para investir, não um gasto perdido.
            </p>
          )}
          {shared && !tagsOnly && (
            <p className="bg-background text-muted -mt-2 rounded-lg px-3 py-2 text-xs">
              {parsedAmount > 0
                ? `Cada categoria paga a sua parte: ${describeSplit(parsedAmount, activeTopics)}.`
                : 'Cada categoria paga a sua parte, pela % dela.'}
            </p>
          )}

          <div className="flex flex-col gap-2">
          <label className="text-muted flex flex-col gap-1.5 text-sm font-medium">
            Descrição
            {bankDescription && (
              <span className="text-xs font-normal break-words">No banco: {bankDescription}</span>
            )}
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={
                investing
                  ? 'Ex.: Tesouro, CDB, ações...'
                  : shared
                    ? 'Ex.: Aluguel, luz, consulta...'
                    : 'Ex.: Almoço, gasolina...'
              }
              className="border-border bg-background text-foreground focus:ring-primary min-h-[44px] rounded-lg border px-3 py-2 text-base outline-none focus:ring-2"
            />
          </label>
          {!description.trim() && <UsedNameChip name={usedName} onUse={setDescription} />}
          </div>

          <label className="text-muted flex flex-col gap-1.5 text-sm font-medium">
            Data
            <input
              type="date"
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setClosed(null);
                retarget(e.target.value, cardId);
              }}
              className="border-border bg-background text-foreground focus:ring-primary min-h-[44px] rounded-lg border px-3 py-2 text-base outline-none focus:ring-2"
            />
            {/* Split "em parcelas", each one counts in the month it falls: the options below say it. */}
            {validDate && !hideCategory && !date.startsWith(month) && !(split && installment.accounting === 'installment') && (
              <span className="text-warning text-xs">
                {destination && !split
                  ? lateExpenseNotice(destination, month)
                  : otherMonthNotice(month, date, split)}
              </span>
            )}
          </label>

          {onCard && (
            <CardPicker
              cards={cards}
              value={cardId}
              onChange={(id) => {
                setCardId(id);
                retarget(date, id);
              }}
              tourAnchor="cartao-qual"
            />
          )}

          {/* Which bill a purchase in 1× goes to, said before saving, and changed with ‹ › when the
              bank put it on another one. A purchase in instalments shows its bills in the strip. */}
          {onCard && chosenCard && autoBill && !(canSplit && splitting) && !initial?.installmentId && (
            <BillChooser
              due={billDueDate(chosenCard, billMonth ?? autoBill)}
              moved={billMonth !== null && billMonth !== autoBill}
              onShift={(step) => {
                const next = shiftMonth(billMonth ?? autoBill, step);
                setBillMonth(next === autoBill ? null : next);
              }}
              canShift={(step) => Math.abs(monthsApart(shiftMonth(billMonth ?? autoBill, step), autoBill)) <= 2}
              onReset={() => setBillMonth(null)}
            />
          )}

          {canSplit && (
            <div data-tour="cartao-parcelar">
              <p className="text-muted mb-2 text-sm font-medium">Como você pagou?</p>
              <div className="flex flex-wrap gap-2">
                <Chip label="À vista" selected={!splitting} onClick={() => setSplitting(false)} />
                <Chip label="Parcelado" selected={splitting} onClick={() => setSplitting(true)} />
              </div>
            </div>
          )}

          {canSplit && splitting && (
            <InstallmentOptions
              value={installment}
              onChange={setInstallment}
              totalAmount={parsedAmount}
              perCharge={perCharge}
              onPerCharge={setPerCharge}
              categoryLabel={categoryLabel}
              purchaseMonth={date.slice(0, 7)}
            />
          )}
        </fieldset>

        <TagPicker kind="expense" value={tagIds} onChange={setTagIds} />

        {closed && <ClosedMonthsNotice months={closed} busy={saving} onReopen={() => void save(closed)} />}

        {errors.length > 0 && (
          <ul className="bg-danger-bg text-danger rounded-lg px-3 py-2 text-sm">
            {errors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        )}

        <div className="flex gap-3 pt-1">
          {initial && onDelete && !tagsOnly && (
            <button
              type="button"
              onClick={handleDelete}
              disabled={saving}
              className="border-danger text-danger min-h-[44px] rounded-lg border px-4 py-2 font-medium disabled:opacity-50"
            >
              Excluir
            </button>
          )}
          <button
            type="submit"
            disabled={saving}
            className="bg-primary text-primary-foreground min-h-[44px] flex-1 rounded-lg px-4 py-2 font-semibold disabled:opacity-50"
          >
            {saving ? 'Salvando…' : 'Salvar'}
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}

/** "Conta em dezembro, mesmo com data de novembro." (with the years, when they are not the same) */
function otherMonthNotice(month: Month, date: string, upfrontPlan: boolean): string {
  const there = date.slice(0, 7);
  const name = (one: Month) =>
    formatMonthName(one).toLowerCase() + (month.slice(0, 4) === there.slice(0, 4) ? '' : ` de ${one.slice(0, 4)}`);
  // The whole of a purchase counted "no mês da compra" lands in the month of its date.
  if (upfrontPlan) return `A compra inteira conta em ${name(there)}, o mês da data.`;
  return `Conta em ${name(month)}, mesmo com data de ${name(there)}.`;
}

function monthsApart(a: Month, b: Month): number {
  const index = (month: Month) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7));
  return index(a) - index(b);
}

/** "Vai para a fatura que vence em seg, 30/11" with ‹ › to put the purchase on another bill. */
function BillChooser({
  due,
  moved,
  onShift,
  canShift,
  onReset,
}: {
  due: string;
  moved: boolean;
  onShift: (step: number) => void;
  canShift: (step: number) => boolean;
  onReset: () => void;
}) {
  return (
    <div className="bg-background flex flex-col gap-1 rounded-xl px-3 py-2" data-tour="cartao-qual-fatura">
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onShift(-1)}
          disabled={!canShift(-1)}
          aria-label="Fatura anterior"
          className="text-foreground flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xl disabled:opacity-30"
        >
          ‹
        </button>
        <p className="text-foreground min-w-0 flex-1 text-center text-sm">
          Vai para a fatura que vence em <strong className="font-semibold">{formatWeekdayDayMonth(due)}</strong>
        </p>
        <button
          type="button"
          onClick={() => onShift(1)}
          disabled={!canShift(1)}
          aria-label="Próxima fatura"
          className="text-foreground flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xl disabled:opacity-30"
        >
          ›
        </button>
      </div>
      {moved && (
        <p className="text-muted text-center text-xs">
          Trocada à mão.{' '}
          <button type="button" onClick={onReset} className="text-primary font-semibold">
            Voltar para a da data
          </button>
        </p>
      )}
    </div>
  );
}
