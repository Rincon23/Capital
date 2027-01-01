'use client';

import { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import {
  RESERVE_CONTRIBUTION_NOTE,
  RESERVE_PLAN_EXPLANATION,
  amountToInputValue,
  currentMonthKey,
  formatBRL,
  formatMonthLabel,
  formatMonthShort,
  openBills,
  parseAmountInput,
  reservePlanProblem,
  resolveSpecialCategoryLabels,
  todayISO,
  type CashSettings,
  type ReservePlan,
  type ReservePlanSummary,
} from '@/lib/budget';
import { isModuleOn } from '@/lib/modules';
import { walletRepository } from '@/lib/storage';
import { useSettings } from '@/components/providers/SettingsProvider';
import { PageHeader } from '@/components/layout/PageHeader';
import { AmountField, AmountInput, selectOnFocus } from '@/components/ui/AmountInput';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { CategoryPicker, type CategoryValue } from '@/components/ui/CategoryPicker';
import { InfoTip } from '@/components/ui/InfoTip';
import { useConfirm } from '@/components/ui/ConfirmSheet';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { useToast } from '@/components/ui/Toast';
import { ModuleGate } from '@/components/modules/ModuleGate';
import { ModuleHelpButton, ModuleSettingsButton } from '@/components/modules/ModuleHelpButton';
import { ModuleSettingsSheet } from '@/components/modules/ModuleSettingsSheet';
import { useHomeHref } from '@/components/modules/useHomeHref';
import { useModuleIntro } from '@/components/modules/useModuleIntro';
import { InvestedReserve } from '@/components/wallet/InvestedReserve';
import { ReservePlaces } from '@/components/wallet/ReservePlaces';
import { useWallet } from '@/components/wallet/WalletProvider';

/** The two halves of the Reserva: the emergency reserve and the reserve in quotas. */
export type ReserveTab = 'emergencia' | 'investida';

const TABS: { key: ReserveTab; label: string }[] = [
  { key: 'emergencia', label: 'Emergência' },
  { key: 'investida', label: 'Investida' },
];

export function CaixaScreen({ initialTab }: { initialTab?: ReserveTab }) {
  return (
    <ModuleGate module="cash">
      <Caixa initialTab={initialTab} />
    </ModuleGate>
  );
}

/**
 * The number the screen is for: what the reserve has, debts already taken out, against its target,
 * with a bar and what is still missing (or "Reserva completa ✓"). With no monthly cost yet there is
 * no target: it asks for the numbers instead of calling an empty reserve complete.
 */
function ReserveHero({
  available,
  target,
  gap,
  noTarget,
  onFill,
}: {
  available: number;
  target: number;
  gap: number;
  noTarget: boolean;
  onFill: () => void;
}) {
  if (noTarget) {
    return (
      <div data-tour="caixa-gap" className="flex flex-col gap-3">
        <div>
          <p className="text-muted text-sm">Sua reserva, já sem as dívidas</p>
          <p className="text-foreground text-2xl font-bold tabular-nums">{formatBRL(available)}</p>
        </div>
        <p className="text-foreground text-sm">
          Diga quanto custa o seu mês sem renda. Aí o app mostra a sua meta.
        </p>
        <button
          type="button"
          onClick={onFill}
          className="bg-primary text-primary-foreground min-h-[44px] rounded-lg px-4 text-sm font-semibold"
        >
          Preencher agora
        </button>
      </div>
    );
  }
  // Without a target yet, the bar only fills when there is something and nothing is missing.
  const covered =
    target > 0 ? Math.min(Math.max(available / target, 0), 1) : gap >= 0 && available > 0 ? 1 : 0;
  return (
    <div data-tour="caixa-gap" className="flex flex-col gap-2">
      <p className="text-muted text-sm">Sua reserva, já sem as dívidas</p>
      <p className="text-foreground text-2xl font-bold tabular-nums">
        {formatBRL(available)}{' '}
        {target > 0 && <span className="text-muted text-base font-medium">de {formatBRL(target)}</span>}
      </p>
      <div className="bg-border h-2.5 overflow-hidden rounded-full" aria-hidden>
        <div
          className={`h-full rounded-full ${covered >= 1 ? 'bg-success-fill' : 'bg-primary'}`}
          style={{ width: `${covered * 100}%` }}
        />
      </div>
      <p className={`text-sm font-semibold ${gap >= 0 ? 'text-success' : 'text-danger'}`}>
        {gap >= 0 ? 'Reserva completa ✓' : `Faltam ${formatBRL(-gap)}`}
      </p>
    </div>
  );
}

function Row({
  label,
  value,
  hint,
  strong,
  tone,
}: {
  label: string;
  value: number;
  hint?: string;
  strong?: boolean;
  tone?: 'danger' | 'success';
}) {
  return (
    <div className="flex items-start justify-between gap-2 text-sm">
      <span className="text-muted min-w-0">
        {label}
        {hint && <span className="text-muted block text-xs">{hint}</span>}
      </span>
      <span
        className={`shrink-0 ${strong ? 'text-base font-semibold' : 'font-medium'} ${
          tone === 'danger' ? 'text-danger' : tone === 'success' ? 'text-success' : 'text-foreground'
        }`}
      >
        {formatBRL(value)}
      </span>
    </div>
  );
}

/**
 * The Reserva, one module for what used to be two ("Reserva de emergência" and "Reserva
 * investida"): the emergency reserve against its target, and the quotas it keeps invested.
 */
function Caixa({ initialTab }: { initialTab?: ReserveTab }) {
  const backHref = useHomeHref();
  const { snapshot, loading, error } = useWallet();
  const { settings } = useSettings();
  const [tab, setTab] = useState<ReserveTab>(initialTab ?? 'emergencia');
  const [configuring, setConfiguring] = useState(false);
  /** The total, the debts and the target: behind "Ver detalhes". */
  const [details, setDetails] = useState(false);
  /** O formulário do plano, criando ou ajustando. */
  const [planning, setPlanning] = useState(false);
  /** O lançamento de uma parcela do plano. */
  const [contributing, setContributing] = useState(false);
  /** The "new investment" sheet, opened from either tab. */
  const [creatingAsset, setCreatingAsset] = useState(false);
  useModuleIntro('cash', { ready: !!snapshot });

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (initialTab) setTab(initialTab);
  }, [initialTab]);

  if ((loading && !snapshot) || !snapshot) {
    return <div className="text-muted flex flex-1 items-center justify-center px-4 py-16">Carregando…</div>;
  }

  const { report } = snapshot.cash;
  // No monthly cost yet: 6 × nothing is no target, and an empty reserve is not "complete".
  const noTarget = report.monthlyCost <= 0;
  // The debt is every bill still waiting for "Fatura paga" — which can be more than one
  // competence, and includes the "Não informado" one, since no bill leaves on its own.
  const open = isModuleOn(settings, 'card') ? openBills(snapshot.bills) : null;
  // A card tied to a bank owes what the bank says, not the sum of its bills here.
  const byBank = snapshot.cards.filter((card) => snapshot.bankCards.some((item) => item.cardId === card.id));
  const openHere = open?.filter((bill) => !byBank.some((card) => card.id === bill.cardId)) ?? [];
  const cardDebtHint = open
    ? [
        byBank.length > 0 && 'O que o banco diz, já com as parcelas a vencer',
        openHere.length > 0 &&
          `Faturas em aberto: ${openHere.map((bill) => `${bill.cardName} (${formatMonthShort(bill.month)})`).join(', ')}`,
      ]
        .filter(Boolean)
        .join('. ') || 'Todas as faturas pagas'
    : `Fatura de ${formatMonthLabel(report.cardMonth)}`;

  return (
    <div className="flex flex-1 flex-col gap-4 pb-10">
      <PageHeader
        title="Reserva"
        backHref={backHref}
        action={
          <>
            <ModuleHelpButton module="cash" />
            <ModuleSettingsButton
              module="cash"
              tourAnchor="caixa-config"
              onClick={() => setConfiguring(true)}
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
            data-tour={`reserva-aba-${item.key}`}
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

      {tab === 'investida' && (
        <InvestedReserve creatingAsset={creatingAsset} onCreatingAssetChange={setCreatingAsset} />
      )}

      {tab === 'emergencia' && (
        <>
          <section className="border-border bg-card mx-4 flex flex-col gap-3 rounded-xl border p-4 shadow-sm">
            <ReserveHero
              available={report.totalReserve + report.totalDebt}
              target={report.expectedReserve}
              gap={report.gap}
              noTarget={noTarget}
              onFill={() => setConfiguring(true)}
            />
            <button
              type="button"
              onClick={() => setDetails((open) => !open)}
              aria-expanded={details}
              aria-controls="caixa-detalhes"
              data-tour="caixa-detalhes"
              className="text-primary flex min-h-[40px] items-center gap-1 self-start text-sm font-semibold"
            >
              {details ? 'Esconder detalhes' : 'Ver detalhes'}
              <ChevronDown
                aria-hidden
                className={`h-4 w-4 transition-transform ${details ? 'rotate-180' : ''}`}
              />
            </button>
            <div id="caixa-detalhes" hidden={!details} className="flex flex-col gap-3">
              <Row
                label="Total guardado"
                value={report.totalReserve}
                hint="Tudo de “Onde está a sua reserva”"
                strong
              />

              <hr className="border-border" />

              <div data-tour="caixa-dividas" className="flex flex-col gap-3">
                <Row
                  label="Dívida do cartão"
                  value={report.cardDebt}
                  hint={cardDebtHint}
                  tone={report.cardDebt < 0 ? 'danger' : undefined}
                />
                {byBank.length > 0 && (
                  <ul className="border-border flex flex-col gap-1.5 border-l-2 pl-3 text-sm">
                    {byBank.map((card) => (
                      <li key={card.id} className="text-muted flex justify-between gap-2">
                        <span className="min-w-0 truncate">{card.name}</span>
                        <span className="shrink-0 tabular-nums">
                          {formatBRL(snapshot.bankCards.find((item) => item.cardId === card.id)?.debt ?? 0)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <Row
                  label="Dívida dos parcelados"
                  value={report.installmentDebt}
                  hint={
                    byBank.length > 0
                      ? 'Só dos cartões sem banco ligado'
                      : 'Parcelas que ainda vão ser cobradas'
                  }
                  tone={report.installmentDebt < 0 ? 'danger' : undefined}
                />
                <Row
                  label="Dívida total"
                  value={report.totalDebt}
                  strong
                  tone={report.totalDebt < 0 ? 'danger' : undefined}
                />
              </div>

              <hr className="border-border" />

              <div className="flex flex-col gap-3">
                <Row
                  label="Meta da reserva"
                  value={report.expectedReserve}
                  hint={`${report.multiplier}× o custo mensal de ${formatBRL(report.monthlyCost)}`}
                />
                {!noTarget && (
                  <Row
                    label={report.gap >= 0 ? 'Reserva completa ✓' : 'Falta para a reserva'}
                    value={report.gap}
                    hint={report.gap >= 0 ? 'Você já tem o que precisa' : 'Quanto falta juntar'}
                    strong
                    tone={report.gap >= 0 ? 'success' : 'danger'}
                  />
                )}
              </div>
            </div>
          </section>

          <ReservePlaces
            places={snapshot.cash.places}
            investedFree={snapshot.investments.freeValue}
            hasInvestments={snapshot.investments.assets.length > 0}
            total={report.totalReserve}
            onShowInvested={() => setTab('investida')}
            onAddInvestment={() => {
              setTab('investida');
              setCreatingAsset(true);
            }}
          />

          <ReservePlanSection
            noTarget={noTarget}
            plan={snapshot.cash.plan}
            gap={report.gap}
            onCreate={() => setPlanning(true)}
            onEdit={() => setPlanning(true)}
            onContribute={() => setContributing(true)}
          />
        </>
      )}

      {configuring && (
        <ModuleSettingsSheet module="cash" onClose={() => setConfiguring(false)}>
          <CashSettingsForm settings={snapshot.cash.settings} onSaved={() => setConfiguring(false)} />
        </ModuleSettingsSheet>
      )}

      {planning && (
        <ReservePlanSheet plan={snapshot.cash.plan} gap={report.gap} onClose={() => setPlanning(false)} />
      )}

      {contributing && snapshot.cash.plan && (
        <ReserveContributionSheet plan={snapshot.cash.plan} onClose={() => setContributing(false)} />
      )}
    </div>
  );
}

/**
 * O plano de recompor a reserva. Só aparece com voz de comando quando o gap está negativo — é aí
 * que ele serve para alguma coisa —, mas quem quiser montar a reserva do zero também acha o botão.
 */
function ReservePlanSection({
  noTarget,
  plan,
  gap,
  onCreate,
  onEdit,
  onContribute,
}: {
  /** No target yet: the hero already asks for the numbers, a plan has nothing to aim at. */
  noTarget: boolean;
  plan: ReservePlanSummary | null;
  gap: number;
  onCreate: () => void;
  onEdit: () => void;
  onContribute: () => void;
}) {
  if (!plan && noTarget) return null;
  if (!plan) {
    return (
      <section className="px-4">
        {gap < 0 ? (
          <div className="border-border bg-card flex flex-col gap-3 rounded-xl border p-4 shadow-sm">
            <div>
              <p className="text-foreground font-semibold">
                Faltam {formatBRL(Math.abs(gap))} para a sua reserva
              </p>
              <div className="mt-1">
                <InfoTip info={RESERVE_PLAN_EXPLANATION} label="Como funciona o plano?">
                  <span className="text-muted text-sm">
                    Um plano junta o que falta aos poucos, um pouco por mês.
                  </span>
                </InfoTip>
              </div>
            </div>
            <button
              type="button"
              onClick={onCreate}
              className="bg-primary text-primary-foreground min-h-[44px] rounded-lg px-4 text-sm font-semibold"
            >
              Montar um plano
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onCreate}
            className="text-muted hover:text-foreground min-h-[44px] w-full text-sm font-medium underline underline-offset-2"
          >
            Montar um plano para a reserva
          </button>
        )}
      </section>
    );
  }

  const missingThisMonth = Math.max(0, plan.monthly - plan.contributedThisMonth);

  return (
    <section className="border-border bg-card mx-4 flex flex-col gap-3 rounded-xl border p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-foreground font-semibold">Plano da reserva</p>
          {plan.plan.reason && <p className="text-muted truncate text-xs">{plan.plan.reason}</p>}
        </div>
        <button type="button" onClick={onEdit} className="text-primary shrink-0 text-sm font-medium">
          Editar
        </button>
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-baseline justify-between gap-2 text-sm">
          <span className="text-muted">
            {formatBRL(plan.contributed)} de {formatBRL(plan.plan.targetAmount)}
          </span>
          <span className="text-foreground font-semibold">{Math.round(plan.progress * 100)}%</span>
        </div>
        <ProgressBar usedPct={plan.progress} state={plan.done ? 'ok' : 'warning'} />
      </div>

      {plan.done ? (
        <p className="bg-success-bg text-success rounded-lg px-3 py-2 text-sm font-medium">
          Plano cumprido: a reserva recebeu tudo.
        </p>
      ) : (
        <>
          <p className="text-muted text-sm">
            {formatBRL(plan.monthly)} por mês · faltam {plan.monthsLeft}{' '}
            {plan.monthsLeft === 1 ? 'mês' : 'meses'} ({formatBRL(plan.remaining)})
          </p>
          <button
            type="button"
            onClick={onContribute}
            className="bg-primary text-primary-foreground min-h-[44px] rounded-lg px-4 text-sm font-semibold"
          >
            {plan.contributedThisMonth === 0
              ? 'Lançar a parcela deste mês'
              : missingThisMonth > 0
                ? `Lançar mais (faltam ${formatBRL(missingThisMonth)} neste mês)`
                : 'A parcela deste mês já foi — lançar mais'}
          </button>
        </>
      )}
    </section>
  );
}

/** Quanto falta juntar e em quantos meses. O resto do plano é calculado a partir do que for lançado. */
function ReservePlanSheet({
  plan,
  gap,
  onClose,
}: {
  plan: ReservePlanSummary | null;
  gap: number;
  onClose: () => void;
}) {
  const { run } = useWallet();
  const { showToast } = useToast();
  const confirm = useConfirm();
  // Sem plano, o buraco da reserva é o palpite óbvio: é exatamente o que falta. Com a reserva já
  // completa não há palpite nenhum, e o campo fica vazio em vez de sugerir zero.
  const [target, setTarget] = useState(() => {
    if (plan) return amountToInputValue(plan.plan.targetAmount);
    return gap < 0 ? amountToInputValue(-gap) : '';
  });
  const [months, setMonths] = useState(String(plan?.plan.months ?? 6));
  const [reason, setReason] = useState(plan?.plan.reason ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const parsedTarget = parseAmountInput(target);
  const parsedMonths = Number.parseInt(months, 10);
  const draft: ReservePlan = {
    targetAmount: parsedTarget,
    months: parsedMonths,
    startMonth: plan?.plan.startMonth ?? currentMonthKey(),
    ...(reason.trim() ? { reason: reason.trim() } : {}),
  };
  const problem = reservePlanProblem(draft);
  const monthly = problem ? 0 : parsedTarget / parsedMonths;

  async function handleDelete() {
    const confirmed = await confirm({
      title: 'Desistir do plano',
      message: 'O plano sai; as parcelas lançadas continuam.',
      confirmLabel: 'Desistir',
      cancelLabel: 'Manter',
      destructive: true,
    });
    if (!confirmed) return;
    setSaving(true);
    try {
      await run(() => walletRepository.deleteReservePlan());
      showToast('Plano encerrado.');
      onClose();
    } catch {
      setError('Não foi possível encerrar o plano. Tente de novo.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <BottomSheet open title={plan ? 'Editar o plano' : 'Montar um plano'} onClose={onClose}>
      <form
        className="flex flex-col gap-5"
        onSubmit={async (event) => {
          event.preventDefault();
          if (problem) {
            setError(problem);
            return;
          }
          setError(null);
          setSaving(true);
          try {
            await run(() => walletRepository.saveReservePlan(draft));
            showToast(plan ? 'Plano atualizado.' : 'Plano criado.');
            onClose();
          } catch {
            setError('Não foi possível salvar. Tente de novo.');
          } finally {
            setSaving(false);
          }
        }}
      >
        {!plan && (
          <p className="text-muted text-sm">Junte o que falta na reserva aos poucos, um pouco por mês.</p>
        )}

        <AmountInput value={target} onChange={setTarget} label="Quanto falta juntar" autoFocus={!plan} />

        <label className="text-muted flex flex-col gap-1.5 text-sm font-medium">
          Em quantos meses
          <input
            type="number"
            onFocus={selectOnFocus}
            inputMode="numeric"
            min={1}
            max={120}
            value={months}
            onChange={(event) => setMonths(event.target.value)}
            className="border-border bg-background text-foreground focus:ring-primary min-h-[44px] w-28 rounded-lg border px-3 py-2 text-base outline-none focus:ring-2"
          />
        </label>

        <label className="text-muted flex flex-col gap-1.5 text-sm font-medium">
          Por que a reserva baixou (opcional)
          <input
            type="text"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Ex.: Cirurgia, conserto do carro..."
            maxLength={200}
            className="border-border bg-background text-foreground focus:ring-primary min-h-[44px] rounded-lg border px-3 py-2 text-base outline-none focus:ring-2"
          />
        </label>

        {!problem && (
          <p className="bg-background text-foreground rounded-lg px-3 py-2 text-sm">
            {formatBRL(parsedTarget)} em {parsedMonths} {parsedMonths === 1 ? 'mês' : 'meses'} ={' '}
            <strong>{formatBRL(monthly)} por mês</strong>.
          </p>
        )}

        {error && <p className="bg-danger-bg text-danger rounded-lg px-3 py-2 text-sm">{error}</p>}

        <div className="flex gap-3 pt-1">
          {plan && (
            <button
              type="button"
              onClick={() => void handleDelete()}
              disabled={saving}
              className="border-danger text-danger min-h-[44px] rounded-lg border px-4 py-2 font-semibold disabled:opacity-50"
            >
              Desistir
            </button>
          )}
          <button
            type="submit"
            disabled={saving || !!problem}
            className="bg-primary text-primary-foreground min-h-[44px] flex-1 rounded-lg px-4 py-2 font-semibold disabled:opacity-50"
          >
            {saving ? 'Salvando…' : 'Salvar'}
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}

/**
 * Uma parcela do plano: o gasto do mês, que é o que o plano acompanha. Não pergunta onde o
 * dinheiro vai ficar — na conta ou em cotas — porque isso não muda nada aqui e continua sendo a
 * pessoa quem diz, na reserva em conta e nas cotas.
 */
function ReserveContributionSheet({ plan, onClose }: { plan: ReservePlanSummary; onClose: () => void }) {
  const { run, month } = useWallet();
  const { settings } = useSettings();
  const { showToast } = useToast();
  const suggested = Math.max(0, Math.min(plan.monthly - plan.contributedThisMonth, plan.remaining));
  const [amount, setAmount] = useState(amountToInputValue(suggested || plan.remaining));
  const [category, setCategory] = useState<CategoryValue>({ categoryKind: 'unforeseen' });
  const [date, setDate] = useState(todayISO());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const labels = resolveSpecialCategoryLabels(settings?.specialCategories);
  const parsed = parseAmountInput(amount);

  return (
    <BottomSheet open title="Lançar no plano" onClose={onClose}>
      <form
        className="flex flex-col gap-5"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!(parsed > 0)) return;
          setError(null);
          setSaving(true);
          try {
            await run(() =>
              walletRepository.contributeToReserve({
                amount: parsed,
                month,
                date,
                categoryKind: category.categoryKind,
                ...(category.categoryKind === 'topic' && category.topicId
                  ? { topicId: category.topicId }
                  : {}),
              }),
            );
            showToast('Parcela lançada.');
            onClose();
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Não foi possível lançar. Tente novamente.');
          } finally {
            setSaving(false);
          }
        }}
      >
        <AmountInput value={amount} onChange={setAmount} autoFocus />

        <CategoryPicker
          topics={settings?.topics ?? []}
          specialCategories={labels}
          value={category}
          onChange={setCategory}
          showUncounted={false}
          recommended="unforeseen"
        />
        <p className="text-muted -mt-3 text-xs">
          Vai em Imprevistos: é a reserva voltando ao normal, não um investimento.
        </p>

        <label className="text-muted flex flex-col gap-1.5 text-sm font-medium">
          Data
          <input
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            className="border-border bg-background text-foreground focus:ring-primary min-h-[44px] rounded-lg border px-3 py-2 text-base outline-none focus:ring-2"
          />
        </label>

        <p className="text-muted text-sm">
          Entra como &ldquo;Recompor a reserva&rdquo; no mês de {formatMonthLabel(month)}. Depois desta
          parcela, faltam {formatBRL(Math.max(0, plan.remaining - parsed))} do plano.{' '}
          {RESERVE_CONTRIBUTION_NOTE}
        </p>

        {error && <p className="bg-danger-bg text-danger rounded-lg px-3 py-2 text-sm">{error}</p>}

        <button
          type="submit"
          disabled={saving || !(parsed > 0)}
          className="bg-primary text-primary-foreground min-h-[44px] rounded-lg px-4 py-2 font-semibold disabled:opacity-50"
        >
          {saving ? 'Salvando…' : 'Confirmar'}
        </button>
      </form>
    </BottomSheet>
  );
}

/** A cost line while it is being edited: the amount stays as typed until it is saved. */
interface CostDraft {
  label: string;
  amount: string;
}

/**
 * The target: the "no income" monthly costs and how many months to cover. Where the reserve is
 * kept is not here any more: it is the list "Onde está a sua reserva", on the Emergência tab.
 */
function CashSettingsForm({ settings, onSaved }: { settings: CashSettings; onSaved: () => void }) {
  const { run } = useWallet();
  const { showToast } = useToast();
  const [costs, setCosts] = useState<CostDraft[]>(() =>
    settings.emergencyCosts.map((cost) => ({
      label: cost.label,
      amount: amountToInputValue(cost.amount),
    })),
  );
  const [multiplier, setMultiplier] = useState(String(settings.reserveMultiplier));
  const [busy, setBusy] = useState(false);

  function updateCost(index: number, patch: Partial<CostDraft>) {
    setCosts((prev) => prev.map((cost, i) => (i === index ? { ...cost, ...patch } : cost)));
  }

  async function handleSave() {
    setBusy(true);
    try {
      await run(() =>
        walletRepository.saveCashSettings({
          emergencyCosts: costs
            .map((cost) => ({ label: cost.label.trim(), amount: parseAmountInput(cost.amount) }))
            .filter((cost) => cost.label || cost.amount > 0),
          reserveMultiplier: Math.max(1, Number.parseInt(multiplier, 10) || 6),
        }),
      );
      onSaved();
      showToast('Configurações salvas.');
    } catch {
      showToast('Não foi possível salvar. Tente de novo.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-2 px-4">
      <h2 className="text-muted text-sm font-semibold">Meta da reserva</h2>
      <div className="border-border bg-card flex flex-col gap-4 rounded-xl border p-4 shadow-sm">
        <div className="flex flex-col gap-2">
          <p className="text-muted text-sm font-medium">Custo mensal se eu ficar sem renda</p>
          {costs.map((cost, index) => (
            <div key={index} className="flex items-center gap-2">
              <input
                type="text"
                value={cost.label}
                onChange={(e) => updateCost(index, { label: e.target.value })}
                placeholder="Ex.: Contas"
                aria-label={`Descrição do custo ${index + 1}`}
                className="border-border bg-background text-foreground focus:ring-primary min-h-[44px] w-0 min-w-0 flex-1 rounded-md border px-3 outline-none focus:ring-2"
              />
              <AmountField
                value={cost.amount}
                onChange={(amount) => updateCost(index, { amount })}
                ariaLabel={`Valor do custo ${index + 1}`}
                className="border-border bg-background text-foreground focus:ring-primary min-h-[44px] w-24 shrink-0 rounded-md border px-3 text-right outline-none focus:ring-2"
              />
              <button
                type="button"
                onClick={() => setCosts((prev) => prev.filter((_, i) => i !== index))}
                aria-label={`Remover custo ${index + 1}`}
                className="border-danger text-danger min-h-[44px] w-11 shrink-0 rounded-md border"
              >
                ×
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() => setCosts((prev) => [...prev, { label: '', amount: '' }])}
            className="border-border text-muted hover:text-foreground min-h-[44px] rounded-lg border border-dashed text-sm font-medium"
          >
            + Adicionar custo
          </button>
        </div>

        <label className="text-muted flex flex-col gap-1.5 text-sm font-medium">
          Meses de reserva
          <input
            type="number"
            onFocus={selectOnFocus}
            inputMode="numeric"
            min={1}
            max={60}
            value={multiplier}
            onChange={(e) => setMultiplier(e.target.value)}
            className="border-border bg-background text-foreground focus:ring-primary min-h-[44px] rounded-lg border px-3 py-2 text-base outline-none focus:ring-2"
          />
        </label>

        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={busy}
          className="bg-primary text-primary-foreground min-h-[44px] rounded-lg px-4 py-2 font-semibold disabled:opacity-50"
        >
          {busy ? 'Salvando…' : 'Salvar configuração'}
        </button>
      </div>
    </section>
  );
}
