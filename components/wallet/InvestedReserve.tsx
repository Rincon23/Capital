'use client';

import { useState } from 'react';
import { ChevronRight, Plus } from 'lucide-react';
import {
  amountToInputValue,
  createId,
  formatBRL,
  formatCnpj,
  formatDayMonth,
  formatMonthLabel,
  fullParts,
  fullPartsMessage,
  normalizeCnpj,
  parseAmountInput,
  quotasForAmount,
  todayISO,
  type AssetSummary,
  type InvestmentBucket,
  type InvestmentBucketSummary,
  type ReserveAsset,
  type TopicConfig,
} from '@/lib/budget';
import { type BankReserve, type ReserveSource } from '@/lib/banks';
import { isModuleOn, mayUseModule } from '@/lib/modules';
import { banksRepository, walletRepository } from '@/lib/storage';
import { toStorageErrorMessage } from '@/lib/storage/errors';
import { useAuth } from '@/components/providers/AuthProvider';
import { useSettings } from '@/components/providers/SettingsProvider';
import { AmountInput, selectOnFocus } from '@/components/ui/AmountInput';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Chip } from '@/components/ui/Chip';
import { useConfirm } from '@/components/ui/ConfirmSheet';
import { useToast } from '@/components/ui/Toast';
import { freeBankSources } from '@/components/wallet/ReservePlaces';
import { useWallet } from '@/components/wallet/WalletProvider';

/** Quotas are fractional; show enough digits to recognise them without a wall of zeros. */
function formatQuotas(quotas: number): string {
  return quotas.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 4 });
}

const TZ = 'America/Sao_Paulo';

/** "04/12" for a day (the CVM's quota), "07/12 14:50" for a moment. */
function whenOf(at: string | null): string {
  if (!at) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(at)) return formatDayMonth(at);
  const date = new Date(at);
  const day = date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: TZ });
  const time = date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: TZ });
  return `${day} ${time}`;
}

function dayOf(iso: string | null | undefined): string {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: TZ });
}

/** "R$ 112,00 por cota · 07/12 14:50 · B3", the line under every investment, like AUPO11's. */
function priceLine(asset: AssetSummary): string {
  if (asset.heldQuotas === null) {
    if (!asset.hasValue) return 'Saldo não informado';
    return asset.priceSource === 'bank'
      ? `Saldo do banco · ${whenOf(asset.priceAt)} · ${asset.bankName ?? 'banco'}`
      : `Saldo digitado em ${dayOf(asset.priceAt)}`;
  }
  if (asset.price === null) return asset.waitingMarket ? 'A cota ainda não veio da CVM' : 'Sem cota ainda';
  const source =
    asset.priceSource === 'b3'
      ? 'B3'
      : asset.priceSource === 'yahoo'
        ? 'Yahoo Finance'
        : asset.priceSource === 'cvm'
          ? 'CVM'
          : asset.priceSource === 'bank'
            ? (asset.bankName ?? 'banco')
            : 'digitada';
  const when = asset.priceSource === 'manual' ? dayOf(asset.priceAt) : whenOf(asset.priceAt);
  return [`${formatBRL(asset.price)} por cota`, when, source].filter(Boolean).join(' · ');
}

/** What the person should know about where the value came from, when it is not the market's. */
function sourceNotice(asset: AssetSummary): { text: string; warning: boolean } | null {
  if (asset.heldQuotas !== null && asset.waitingMarket) {
    if (asset.priceSource === 'bank') {
      return { text: 'A cota da CVM ainda não chegou: o valor usa a cota que o banco mandou.', warning: false };
    }
    if (asset.priceSource === 'manual') {
      return { text: 'A cota da CVM ainda não chegou: o valor usa a cota que você digitou.', warning: false };
    }
    return {
      text: 'A cota deste fundo ainda não veio da CVM. Toque no investimento e digite o valor de uma cota para ver quanto vale.',
      warning: true,
    };
  }
  if (asset.stale) {
    return {
      text:
        asset.priceSource === 'bank'
          ? 'O banco não manda valores novos há mais de 2 dias.'
          : 'Essa cota está velha. Atualize antes de separar ou retirar.',
      warning: true,
    };
  }
  return null;
}

/**
 * The "Investida" tab of the Reserva: one or more investments (AUPO11, a fund…), each worth its
 * quotas × the value of one quota, and the partes da reserva, each holding quotas of one of them.
 * "Separar / Retirar" moves money between "fora das partes" and a parte and charges (or credits)
 * the budget category it feeds, so it needs Lançamentos; without it the tab still shows the
 * investments and lets the person buy or sell quotas.
 */
