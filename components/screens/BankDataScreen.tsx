'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { ChevronRight, CreditCard, Landmark, LoaderCircle, TrendingUp } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { MonthSwipe } from '@/components/month/MonthSwipe';
import { MonthSwitcher } from '@/components/month/MonthSwitcher';
import { ModuleGate } from '@/components/modules/ModuleGate';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Chip } from '@/components/ui/Chip';
import { IconTile } from '@/components/ui/IconTile';
import { InfoTip } from '@/components/ui/InfoTip';
import {
  billPaymentLabel,
  cardNumberLabel,
  connectionHealth,
  consentDaysLeft,
  formatAgo,
  investmentLabel,
  operationLabel,
  paymentMethodLabel,
  rateLabel,
  tidyName,
  transactionStatusLabel,
  type BankData,
  type BankDataAccount,
  type BankDataBill,
  type BankDataCard,
  type BankDataInvestment,
  type BankDataTransaction,
  type BankDataTransactions,
} from '@/lib/banks';
import { formatBRL, formatMonthName, type Month } from '@/lib/budget';
import { zonedToday } from '@/lib/reminders/time';
import { banksRepository } from '@/lib/storage';
import { toStorageErrorMessage } from '@/lib/storage/errors';

/**
 * "Ver tudo do banco" (`/bancos/dados?banco=<item>`): everything one bank sent through Pluggy, in
 * tabs — Contas, Cartões, Investimentos and Transações (`?aba=`, `?mes=`). Apart from the month's
 * check on purpose: only here do the bank's balances, limits and bills show up, and nothing here
 * becomes an entry. A CPF/CNPJ never comes from the server.
 */
export function BankDataScreen() {
  return (
    <ModuleGate module="banks">
      <Data />
    </ModuleGate>
  );
}

type Tab = 'contas' | 'cartoes' | 'investimentos' | 'transacoes';
const TAB_LABELS: Record<Tab, string> = {
  contas: 'Contas',
  cartoes: 'Cartões',
  investimentos: 'Invest.',
  transacoes: 'Transações',
};

const KIND_LABELS: Record<BankDataAccount['kind'], string> = {
  checking: 'Conta corrente',
  savings: 'Poupança',
  card: 'Cartão',
  other: 'Conta',
};

/** "2026-11-09" → "09/11/2026". */
function fullDate(date: string): string {
  const [year, month, day] = date.split('-');
  return `${day}/${month}/${year}`;
}

/** A value in reais, or "—" when the bank didn't say. */
function money(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : formatBRL(value);
}

/** A quota's price with every decimal the bank sent ("R$ 1,876543"): rounding it loses the point. */
function quotaValue(value: number): string {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 8 });
}

function quantity(value: number): string {
  return value.toLocaleString('pt-BR', { maximumFractionDigits: 8 });
}

function Card({ children }: { children: ReactNode }) {
  return <section className="border-border bg-card mx-4 flex flex-col gap-3 rounded-2xl border p-4 shadow-sm">{children}</section>;
}

/** Label and value, side by side. */
function Row({ label, value, strong = false }: { label: string; value: ReactNode; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <dt className="text-muted shrink-0">{label}</dt>
      <dd className={`min-w-0 text-right tabular-nums ${strong ? 'text-foreground font-semibold' : 'text-foreground'}`}>{value}</dd>
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-muted mx-4 py-10 text-center text-sm">{children}</p>;
}

function Data() {
  const params = useSearchParams();
  const itemId = params.get('banco') ?? '';
  const [data, setData] = useState<BankData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!itemId) return;
    let active = true;
    banksRepository
      .getBankData(itemId)
      .then((next) => {
        if (!active) return;
        setData(next);
        setError(null);
        setNow(Date.now());
      })
      .catch((err) => {
        if (active) setError(toStorageErrorMessage(err, 'Não foi possível abrir este banco.'));
      });
    return () => {
      active = false;
    };
  }, [itemId]);

  const tabs = data
    ? ([
        data.accounts.length > 0 && 'contas',
        data.cards.length > 0 && 'cartoes',
        data.investments.length > 0 && 'investimentos',
        'transacoes',
      ].filter(Boolean) as Tab[])
    : [];
  const asked = params.get('aba') as Tab | null;
  const tab: Tab = asked && tabs.includes(asked) ? asked : (tabs[0] ?? 'transacoes');

  /** The tab lives in the address, replaced (the phone's back goes to the banks). */
  const go = (next: Tab) => {
    window.history.replaceState(null, '', `?banco=${encodeURIComponent(itemId)}&aba=${next}`);
  };

  const header = (
    <PageHeader title={data?.connection.name ?? 'Banco'} subtitle="Tudo o que o banco mandou" backHref="/bancos" />
  );

  if (!itemId || error) {
    return (
      <div className="flex flex-1 flex-col gap-4 pb-10">
        {header}
        <p className="bg-danger-bg text-danger mx-4 rounded-lg px-3 py-2 text-sm">{error ?? 'Escolha um banco em Bancos.'}</p>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="flex flex-1 flex-col gap-4 pb-10">
        {header}
        <div className="text-muted flex flex-1 items-center justify-center px-4 py-16">Carregando…</div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col gap-4 pb-10">
      {header}
      <div className="flex flex-col gap-3 px-4">
        <div className="text-muted text-sm">
          <InfoTip
            label="O que aparece aqui?"
            info="Tudo o que o banco mandou pela Pluggy, como chegou. Saldos, limites e faturas só aparecem aqui: a conferência do mês, os avisos e a Início continuam sem eles. Daqui nada vira lançamento."
          >
            <span>Só para ver. Nada daqui vira lançamento.</span>
          </InfoTip>
        </div>
        <ConnectionSummary data={data} now={now} />
        {tabs.length > 1 && (
          <div
            role="tablist"
            className="bg-card border-border grid gap-1 rounded-xl border p-1"
            style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
          >
            {tabs.map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                onClick={() => go(key)}
                className={`min-h-[40px] truncate rounded-lg text-[13px] font-semibold transition-colors ${
                  tab === key ? 'bg-primary text-primary-foreground' : 'text-muted hover:text-foreground'
                }`}
              >
                {TAB_LABELS[key]}
              </button>
            ))}
          </div>
        )}
      </div>

      {tab === 'contas' && data.accounts.map((account) => <AccountCard key={account.id} account={account} now={now} />)}
      {tab === 'cartoes' && data.cards.map((card) => <CardCard key={card.id} card={card} now={now} />)}
      {tab === 'investimentos' && <Investments investments={data.investments} now={now} />}
      {tab === 'transacoes' && <Transactions data={data} />}
    </div>
  );
}

/** The bank's connection: how it is, when it last sent data, until when it is authorized. */
function ConnectionSummary({ data, now }: { data: BankData; now: number }) {
  const { connection } = data;
  const health = connectionHealth(connection, now);
  const consentLeft = consentDaysLeft(connection, now);
  const status =
    health === 'ok'
      ? 'Conectado'
      : health === 'pending'
        ? 'Chegando…'
        : health === 'stale'
          ? 'Parado'
          : health === 'error'
            ? 'A última atualização falhou'
            : 'A autorização acabou';
  return (
    <dl className="border-border bg-card divide-border flex flex-col divide-y rounded-2xl border px-4 py-1 shadow-sm">
      <Row
        label="Conexão"
        value={<span className={health === 'ok' ? 'text-success font-semibold' : 'text-warning font-semibold'}>{status}</span>}
      />
      <Row label="Dados do banco" value={connection.lastUpdatedAt ? `${formatAgo(connection.lastUpdatedAt, now)}` : '—'} />
      {connection.nextAutoSyncAt && new Date(connection.nextAutoSyncAt).getTime() > now && (
        <Row label="Próxima atualização" value={fullDate(zonedToday(new Date(connection.nextAutoSyncAt)))} />
      )}
      {connection.consentExpiresAt && (
        <Row
          label="Autorizado até"
          value={
            <span className={consentLeft !== null ? 'text-warning' : undefined}>
              {fullDate(zonedToday(new Date(connection.consentExpiresAt)))}
            </span>
          }
        />
      )}
      <Row
        label="Trazido em"
        value={`${fullDate(zonedToday(new Date(connection.createdAt)))} · ${data.transactionCount} ${
          data.transactionCount === 1 ? 'transação' : 'transações'
        }`}
      />
    </dl>
  );
}