export function InvestedReserve({
  creatingAsset,
  onCreatingAssetChange,
}: {
  /** The "new investment" sheet is open (it can be opened from "Onde está a sua reserva"). */
  creatingAsset: boolean;
  onCreatingAssetChange: (open: boolean) => void;
}) {
  const { settings } = useSettings();
  const { snapshot, month, run } = useWallet();
  const confirm = useConfirm();
  const { showToast } = useToast();
  const [trading, setTrading] = useState<AssetSummary | null>(null);
  const [editingAsset, setEditingAsset] = useState<AssetSummary | null>(null);
  /** "Separar / Retirar" open; from "Excluir" it opens on "Retirar" and the parte to empty. */
  const [allocating, setAllocating] = useState<{ direction: 'in' | 'out'; bucketId?: string } | null>(null);
  const [editingBucket, setEditingBucket] = useState<InvestmentBucket | 'new' | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  if (!snapshot) return null;

  const { investments } = snapshot;
  const topics = settings?.topics ?? [];
  const canAllocate = isModuleOn(settings, 'expenses');
  const withQuotas = investments.assets.filter((asset) => asset.heldQuotas !== null);
  const priceOf = new Map(investments.assets.map((asset) => [asset.id, asset.price]));
  const allocatable = investments.buckets.filter((bucket) => {
    const price = bucket.assetId ? priceOf.get(bucket.assetId) : null;
    return price !== null && price !== undefined;
  });
  const manyAssets = investments.assets.length > 1;
  const hasMarket = investments.assets.some((asset) => asset.ticker || asset.cnpj);

  async function handleRefresh() {
    setRefreshing(true);
    try {
      await run(() => walletRepository.refreshPrice());
      showToast(manyAssets ? 'Cotas atualizadas.' : 'Cota atualizada.');
    } catch (err) {
      showToast(toStorageErrorMessage(err, 'Não foi possível atualizar a cota.'), 'error');
    } finally {
      setRefreshing(false);
    }
  }

  async function handleDeleteBucket(bucket: InvestmentBucket) {
    const confirmed = await confirm({
      title: 'Excluir parte da reserva',
      message: `As ${formatQuotas(bucket.quotas)} cotas de "${bucket.name}" ficam fora das partes.`,
      confirmLabel: 'Excluir',
      cancelLabel: 'Manter',
      destructive: true,
    });
    if (!confirmed) {
      showToast('Operação cancelada. Nenhuma alteração foi realizada.', 'info');
      return;
    }
    await run(() => walletRepository.deleteBucket(bucket.id));
    showToast('Parte excluída da reserva.');
  }

  return (
    <div className="flex flex-col gap-3">
      <section
        data-tour="reserva-valor"
        className="border-border bg-card mx-4 flex flex-col gap-3 rounded-xl border p-4 shadow-sm"
      >
        <div>
          <p className="text-muted text-sm">Reserva investida</p>
          <p className="text-foreground text-2xl font-bold tabular-nums">{formatBRL(investments.totalValue)}</p>
          {investments.buckets.length > 0 && (
            <p className="text-muted text-sm">{formatBRL(investments.freeValue)} fora das partes</p>
          )}
        </div>

        <div className="flex gap-2">
          {canAllocate && (
            <button
              type="button"
              onClick={() => setAllocating({ direction: 'in' })}
              disabled={allocatable.length === 0}
              className="bg-primary text-primary-foreground min-h-[44px] flex-1 rounded-lg px-3 text-sm font-semibold disabled:opacity-50"
            >
              Separar / Retirar
            </button>
          )}
          <button
            type="button"
            onClick={() => onCreatingAssetChange(true)}
            className={
              canAllocate
                ? 'border-border text-foreground flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-lg border px-3 text-sm font-medium'
                : 'bg-primary text-primary-foreground flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-lg px-3 text-sm font-semibold'
            }
          >
            <Plus aria-hidden className="h-4 w-4" />
            Investimento
          </button>
        </div>
        {canAllocate && allocatable.length === 0 && investments.assets.length > 0 && (
          <p className="text-muted text-xs">
            {investments.buckets.length === 0
              ? 'Para separar dinheiro, crie uma parte da reserva em “+ Nova parte”.'
              : 'Sem a cota não dá para separar nem retirar: atualize ou digite o valor de uma cota.'}
          </p>
        )}
      </section>

      {investments.assets.length === 0 ? (
        <section className="border-border bg-card mx-4 flex flex-col gap-2 rounded-xl border p-4 text-sm shadow-sm">
          <p className="text-foreground font-medium">Nenhum investimento na reserva ainda</p>
          <p className="text-muted">
            Adicione o que guarda a reserva em cotas: um código da bolsa (AUPO11), um fundo pelo CNPJ ou um
            investimento do banco.
          </p>
        </section>
      ) : (
        <ul className="flex flex-col gap-2 px-4" data-tour="reserva-cotacao">
          {investments.assets.map((asset) => {
            const notice = sourceNotice(asset);
            const parts = investments.buckets.filter((bucket) => bucket.assetId === asset.id).length;
            const canTrade = asset.heldQuotas !== null && !asset.quotasFromBank;
            return (
              <li key={asset.id} className="border-border bg-card flex flex-col gap-2 rounded-xl border p-4 shadow-sm">
                <button
                  type="button"
                  onClick={() => setEditingAsset(asset)}
                  className="flex min-h-[44px] w-full items-center gap-3 text-left"
                >
                  <span className="min-w-0 flex-1">
                    <span className="text-foreground block truncate font-semibold">{asset.name}</span>
                    <span className="text-muted block text-xs">
                      {asset.heldQuotas === null
                        ? 'Só o saldo'
                        : `${formatQuotas(asset.heldQuotas)} cotas${asset.quotasFromBank ? ' (do banco)' : ''}`}
                      {parts > 0 && asset.hasValue ? ` · ${formatBRL(asset.freeValue)} fora das partes` : ''}
                    </span>
                  </span>
                  <span className="text-foreground shrink-0 text-lg font-bold tabular-nums">
                    {asset.hasValue ? formatBRL(asset.value) : '—'}
                  </span>
                  <ChevronRight aria-hidden className="text-muted h-4 w-4 shrink-0" />
                </button>

                {notice && (
                  <p
                    className={`rounded-lg px-3 py-2 text-xs ${
                      notice.warning ? 'bg-warning-bg text-warning' : 'bg-background text-muted'
                    }`}
                  >
                    {notice.text}
                  </p>
                )}

                <div className="border-border flex items-center justify-between gap-2 border-t pt-2">
                  <p className="text-muted min-w-0 text-xs">
                    {asset.marketName && asset.marketName !== asset.name && (
                      <span className="block truncate">{asset.marketName}</span>
                    )}
                    {priceLine(asset)}
                  </p>
                  {(asset.ticker || asset.cnpj) && (
                    <button
                      type="button"
                      onClick={() => void handleRefresh()}
                      disabled={refreshing}
                      className="border-border text-foreground min-h-[36px] shrink-0 rounded-lg border px-3 text-sm font-medium disabled:opacity-50"
                    >
                      {refreshing ? 'Atualizando…' : 'Atualizar'}
                    </button>
                  )}
                </div>
                {canTrade && (
                  <button
                    type="button"
                    onClick={() => setTrading(asset)}
                    className="text-primary min-h-[36px] self-start text-sm font-semibold"
                  >
                    Comprar ou vender
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {hasMarket && manyAssets && (
        <p className="text-muted px-4 text-xs">“Atualizar” busca a cota de todos os investimentos.</p>
      )}

      <section className="flex flex-col gap-2 px-4" data-tour="reserva-categorias">
        <div className="flex items-center justify-between">
          <h2 className="text-muted text-sm font-semibold">Partes da reserva</h2>
          {canAllocate && withQuotas.length > 0 && (
            <button
              type="button"
              onClick={() => setEditingBucket('new')}
              className="text-primary min-h-[36px] text-sm font-medium"
            >
              + Nova parte
            </button>
          )}
        </div>

        <ul className="flex flex-col gap-2">
          {investments.buckets.map((bucket) => {
            const topic = topics.find((item) => item.id === bucket.topicId);
            return (
              <li
                key={bucket.id}
                className="border-border bg-card flex items-center gap-3 rounded-xl border px-4 py-3 shadow-sm"
              >
                <button
                  type="button"
                  onClick={() => setEditingBucket(bucket)}
                  disabled={!canAllocate}
                  className="min-w-0 flex-1 text-left"
                >
                  <span className="text-foreground block truncate font-medium">{bucket.name}</span>
                  <span className="text-muted block truncate text-xs">
                    {formatQuotas(bucket.quotas)} cotas{manyAssets && bucket.assetName ? ` de ${bucket.assetName}` : ''} ·{' '}
                    {topic ? topic.name : <span className="text-warning">escolha a categoria do orçamento</span>}
                  </span>
                </button>
                <span className="text-foreground shrink-0 font-semibold tabular-nums">{formatBRL(bucket.value)}</span>
                {canAllocate && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteBucket(bucket)}
                    className="text-danger min-h-[36px] shrink-0 text-xs font-medium"
                  >
                    Excluir
                  </button>
                )}
              </li>
            );
          })}
        </ul>

        {canAllocate && investments.buckets.length === 0 && (
          <p className="text-muted py-6 text-center text-sm">
            {withQuotas.length === 0
              ? 'As partes guardam cotas: adicione um investimento em cotas primeiro.'
              : 'Nenhuma parte ainda. Crie uma em “+ Nova parte”.'}
          </p>
        )}
      </section>

      {trading && trading.heldQuotas !== null && (
        <TradeSheet
          name={trading.name}
          totalQuotas={trading.heldQuotas}
          onClose={() => setTrading(null)}
          onSave={async (delta) => {
            try {
              await run(() => walletRepository.tradeAssetQuotas(trading.id, delta));
              setTrading(null);
              showToast('Operação realizada com sucesso!');
            } catch (err) {
              showToast(toStorageErrorMessage(err, 'Não foi possível salvar.'), 'error');
            }
          }}
        />
      )}

      {(creatingAsset || editingAsset) && (
        <AssetSheet
          asset={editingAsset}
          parts={editingAsset ? investments.buckets.filter((bucket) => bucket.assetId === editingAsset.id) : []}
          canRetire={canAllocate}
          onRetire={(bucketId) => setAllocating({ direction: 'out', bucketId })}
          onClose={() => {
            setEditingAsset(null);
            onCreatingAssetChange(false);
          }}
        />
      )}

      {allocating && (
        <AllocateSheet
          buckets={allocatable.map((bucket) => ({ ...bucket, price: priceOf.get(bucket.assetId ?? '') ?? 0 }))}
          manyAssets={manyAssets}
          month={month}
          initialDirection={allocating.direction}
          initialBucketId={allocating.bucketId}
          onClose={() => setAllocating(null)}
          onSave={async (bucketId, amount, direction) => {
            try {
              await run(() => walletRepository.allocate({ bucketId, amount, direction, month, date: todayISO() }));
              setAllocating(null);
              showToast(
                direction === 'out'
                  ? 'Retirado: o valor voltou para fora das partes.'
                  : 'Separado: virou um gasto na categoria do mês.',
              );
            } catch (err) {
              showToast(toStorageErrorMessage(err, 'Não foi possível salvar. Tente de novo.'), 'error');
            }
          }}
        />
      )}

      {editingBucket && (
        <BucketFormSheet
          topics={topics}
          assets={withQuotas}
          initial={editingBucket === 'new' ? undefined : editingBucket}
          onClose={() => setEditingBucket(null)}
          onSave={async (bucket) => {
            try {
              await run(() => walletRepository.saveBucket(bucket));
              setEditingBucket(null);
              showToast('Operação concluída com sucesso!');
            } catch (err) {
              showToast(toStorageErrorMessage(err, 'Não foi possível salvar. Tente de novo.'), 'error');
            }
          }}
        />
      )}
    </div>
  );
}

const inputClass =
  'border-border bg-background text-foreground focus:ring-primary min-h-[44px] rounded-lg border px-3 py-2 text-base outline-none focus:ring-2';

type AssetMode = 'ticker' | 'cnpj' | 'bank' | 'typed';

function modeOf(asset: ReserveAsset): AssetMode {
  if (asset.bankInvestmentId) return 'bank';
  if (asset.cnpj) return 'cnpj';
  if (asset.ticker) return 'ticker';
  return 'typed';
}

/** A bank's code, when it is a B3 code or a fund's CNPJ: then the market's quota can be followed. */
function marketCodeOf(code: string | null | undefined): string {
  if (!code) return '';
  const cnpj = normalizeCnpj(code);
  if (cnpj) return formatCnpj(cnpj);
  return /^[A-Z]{4}\d{1,2}[A-Z]?$/i.test(code.trim()) ? code.trim().toUpperCase() : '';
}

/**
 * A new investment, or one to edit: a B3 code ("Na bolsa"), a fund by its CNPJ (its quota comes
 * from the CVM), one a bank sent (quotas and quota from the bank), or everything typed. When the
 * quotas are not known it is only a balance.
 */
function AssetSheet({
  asset,
  parts,
  canRetire,
  onRetire,
  onClose,
}: {
  asset: AssetSummary | null;
  parts: InvestmentBucketSummary[];
  /** "Separar / Retirar" is there (it needs Lançamentos). */
  canRetire: boolean;
  /** Opens "Retirar" on this parte, to empty it before deleting the investment. */
  onRetire: (bucketId: string) => void;
  onClose: () => void;
}) {
  const { settings } = useSettings();
  const { user } = useAuth();
  const { run } = useWallet();
  const { showToast } = useToast();
  const confirm = useConfirm();
  const banksOn = isModuleOn(settings, 'banks') && mayUseModule(user, 'banks');
  const [mode, setMode] = useState<AssetMode>(asset ? modeOf(asset) : 'ticker');
  const [name, setName] = useState(asset?.name ?? '');
  const [ticker, setTicker] = useState(asset?.ticker ?? (asset ? '' : 'AUPO11'));
  const [cnpj, setCnpj] = useState(asset?.cnpj ? formatCnpj(asset.cnpj) : '');
  /** In "Do banco": a B3 code or CNPJ, to follow the market's quota too. */
  const [marketCode, setMarketCode] = useState(asset?.ticker ?? (asset?.cnpj ? formatCnpj(asset.cnpj) : ''));
  const [quotasKnown, setQuotasKnown] = useState(asset ? asset.quotas !== null : true);
  const [quotas, setQuotas] = useState(asset?.quotas != null ? String(asset.quotas).replace('.', ',') : '');
  const [price, setPrice] = useState(asset?.manualPrice ? amountToInputValue(asset.manualPrice) : '');
  const [balance, setBalance] = useState(asset?.manualValue != null ? amountToInputValue(asset.manualValue) : '');
  const [source, setSource] = useState<ReserveSource | null>(null);
  const [reserve, setReserve] = useState<BankReserve | null>(null);
  const [requested, setRequested] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const newFromBank = !asset && mode === 'bank';
  if (newFromBank && !requested) {
    setRequested(true);
    banksRepository
      .getReserve()
      .then(setReserve)
      .catch((err) => setError(toStorageErrorMessage(err, 'Não foi possível ler os bancos agora.')));
  }
  const bankOptions = reserve ? freeBankSources(reserve, ['investment']) : [];
  const quotasFromBank = mode === 'bank' && (asset ? asset.quotasFromBank : (source?.quantity ?? 0) > 0);

  function buildAsset(): ReserveAsset | string {
    const id = asset?.id ?? createId();
    const parsedQuotas = parseAmountInput(quotas);
    const typedPrice = parseAmountInput(price);
    const typedBalance = parseAmountInput(balance);
    const base = {
      id,
      ...(typedPrice > 0 ? { manualPrice: typedPrice } : {}),
    };
    if (mode === 'ticker') {
      const code = ticker.trim().toUpperCase();
      if (!code) return 'Informe o código da bolsa.';
      return { ...base, name: name.trim() || code, ticker: code, quotas: Math.max(0, parsedQuotas) };
    }
    if (mode === 'cnpj') {
      const digits = normalizeCnpj(cnpj);
      if (!digits) return 'O CNPJ do fundo tem 14 números.';
      if (!name.trim()) return 'Dê um nome ao fundo.';
      return quotasKnown
        ? { ...base, name: name.trim(), cnpj: digits, quotas: Math.max(0, parsedQuotas) }
        : { id, name: name.trim(), cnpj: digits, quotas: null, ...(balance.trim() ? { manualValue: typedBalance } : {}) };
    }
    if (mode === 'bank') {
      const bankInvestmentId = asset?.bankInvestmentId ?? source?.id;
      if (!bankInvestmentId) return 'Escolha um investimento do banco.';
      const code = marketCode.trim();
      const digits = normalizeCnpj(code);
      const market = digits ? { cnpj: digits } : code ? { ticker: code.toUpperCase() } : {};
      const bankQuotas = asset ? asset.quotas : (source?.quantity ?? null);
      return {
        ...base,
        name: name.trim() || source?.name || asset?.name || 'Investimento',
        bankInvestmentId,
        ...market,
        quotas: quotasFromBank ? bankQuotas : quotasKnown ? Math.max(0, parsedQuotas) : null,
      };
    }
    if (!name.trim()) return 'Dê um nome ao investimento.';
    return quotasKnown
      ? { ...base, name: name.trim(), quotas: Math.max(0, parsedQuotas) }
      : { id, name: name.trim(), quotas: null, ...(balance.trim() ? { manualValue: typedBalance } : {}) };
  }

  async function handleDelete() {
    if (!asset) return;
    // Quotas in a parte are money the budget already spent: they leave only by "Retirar", with
    // its estorno — never deleted along with the investment (the server refuses it too).
    const full = fullParts(parts);
    if (full.length > 0) {
      const retire = canRetire && asset.price !== null;
      const why = !canRetire
        ? ' Retirar lança a devolução no mês, então precisa do módulo Lançamentos ligado.'
        : asset.price === null
          ? ' Sem a cota não dá para retirar: informe o valor de uma cota primeiro.'
          : '';
      const go = await confirm({
        title: 'Ainda não dá para excluir',
        message: fullPartsMessage(full) + why,
        confirmLabel: retire ? 'Ir para Retirar' : 'Entendi',
        cancelLabel: 'Voltar',
      });
      if (go && retire) {
        onClose();
        onRetire(full[0].id);
      }
      return;
    }
    const empty = parts.map((part) => part.name);
    const confirmed = await confirm({
      title: 'Excluir investimento',
      message: [
        `"${asset.name}" sai da reserva${asset.hasValue ? `, e os ${formatBRL(asset.value)} dele deixam de contar no total guardado` : ''}.`,
        empty.length > 0 ? `As partes vazias saem junto: ${empty.join(', ')}.` : '',
        'Não dá para desfazer.',
      ]
        .filter(Boolean)
        .join(' '),
      confirmLabel: 'Excluir',
      cancelLabel: 'Manter',
      destructive: true,
    });
    if (!confirmed) return;
    setSaving(true);
    try {
      await run(() => walletRepository.deleteAsset(asset.id));
      showToast('Investimento excluído da reserva.');
      onClose();
    } catch (err) {
      setError(toStorageErrorMessage(err, 'Não foi possível excluir. Tente de novo.'));
    } finally {
      setSaving(false);
    }
  }

  const modes: [AssetMode, string][] = [
    ['ticker', 'Na bolsa'],
    ['cnpj', 'Fundo (CNPJ)'],
    ...(banksOn ? ([['bank', 'Do banco']] as [AssetMode, string][]) : []),
    ['typed', 'Digitar'],
  ];
  const showQuotaChoice = mode === 'cnpj' || mode === 'typed' || (mode === 'bank' && !quotasFromBank);
  const showQuotas = mode === 'ticker' || (showQuotaChoice && quotasKnown);
  const showPrice = showQuotas && mode !== 'ticker';
  const showBalance = showQuotaChoice && !quotasKnown && mode !== 'bank';

  return (
    <BottomSheet open title={asset ? 'Editar investimento' : 'Novo investimento'} onClose={onClose}>
      <form
        className="flex flex-col gap-5"
        onSubmit={async (event) => {
          event.preventDefault();
          const built = buildAsset();
          if (typeof built === 'string') {
            setError(built);
            return;
          }
          setSaving(true);
          setError(null);
          try {
            await run(() => walletRepository.saveAsset(built));
            showToast(asset ? 'Alterações salvas.' : 'Investimento adicionado à reserva.');
            onClose();
          } catch (err) {
            setError(toStorageErrorMessage(err, 'Não foi possível salvar. Tente de novo.'));
          } finally {
            setSaving(false);
          }
        }}
      >
        {!asset && (
          <div className="flex flex-wrap gap-2">
            {modes.map(([value, label]) => (
              <Chip
                key={value}
                label={label}
                selected={mode === value}
                onClick={() => {
                  setMode(value);
                  setError(null);
                }}
              />
            ))}
          </div>
        )}

        {newFromBank && !source && (
          <div className="flex flex-col gap-3">
            {!reserve && !error && <p className="text-muted text-sm">Carregando…</p>}
            {reserve && bankOptions.length === 0 && (
              <p className="text-muted text-sm">
                Nenhum investimento novo do banco. O que ele trouxe já está na reserva, ou conecte um banco em Bancos.
              </p>
            )}
            {bankOptions.map((bank) => (
              <div key={bank.itemId} className="flex min-w-0 flex-col gap-1">
                <p className="text-foreground text-sm font-semibold">{bank.name}</p>
                {bank.sources.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSource(item);
                      setName(item.name);
                      setMarketCode(marketCodeOf(item.code));
                      setQuotasKnown(true);
                    }}
                    className="border-border hover:bg-background flex min-h-[52px] w-full items-center gap-3 rounded-lg border px-3 py-2 text-left"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="text-foreground block truncate text-sm">{item.name}</span>
                      <span className="text-muted block text-xs">
                        {item.detail}
                        {item.quantity ? ` · ${formatQuotas(item.quantity)} cotas` : ''}
                      </span>
                    </span>
                    {item.balance !== null && (
                      <span className="text-foreground shrink-0 text-sm tabular-nums">{formatBRL(item.balance)}</span>
                    )}
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}

        {(!newFromBank || source) && (
          <>
            {mode === 'ticker' && (
              <label className="text-muted flex flex-col gap-1.5 text-sm font-medium">
                Código na bolsa
                <input
                  type="text"
                  value={ticker}
                  onChange={(event) => setTicker(event.target.value.toUpperCase())}
                  autoFocus={!asset}
                  placeholder="AUPO11"
                  className={`${inputClass} uppercase`}
                />
                <span className="text-muted text-xs">A cota vem da B3.</span>
              </label>
            )}

            <label className="text-muted flex flex-col gap-1.5 text-sm font-medium">
              {mode === 'ticker' ? 'Nome (opcional)' : 'Nome'}
              <input
                type="text"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={80}
                placeholder={mode === 'cnpj' ? 'Ex.: Fundo da corretora' : mode === 'ticker' ? ticker || 'AUPO11' : ''}
                className={inputClass}
              />
            </label>

            {mode === 'cnpj' && (
              <label className="text-muted flex flex-col gap-1.5 text-sm font-medium">
                CNPJ do fundo
                <input
                  type="text"
                  inputMode="numeric"
                  value={cnpj}
                  onChange={(event) => setCnpj(event.target.value)}
                  placeholder="00.000.000/0000-00"
                  className={inputClass}
                />
                <span className="text-muted text-xs">
                  Está no extrato ou na página do fundo na corretora. A cota vem da CVM, do dia útil anterior.
                </span>
              </label>
            )}

            {mode === 'bank' && (
              <div className="flex flex-col gap-3">
                <div className="bg-background flex flex-col gap-1 rounded-lg px-3 py-2 text-xs">
                  <p className="text-foreground text-sm">{asset?.bankName ?? 'Do banco'}</p>
                  <p className="text-muted">
                    {quotasFromBank
                      ? 'As cotas vêm do banco e se atualizam sozinhas.'
                      : 'O banco não manda quantas cotas são: informe, ou fica só o saldo do banco.'}
                  </p>
                </div>
                <label className="text-muted flex flex-col gap-1.5 text-sm font-medium">
                  Código na bolsa ou CNPJ (opcional)
                  <input
                    type="text"
                    value={marketCode}
                    onChange={(event) => setMarketCode(event.target.value)}
                    placeholder="AUPO11 ou 00.000.000/0000-00"
                    className={inputClass}
                  />
                  <span className="text-muted text-xs">Com ele, a cota vem da B3 ou da CVM; sem ele, vem do banco.</span>
                </label>
              </div>
            )}

            {showQuotaChoice && (
              <div className="flex flex-wrap gap-2">
                <Chip label="Sei as cotas" selected={quotasKnown} onClick={() => setQuotasKnown(true)} />
                <Chip
                  label="Não sei quantas cotas"
                  selected={!quotasKnown}
                  onClick={() => setQuotasKnown(false)}
                />
              </div>
            )}

            {showQuotas && (
              <label className="text-muted flex flex-col gap-1.5 text-sm font-medium">
                Quantas cotas você tem
                <input
                  type="text"
                  inputMode="decimal"
                  onFocus={selectOnFocus}
                  value={quotas}
                  onChange={(event) => setQuotas(event.target.value)}
                  placeholder="0"
                  className={inputClass}
                />
                {asset && asset.quotas !== null && (
                  <span className="text-muted text-xs">Para comprar ou vender, use “Comprar ou vender”.</span>
                )}
              </label>
            )}

            {showPrice && (
              <div className="flex flex-col gap-1.5">
                <AmountInput
                  value={price}
                  onChange={setPrice}
                  label={mode === 'typed' ? 'Valor de uma cota' : 'Valor de uma cota (opcional)'}
                />
                <span className="text-muted text-xs">
                  {mode === 'typed'
                    ? 'Atualize quando mudar.'
                    : 'Usado só enquanto a cota não vem da CVM nem do banco.'}
                </span>
              </div>
            )}

            {showBalance && (
              <div className="flex flex-col gap-1.5">
                <AmountInput value={balance} onChange={setBalance} label="Saldo" />
                <span className="text-muted text-xs">
                  Só o saldo conta inteiro na reserva e não pode ter partes, que são contadas em cotas.
                </span>
              </div>
            )}
            {mode === 'bank' && !quotasFromBank && !quotasKnown && (
              <p className="text-muted text-xs">Conta o saldo que o banco mandar.</p>
            )}
          </>
        )}

        {error && <p className="bg-danger-bg text-danger rounded-lg px-3 py-2 text-sm">{error}</p>}

        <div className="flex gap-3 pt-1">
          {asset && (
            <button
              type="button"
              onClick={() => void handleDelete()}
              disabled={saving}
              className="border-danger text-danger min-h-[44px] rounded-lg border px-4 py-2 font-semibold disabled:opacity-50"
            >
              Excluir
            </button>
          )}
          {(!newFromBank || source) && (
            <button
              type="submit"
              disabled={saving}
              className="bg-primary text-primary-foreground min-h-[44px] flex-1 rounded-lg px-4 py-2 font-semibold disabled:opacity-50"
            >
              {saving ? 'Salvando…' : 'Salvar'}
            </button>
          )}
        </div>
      </form>
    </BottomSheet>
  );
}

function TradeSheet({
  name,
  totalQuotas,
  onClose,
  onSave,
}: {
  name: string;
  totalQuotas: number;
  onClose: () => void;
  onSave: (delta: number) => Promise<void>;
}) {
  const [operation, setOperation] = useState<'buy' | 'sell'>('buy');
  const [quotas, setQuotas] = useState('');
  const [saving, setSaving] = useState(false);
  const parsed = parseAmountInput(quotas);

  return (
    <BottomSheet open title={`Comprar ou vender ${name}`} onClose={onClose}>
      <form
        className="flex flex-col gap-5"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!(parsed > 0)) return;
          setSaving(true);
          try {
            await onSave(operation === 'buy' ? parsed : -parsed);
          } finally {
            setSaving(false);
          }
        }}
      >
        <div className="flex gap-2">
          {(
            [
              ['buy', 'Comprar'],
              ['sell', 'Vender'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setOperation(value)}
              className={`min-h-[44px] flex-1 rounded-lg border px-3 text-sm font-medium ${
                operation === value
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border text-foreground'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <label className="text-muted flex flex-col gap-1.5 text-sm font-medium">
          Quantidade de cotas
          <input
            type="text"
            inputMode="decimal"
            onFocus={selectOnFocus}
            value={quotas}
            onChange={(e) => setQuotas(e.target.value)}
            autoFocus
            placeholder="0"
            className={inputClass}
          />
        </label>

        <p className="text-muted text-sm">
          Você tem {formatQuotas(totalQuotas)} cotas. Depois desta operação:{' '}
          {formatQuotas(operation === 'buy' ? totalQuotas + parsed : totalQuotas - parsed)}.
        </p>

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

/**
 * Moving money between "fora das partes" and a parte, in both directions. "Separar" puts quotas of
 * the parte's investment in it and charges the category it feeds; "Retirar" is the same thing
 * backwards — the quotas go back out of the parte and the month receives an estorno, so it stops
 * showing an expense the person undid.
 */
function AllocateSheet({
  buckets,
  manyAssets,
  month,
  initialDirection = 'in',
  initialBucketId,
  onClose,
  onSave,
}: {
  buckets: (InvestmentBucketSummary & { price: number })[];
  manyAssets: boolean;
  month: string;
  initialDirection?: 'in' | 'out';
  initialBucketId?: string;
  onClose: () => void;
  onSave: (bucketId: string, amount: number, direction: 'in' | 'out') => Promise<void>;
}) {
  const [direction, setDirection] = useState<'in' | 'out'>(initialDirection);
  const [bucketId, setBucketId] = useState(
    initialBucketId && buckets.some((item) => item.id === initialBucketId) ? initialBucketId : (buckets[0]?.id ?? ''),
  );
  const [amount, setAmount] = useState('');
  const [saving, setSaving] = useState(false);
  const parsed = parseAmountInput(amount);
  const bucket = buckets.find((item) => item.id === bucketId);
  const price = bucket?.price ?? 0;
  const out = direction === 'out';
  // A parte só entrega o que tem, e o que ela tem são cotas.
  const tooMuch = out && !!bucket && parsed > bucket.value;

  return (
    <BottomSheet open title="Separar ou retirar" onClose={onClose}>
      <form
        className="flex flex-col gap-5"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!bucketId || !(parsed > 0) || tooMuch) return;
          setSaving(true);
          try {
            await onSave(bucketId, parsed, direction);
          } finally {
            setSaving(false);
          }
        }}
      >
        <div className="flex gap-2">
          {(
            [
              ['in', 'Separar'],
              ['out', 'Retirar'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setDirection(value)}
              className={`min-h-[44px] flex-1 rounded-lg border px-3 text-sm font-medium ${
                direction === value
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border text-foreground'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <AmountInput value={amount} onChange={setAmount} autoFocus />
        {out && bucket && bucket.value > 0 && (
          <button
            type="button"
            onClick={() => setAmount(amountToInputValue(bucket.value))}
            className="text-primary -mt-3 min-h-[36px] self-start text-sm font-semibold"
          >
            Retirar tudo ({formatBRL(bucket.value)})
          </button>
        )}

        <label className="text-muted flex flex-col gap-1.5 text-sm font-medium">
          Parte da reserva
          <select value={bucketId} onChange={(e) => setBucketId(e.target.value)} className={inputClass}>
            {buckets.map((item) => (
              <option key={item.id} value={item.id}>
                {manyAssets && item.assetName ? `${item.name} · ${item.assetName}` : item.name}
              </option>
            ))}
          </select>
          {bucket && (
            <span className="text-muted text-xs">
              Tem {formatBRL(bucket.value)} separados ({formatQuotas(bucket.quotas)} cotas de {bucket.assetName}).
            </span>
          )}
        </label>

        <p className="text-muted text-sm">
          {parsed > 0 && bucket ? `São ${formatQuotas(quotasForAmount(parsed, price))} cotas a ${formatBRL(price)}. ` : ''}
          {out
            ? `As cotas voltam para fora das partes; a devolução entra em ${formatMonthLabel(month)}.`
            : `Vira um gasto na categoria do orçamento, em ${formatMonthLabel(month)}.`}
        </p>

        {tooMuch && bucket && (
          <p className="bg-danger-bg text-danger rounded-lg px-3 py-2 text-sm">
            {bucket.name} só tem {formatBRL(bucket.value)} separados.
          </p>
        )}

        <button
          type="submit"
          disabled={saving || !(parsed > 0) || tooMuch}
          className="bg-primary text-primary-foreground min-h-[44px] rounded-lg px-4 py-2 font-semibold disabled:opacity-50"
        >
          {saving ? 'Salvando…' : 'Confirmar'}
        </button>
      </form>
    </BottomSheet>
  );
}

function BucketFormSheet({
  topics,
  assets,
  initial,
  onClose,
  onSave,
}: {
  topics: TopicConfig[];
  /** The investments in quotas, the only ones a parte can hold. */
  assets: AssetSummary[];
  initial?: InvestmentBucket;
  onClose: () => void;
  onSave: (bucket: InvestmentBucket) => Promise<void>;
}) {
  const activeTopics = topics.filter((t) => !t.archived).sort((a, b) => a.order - b.order);
  const [name, setName] = useState(initial?.name ?? '');
  const [topicId, setTopicId] = useState(initial?.topicId ?? activeTopics[0]?.id ?? '');
  const [assetId, setAssetId] = useState(initial?.assetId ?? assets[0]?.id ?? '');
  const [quotas, setQuotas] = useState(initial ? String(initial.quotas).replace('.', ',') : '0');
  const [saving, setSaving] = useState(false);
  const parsedQuotas = parseAmountInput(quotas);
  const asset = assets.find((item) => item.id === assetId);

  return (
    <BottomSheet open title={initial ? 'Editar parte da reserva' : 'Nova parte da reserva'} onClose={onClose}>
      <form
        className="flex flex-col gap-5"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!name.trim() || !topicId) return;
          setSaving(true);
          try {
            await onSave({
              id: initial?.id ?? createId(),
              name: name.trim(),
              topicId,
              ...(assetId ? { assetId } : {}),
              quotas: Math.max(0, parsedQuotas),
            });
          } finally {
            setSaving(false);
          }
        }}
      >
        <label className="text-muted flex flex-col gap-1.5 text-sm font-medium">
          Nome
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus={!initial}
            placeholder="Ex.: Viagem, Curso..."
            className={inputClass}
          />
        </label>

        <label className="text-muted flex flex-col gap-1.5 text-sm font-medium">
          Categoria do orçamento que ela alimenta
          <select value={topicId} onChange={(e) => setTopicId(e.target.value)} className={inputClass}>
            {activeTopics.map((topic) => (
              <option key={topic.id} value={topic.id}>
                {topic.name}
              </option>
            ))}
          </select>
          <span className="text-muted text-xs">Separar aqui lança o gasto na categoria do orçamento.</span>
        </label>

        {assets.length > 1 && (
          <label className="text-muted flex flex-col gap-1.5 text-sm font-medium">
            Em qual investimento
            <select value={assetId} onChange={(e) => setAssetId(e.target.value)} className={inputClass}>
              {assets.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            <span className="text-muted text-xs">Cada parte fica em um investimento só.</span>
          </label>
        )}

        <label className="text-muted flex flex-col gap-1.5 text-sm font-medium">
          Cotas nesta parte{asset ? ` (de ${asset.name})` : ''}
          <input
            type="text"
            inputMode="decimal"
            onFocus={selectOnFocus}
            value={quotas}
            onChange={(e) => setQuotas(e.target.value)}
            className={inputClass}
          />
        </label>

        <button
          type="submit"
          disabled={saving || !name.trim() || !topicId}
          className="bg-primary text-primary-foreground min-h-[44px] rounded-lg px-4 py-2 font-semibold disabled:opacity-50"
        >
          {saving ? 'Salvando…' : 'Salvar'}
        </button>
      </form>
    </BottomSheet>
  );
}