function AccountCard({ account, now }: { account: BankDataAccount; now: number }) {
  const { details } = account;
  const number = details.transferNumber?.split('/').slice(1).join(' / ') || details.number;
  return (
    <Card>
      <div className="flex items-center gap-3">
        <IconTile icon={Landmark} tone="blue" />
        <div className="min-w-0 flex-1">
          <p className="text-foreground truncate font-semibold">{account.name}</p>
          <p className="text-muted truncate text-xs">
            {[KIND_LABELS[account.kind], number].filter(Boolean).join(' · ')}
          </p>
        </div>
      </div>
      <div>
        <p className="text-muted text-xs">Saldo</p>
        <p className="text-foreground text-2xl font-semibold tabular-nums">{money(account.balance)}</p>
        {account.balanceAt && <p className="text-muted text-xs">Atualizado {formatAgo(account.balanceAt, now)}</p>}
      </div>
      <dl className="divide-border flex flex-col divide-y">
        {details.closingBalance != null && <Row label="Com o que ainda vai cair" value={money(details.closingBalance)} />}
        {details.automaticallyInvestedBalance != null && (
          <Row label="Aplicado automaticamente" value={money(details.automaticallyInvestedBalance)} />
        )}
        {details.overdraftContractedLimit != null && (
          <Row label="Cheque especial" value={money(details.overdraftContractedLimit)} />
        )}
        {details.overdraftUsedLimit != null && <Row label="Cheque especial usado" value={money(details.overdraftUsedLimit)} />}
        {account.currency && account.currency !== 'BRL' && <Row label="Moeda" value={account.currency} />}
      </dl>
    </Card>
  );
}

const CARD_STATUS: Record<string, string> = { BLOCKED: 'bloqueado', CANCELLED: 'cancelado' };

/** How many closed bills show before "Ver todas". */
const BILLS_SHOWN = 4;

function CardCard({ card, now }: { card: BankDataCard; now: number }) {
  const { details } = card;
  const [allBills, setAllBills] = useState(false);
  const subtitle = [
    tidyName([details.brand, details.level].filter(Boolean).join(' ')),
    cardNumberLabel(details.number),
    details.holderType === 'ADDITIONAL' ? 'adicional' : null,
    details.cardStatus ? CARD_STATUS[details.cardStatus] : null,
  ].filter(Boolean);
  const bills = allBills ? card.bills : card.bills.slice(0, BILLS_SHOWN);
  return (
    <Card>
      <div className="flex items-center gap-3">
        <IconTile icon={CreditCard} tone="purple" />
        <div className="min-w-0 flex-1">
          <p className="text-foreground truncate font-semibold">{card.name}</p>
          {subtitle.length > 0 && <p className="text-muted truncate text-xs">{subtitle.join(' · ')}</p>}
        </div>
      </div>
      <div>
        <p className="text-muted text-xs">Em aberto no banco</p>
        <p className="text-foreground text-2xl font-semibold tabular-nums">{money(card.balance)}</p>
        {card.balanceAt && (
          <p className="text-muted text-xs">Atualizado {formatAgo(card.balanceAt, now)} · pode ter compras de outra fatura</p>
        )}
      </div>
      <dl className="divide-border flex flex-col divide-y">
        <Row label="Limite" value={money(card.creditLimit)} />
        <Row label="Disponível" value={money(card.availableCredit)} />
        {details.closeDate && <Row label="Fecha em" value={fullDate(details.closeDate)} />}
        {card.dueDate && <Row label="Vence em" value={fullDate(card.dueDate)} />}
        {details.minimumPayment != null && <Row label="Pagamento mínimo" value={money(details.minimumPayment)} />}
        {details.isLimitFlexible && <Row label="Limite" value="flexível" />}
      </dl>
      <div className="flex flex-col gap-1">
        <p className="text-foreground text-sm font-semibold">Faturas fechadas</p>
        {card.bills.length === 0 ? (
          <p className="text-muted text-sm">O banco ainda não mandou faturas fechadas.</p>
        ) : (
          <ul className="divide-border flex flex-col divide-y">
            {bills.map((bill) => (
              <BillRow key={bill.id} bill={bill} />
            ))}
          </ul>
        )}
        {card.bills.length > BILLS_SHOWN && (
          <button
            type="button"
            onClick={() => setAllBills((value) => !value)}
            className="text-primary min-h-[40px] self-start text-sm font-medium"
          >
            {allBills ? 'Ver menos' : `Ver todas (${card.bills.length})`}
          </button>
        )}
      </div>
    </Card>
  );
}

/** "IOF" stays as it is; "JUROS_ROTATIVO" → "Juros rotativo". */
function chargeLabel(type: string): string {
  return /^[A-Z]{2,4}$/.test(type) ? type : (operationLabel(type) ?? type);
}

function BillRow({ bill }: { bill: BankDataBill }) {
  const { payments = [], charges = [], closingDate } = bill.details;
  const paid = payments.reduce((sum, payment) => sum + payment.amount, 0);
  const lines = [
    payments.length === 1
      ? `${billPaymentLabel(payments[0].valueType)}${payments[0].date ? ` em ${fullDate(payments[0].date)}` : ''}`
      : payments.length > 1
        ? `${payments.length} pagamentos · ${formatBRL(paid)}`
        : 'Sem pagamento registrado',
    bill.minimumPayment != null ? `mínimo ${formatBRL(bill.minimumPayment)}` : null,
    bill.transactions > 0 ? `${bill.transactions} ${bill.transactions === 1 ? 'transação' : 'transações'}` : null,
  ].filter(Boolean);
  return (
    <li className="flex flex-col gap-0.5 py-2 text-sm">
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-foreground">
          Vence {fullDate(bill.dueDate)}
          {closingDate && <span className="text-muted text-xs"> · fechou {fullDate(closingDate).slice(0, 5)}</span>}
        </span>
        <span className="text-foreground font-semibold tabular-nums">{money(bill.total)}</span>
      </span>
      <span className="text-muted text-xs">{lines.join(' · ')}</span>
      {charges.length > 0 && (
        <span className="text-muted text-xs">
          Encargos: {charges.map((charge) => `${chargeLabel(charge.type)} ${formatBRL(charge.amount)}`).join(', ')}
        </span>
      )}
    </li>
  );
}

/** "cota" or "título", in the number the quantity asks for. */
function unitsOf(investment: BankDataInvestment): string {
  const one = investment.quantity === 1;
  if (investment.type === 'FIXED_INCOME') return one ? 'título' : 'títulos';
  return one ? 'cota' : 'cotas';
}

/** Pluggy's rates come in percent ("0.24" is 0,24%). */
function percent(value: number): string {
  return `${value.toLocaleString('pt-BR', { maximumFractionDigits: 4 })}%`;
}

const INVESTMENT_STATUS: Record<string, string> = { ACTIVE: 'Ativo', PENDING: 'Pendente', TOTAL_WITHDRAWAL: 'Resgatado' };

function Investments({ investments, now }: { investments: BankDataInvestment[]; now: number }) {
  const [open, setOpen] = useState<BankDataInvestment | null>(null);
  const total = investments.reduce((sum, investment) => sum + (investment.balance ?? 0), 0);
  const updated = investments.find((investment) => investment.balanceAt)?.balanceAt ?? null;
  return (
    <Card>
      <div className="flex items-center gap-3">
        <IconTile icon={TrendingUp} tone="green" />
        <div className="min-w-0 flex-1">
          <p className="text-muted text-xs">Total no banco</p>
          <p className="text-foreground text-2xl font-semibold tabular-nums">{formatBRL(total)}</p>
          {updated && <p className="text-muted text-xs">Atualizado {formatAgo(updated, now)}</p>}
        </div>
      </div>
      <ul className="divide-border -mx-4 flex flex-col divide-y">
        {investments.map((investment) => {
          const { details } = investment;
          const about = [
            investmentLabel(investment.type, investment.subtype),
            investment.code,
            rateLabel(details),
            details.dueDate ? `vence ${fullDate(details.dueDate)}` : null,
          ].filter(Boolean);
          const more = [
            investment.quantity != null ? `${quantity(investment.quantity)} ${unitsOf(investment)}` : null,
            details.value != null
              ? `${investment.type === 'FIXED_INCOME' ? 'preço' : 'cota'} ${quotaValue(details.value)}${
                  details.date ? ` em ${fullDate(details.date).slice(0, 5)}` : ''
                }`
              : null,
            details.amountProfit != null ? `rendeu ${formatBRL(details.amountProfit)}` : null,
          ].filter(Boolean);
          return (
            <li key={investment.id}>
              <button
                type="button"
                onClick={() => setOpen(investment)}
                className="flex min-h-[56px] w-full items-center gap-3 px-4 py-2.5 text-left text-sm"
              >
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="text-foreground min-w-0 truncate font-medium">{investment.name}</span>
                    <span className="text-foreground shrink-0 font-semibold tabular-nums">{money(investment.balance)}</span>
                  </span>
                  <span className="text-muted text-xs">{about.join(' · ')}</span>
                  {more.length > 0 && <span className="text-muted text-xs">{more.join(' · ')}</span>}
                </span>
                <ChevronRight className="text-muted h-4 w-4 shrink-0" aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>
      {open && <InvestmentSheet investment={open} now={now} onClose={() => setOpen(null)} />}
    </Card>
  );
}

/**
 * Every field the bank sent about one investment. The ones that say whether a fund's quota comes
 * through Open Finance (code, ISIN, quantity, quota value and its day) always show, "Não veio"
 * when missing; the rest only when they came.
 */
function InvestmentSheet({
  investment: i,
  now,
  onClose,
}: {
  investment: BankDataInvestment;
  now: number;
  onClose: () => void;
}) {
  const d = i.details;
  const missing = <span className="text-muted">Não veio</span>;
  const fixed = i.type === 'FIXED_INCOME';
  const optional: [string, ReactNode][] = [
    ['Valor bruto', d.amount != null ? money(d.amount) : null],
    ['Aplicado', d.amountOriginal != null ? money(d.amountOriginal) : null],
    ['Rendimento', d.amountProfit != null ? money(d.amountProfit) : null],
    ['Resgatado', d.amountWithdrawal != null ? money(d.amountWithdrawal) : null],
    ['Impostos', d.taxes != null ? money(d.taxes) : null],
    ['Outros impostos', d.taxes2 != null ? money(d.taxes2) : null],
    ['Taxa', rateLabel(d)],
    ['Rentabilidade no mês', d.lastMonthRate != null ? percent(d.lastMonthRate) : null],
    ['Rentabilidade em 12 meses', d.lastTwelveMonthsRate != null ? percent(d.lastTwelveMonthsRate) : null],
    ['Rentabilidade anual', d.annualRate != null ? percent(d.annualRate) : null],
    ['Emissor', d.issuer],
    ['CNPJ do emissor', d.issuerDocument],
    ['Instituição', d.institution],
    ['Número', d.number],
    ['Emitido em', d.issueDate ? fullDate(d.issueDate) : null],
    ['Comprado em', d.purchaseDate ? fullDate(d.purchaseDate) : null],
    ['Vence em', d.dueDate ? fullDate(d.dueDate) : null],
    ['Situação', d.status ? (INVESTMENT_STATUS[d.status] ?? d.status) : null],
    ['Moeda', d.currency && d.currency !== 'BRL' ? d.currency : null],
  ];
  return (
    <BottomSheet open onClose={onClose} title="Investimento" confirmDiscard={false}>
      <div className="flex flex-col gap-4">
        <div>
          <p className="text-foreground text-2xl font-semibold tabular-nums">{money(i.balance)}</p>
          <p className="text-foreground text-sm">{i.name}</p>
          {i.balanceAt && <p className="text-muted text-xs">Atualizado {formatAgo(i.balanceAt, now)}</p>}
        </div>
        <dl className="divide-border flex flex-col divide-y">
          <Row label="Tipo" value={investmentLabel(i.type, i.subtype)} />
          <Row label="Tipo na Pluggy" value={[i.type, i.subtype].filter(Boolean).join(' · ') || missing} />
          <Row label="Código" value={i.code ?? missing} />
          <Row label="ISIN" value={i.isin ?? missing} />
          <Row label={fixed ? 'Quantidade' : 'Cotas'} value={i.quantity != null ? quantity(i.quantity) : missing} />
          <Row label={fixed ? 'Preço unitário' : 'Valor da cota'} value={d.value != null ? quotaValue(d.value) : missing} />
          <Row label="Data do valor" value={d.date ? fullDate(d.date) : missing} />
          {optional
            .filter(([, value]) => value !== null && value !== undefined)
            .map(([label, value]) => (
              <Row key={label} label={label} value={value} />
            ))}
        </dl>
      </div>
    </BottomSheet>
  );
}

/** Money coming in: into an account, or a payment or refund on a card. */
function isIncoming(transaction: BankDataTransaction): boolean {
  return transaction.accountKind === 'card' ? transaction.amount < 0 : transaction.type === 'CREDIT';
}

function Transactions({ data }: { data: BankData }) {
  const params = useSearchParams();
  const itemId = data.connection.itemId;
  const months = data.transactionMonths;
  const asked = params.get('mes');
  const month: Month | null = asked && months.includes(asked) ? asked : (months[months.length - 1] ?? null);
  const [list, setList] = useState<BankDataTransactions | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [account, setAccount] = useState<string | null>(null);
  const [open, setOpen] = useState<BankDataTransaction | null>(null);

  const load = useCallback(async () => {
    if (!month) return;
    try {
      setList(await banksRepository.getBankTransactions(itemId, month));
      setError(null);
    } catch (err) {
      setError(toStorageErrorMessage(err, 'Não foi possível abrir as transações.'));
    }
  }, [itemId, month]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  if (!month) return <Empty>O banco ainda não mandou transações. Elas chegam na próxima leitura.</Empty>;

  const hrefOf = (other: Month) => `/bancos/dados?banco=${encodeURIComponent(itemId)}&aba=transacoes&mes=${other}`;
  const shown = list?.month === month ? list.transactions : null;
  const accounts = [...new Map((shown ?? []).map((t) => [t.accountId, t.accountName])).entries()];
  const filtered = shown?.filter((t) => account === null || t.accountId === account) ?? null;

  return (
    <MonthSwipe
      month={month}
      onMonth={(next) => window.history.replaceState(null, '', hrefOf(next))}
      min={months[0]}
      max={months[months.length - 1]}
      className="flex flex-col gap-3"
    >
      <div className="flex flex-col gap-3 px-4">
        <MonthSwitcher month={month} href={hrefOf} min={months[0]} max={months[months.length - 1]} />
        {accounts.length > 1 && (
          <div className="-mx-4 flex [scrollbar-width:none] gap-2 overflow-x-auto px-4" data-no-swipe-nav>
            <Chip label="Todas" selected={account === null} onClick={() => setAccount(null)} />
            {accounts.map(([id, name]) => (
              <Chip key={id} label={name} selected={account === id} onClick={() => setAccount(id)} />
            ))}
          </div>
        )}
      </div>
      {error && <p className="bg-danger-bg text-danger mx-4 rounded-lg px-3 py-2 text-sm">{error}</p>}
      {!filtered && !error && (
        <p className="text-muted flex items-center justify-center gap-2 py-16 text-sm">
          <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden />
          Carregando…
        </p>
      )}
      {filtered && filtered.length === 0 && <Empty>Nada em {formatMonthName(month).toLowerCase()}.</Empty>}
      {filtered && filtered.length > 0 && (
        <>
          <p className="text-muted mx-4 text-xs">
            {filtered.length} {filtered.length === 1 ? 'transação' : 'transações'} em {formatMonthName(month).toLowerCase()}
          </p>
          <ul className="border-border bg-card divide-border mx-4 flex flex-col divide-y rounded-2xl border shadow-sm">
            {filtered.map((transaction) => {
              const incoming = isIncoming(transaction);
              return (
                <li key={transaction.id}>
                  <button
                    type="button"
                    onClick={() => setOpen(transaction)}
                    className="flex min-h-[56px] w-full items-center gap-3 px-4 py-2.5 text-left"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="text-foreground block truncate text-sm">{transaction.description || 'Sem descrição'}</span>
                      <span className="text-muted block truncate text-xs">
                        {[
                          fullDate(transaction.date).slice(0, 5),
                          accounts.length > 1 && account === null ? transaction.accountName : null,
                          transaction.installment
                            ? `${transaction.installment.number ?? '?'}/${transaction.installment.total}`
                            : null,
                          transaction.status === 'PENDING' ? 'pendente' : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </span>
                    <span
                      className={`shrink-0 text-sm font-semibold tabular-nums ${incoming ? 'text-success' : 'text-foreground'}`}
                    >
                      {incoming ? '+ ' : ''}
                      {formatBRL(Math.abs(transaction.amount))}
                    </span>
                    <ChevronRight className="text-muted h-4 w-4 shrink-0" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {open && <TransactionSheet transaction={open} onClose={() => setOpen(null)} />}
    </MonthSwipe>
  );
}

/** Everything the bank said about one transaction, and what it became in the Capital. */
function TransactionSheet({ transaction: t, onClose }: { transaction: BankDataTransaction; onClose: () => void }) {
  const incoming = isIncoming(t);
  const counterpartLabel = t.type === 'CREDIT' ? 'De' : 'Para';
  return (
    <BottomSheet open onClose={onClose} title="Transação" confirmDiscard={false}>
      <div className="flex flex-col gap-4">
        <div>
          <p className={`text-2xl font-semibold tabular-nums ${incoming ? 'text-success' : 'text-foreground'}`}>
            {incoming ? '+ ' : ''}
            {formatBRL(Math.abs(t.amount))}
          </p>
          <p className="text-foreground text-sm">{t.description || 'Sem descrição'}</p>
        </div>
        <dl className="divide-border flex flex-col divide-y">
          <Row label="Data" value={fullDate(t.date)} />
          <Row label={t.accountKind === 'card' ? 'Cartão' : 'Conta'} value={t.accountName} />
          <Row label="Situação" value={transactionStatusLabel(t.status, t.accountKind)} />
          {t.bankText && <Row label="Texto do banco" value={t.bankText} />}
          {t.counterpart && <Row label={counterpartLabel} value={t.counterpart} />}
          {t.merchant && <Row label="Estabelecimento" value={t.merchant} />}
          {paymentMethodLabel(t.paymentMethod) && <Row label="Forma" value={paymentMethodLabel(t.paymentMethod)} />}
          {operationLabel(t.operationType) && <Row label="Operação" value={operationLabel(t.operationType)} />}
          {t.category && <Row label="Categoria da Pluggy" value={t.category} />}
          {t.installment && (
            <Row
              label="Parcela"
              value={`${t.installment.number ?? '?'} de ${t.installment.total}${
                t.installment.purchaseDate ? ` · comprada em ${fullDate(t.installment.purchaseDate)}` : ''
              }`}
            />
          )}
          {t.billDueDate && <Row label="Fatura" value={`vence ${fullDate(t.billDueDate)}`} />}
          {t.currency && t.currency !== 'BRL' && <Row label="Moeda" value={t.currency} />}
          <Row label="Tipo" value={t.type === 'CREDIT' ? 'Crédito' : 'Débito'} />
        </dl>
        <div className="bg-background flex flex-col gap-0.5 rounded-lg px-3 py-2 text-sm">
          <span className="text-muted text-xs">No Capital +</span>
          <span className="text-foreground">
            {t.became.label}
            {t.became.entries.length > 0 && `: ${t.became.entries.map((entry) => `“${entry}”`).join(', ')}`}
          </span>
        </div>
      </div>
    </BottomSheet>
  );
}
