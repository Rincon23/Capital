'use client';

import { useState } from 'react';
import { ChevronRight, Landmark, Plus, Wallet } from 'lucide-react';
import {
  amountToInputValue,
  createId,
  formatBRL,
  formatDayMonth,
  parseAmountInput,
  type ReservePlaceSummary,
} from '@/lib/budget';
import { formatAgo, type BankReserve, type ReserveSource } from '@/lib/banks';
import { isModuleOn, mayUseModule } from '@/lib/modules';
import { banksRepository, walletRepository } from '@/lib/storage';
import { toStorageErrorMessage } from '@/lib/storage/errors';
import { useAuth } from '@/components/providers/AuthProvider';
import { useSettings } from '@/components/providers/SettingsProvider';
import { AmountInput } from '@/components/ui/AmountInput';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Chip } from '@/components/ui/Chip';
import { useConfirm } from '@/components/ui/ConfirmSheet';
import { useToast } from '@/components/ui/Toast';
import { useWallet } from '@/components/wallet/WalletProvider';

/** "07/12", from an ISO timestamp, in Brasília's calendar. */
function dayOf(iso: string): string {
  return formatDayMonth(new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }));
}

/** Where a place's value came from, in one short line. */
function placeLine(place: ReservePlaceSummary, now: number): { text: string; warning: boolean } {
  if (place.source === 'bank') {
    if (place.bankGone) {
      return {
        text: `Banco desconectado · último valor${place.valueAt ? ` de ${dayOf(place.valueAt)}` : ''}`,
        warning: true,
      };
    }
    return {
      text: `${place.bankName ?? 'Banco'}${place.valueAt ? ` · atualizado ${formatAgo(place.valueAt, now)}` : ''}`,
      warning: false,
    };
  }
  if (place.value === null) return { text: 'Valor não informado', warning: false };
  return { text: place.valueAt ? `Digitado em ${dayOf(place.valueAt)}` : 'Digitado', warning: false };
}

/**
 * "Onde está a sua reserva", on the Emergência tab: every place the emergency money is kept (an
 * account, a "Caixinha", cash at home), typed or following a bank, and the Reserva investida's part
 * in no parte. Nothing comes marked, and nothing counts twice: a bank's investment that is already
 * in the Reserva investida is not offered here.
 */
export function ReservePlaces({
  places,
  investedFree,
  hasInvestments,
  total,
  onShowInvested,
  onAddInvestment,
}: {
  places: ReservePlaceSummary[];
  /** The Reserva investida's value in no parte. */
  investedFree: number;
  hasInvestments: boolean;
  /** Everything above, summed. */
  total: number;
  onShowInvested: () => void;
  onAddInvestment: () => void;
}) {
  const { settings } = useSettings();
  const { user } = useAuth();
  const banksOn = isModuleOn(settings, 'banks') && mayUseModule(user, 'banks');
  const [now] = useState(() => Date.now());
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<ReservePlaceSummary | 'new' | null>(null);
  const [fromBank, setFromBank] = useState(false);
  const empty = places.length === 0 && !hasInvestments;

  return (
    <section
      data-tour="caixa-reserva"
      className="border-border bg-card mx-4 flex flex-col gap-3 rounded-xl border p-4 shadow-sm"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-foreground font-semibold">Onde está a sua reserva</h2>
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="text-primary flex min-h-[40px] items-center gap-1 text-sm font-semibold"
        >
          <Plus aria-hidden className="h-4 w-4" />
          Adicionar
        </button>
      </div>

      {empty ? (
        <p className="text-muted text-sm">
          Diga onde fica o dinheiro da reserva: uma conta, uma caixinha, um investimento.
        </p>
      ) : (
        <ul className="flex flex-col">
          {places.map((place) => {
            const line = placeLine(place, now);
            return (
              <li key={place.id}>
                <button
                  type="button"
                  onClick={() => setEditing(place)}
                  className="border-border flex min-h-[52px] w-full items-center gap-3 border-b py-2 text-left"
                >
                  {place.source === 'bank' ? (
                    <Landmark aria-hidden className="text-muted h-5 w-5 shrink-0" />
                  ) : (
                    <Wallet aria-hidden className="text-muted h-5 w-5 shrink-0" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="text-foreground block truncate text-sm font-medium">{place.name}</span>
                    <span className={`block truncate text-xs ${line.warning ? 'text-warning' : 'text-muted'}`}>
                      {line.text}
                    </span>
                  </span>
                  <span className="text-foreground shrink-0 text-sm font-semibold tabular-nums">
                    {place.value === null ? '—' : formatBRL(place.value)}
                  </span>
                </button>
              </li>
            );
          })}
          {hasInvestments && (
            <li>
              <button
                type="button"
                onClick={onShowInvested}
                className="border-border flex min-h-[52px] w-full items-center gap-3 border-b py-2 text-left"
              >
                <ChevronRight aria-hidden className="text-muted h-5 w-5 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="text-foreground block truncate text-sm font-medium">Reserva investida</span>
                  <span className="text-muted block truncate text-xs">Só o que está fora das partes</span>
                </span>
                <span className="text-foreground shrink-0 text-sm font-semibold tabular-nums">
                  {formatBRL(investedFree)}
                </span>
              </button>
            </li>
          )}
          <li className="flex items-center justify-between gap-2 pt-2 text-sm">
            <span className="text-muted">Total guardado</span>
            <span className="text-foreground text-base font-semibold tabular-nums">{formatBRL(total)}</span>
          </li>
        </ul>
      )}

      {adding && (
        <BottomSheet open title="Adicionar à reserva" onClose={() => setAdding(false)}>
          <div className="flex flex-col gap-2">
            <AddOption
              title="Conta ou dinheiro guardado"
              detail="Você digita o nome e quanto tem."
              onClick={() => {
                setAdding(false);
                setFromBank(false);
                setEditing('new');
              }}
            />
            {banksOn && (
              <AddOption
                title="Do banco"
                detail="Escolha uma conta conectada: o valor se atualiza sozinho."
                onClick={() => {
                  setAdding(false);
                  setFromBank(true);
                  setEditing('new');
                }}
              />
            )}
            <AddOption
              title="Investimento em cotas"
              detail="AUPO11, um fundo… Fica na aba Investida."
              onClick={() => {
                setAdding(false);
                onAddInvestment();
              }}
            />
          </div>
        </BottomSheet>
      )}

      {editing === 'new' && fromBank && <BankPlaceSheet onClose={() => setEditing(null)} />}
      {editing !== null && !(editing === 'new' && fromBank) && (
        <PlaceSheet place={editing === 'new' ? null : editing} now={now} onClose={() => setEditing(null)} />
      )}
    </section>
  );
}

function AddOption({ title, detail, onClick }: { title: string; detail: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="border-border hover:bg-background flex min-h-[56px] items-center gap-3 rounded-lg border px-4 py-3 text-left"
    >
      <span className="min-w-0 flex-1">
        <span className="text-foreground block font-medium">{title}</span>
        <span className="text-muted block text-sm">{detail}</span>
      </span>
      <ChevronRight aria-hidden className="text-muted h-5 w-5 shrink-0" />
    </button>
  );
}

/** A typed place (new or edited), or a place following a bank (only its name changes). */
function PlaceSheet({
  place,
  now,
  onClose,
}: {
  place: ReservePlaceSummary | null;
  now: number;
  onClose: () => void;
}) {
  const { run } = useWallet();
  const { showToast } = useToast();
  const confirm = useConfirm();
  const fromBank = place?.source === 'bank';
  const [name, setName] = useState(place?.name ?? '');
  const [amount, setAmount] = useState(place?.amount != null ? amountToInputValue(place.amount) : '');
  const [notInformed, setNotInformed] = useState(!!place && place.amount === null && !fromBank);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDelete() {
    if (!place) return;
    const confirmed = await confirm({
      title: 'Tirar da reserva',
      message: `"${place.name}" sai da lista e deixa de contar na reserva.`,
      confirmLabel: 'Tirar',
      cancelLabel: 'Manter',
      destructive: true,
    });
    if (!confirmed) return;
    setSaving(true);
    try {
      await run(() => walletRepository.deletePlace(place.id));
      showToast('Saiu da reserva.');
      onClose();
    } catch (err) {
      setError(toStorageErrorMessage(err, 'Não foi possível tirar. Tente de novo.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <BottomSheet open title={place ? 'Editar lugar da reserva' : 'Conta ou dinheiro guardado'} onClose={onClose}>
      <form
        className="flex flex-col gap-5"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!name.trim()) return;
          setSaving(true);
          setError(null);
          try {
            await run(() =>
              walletRepository.savePlace({
                id: place?.id ?? createId(),
                name: name.trim(),
                amount: fromBank ? place?.amount ?? null : notInformed ? null : parseAmountInput(amount),
                ...(place?.bankAccountId ? { bankAccountId: place.bankAccountId } : {}),
                ...(place?.bankInvestmentId ? { bankInvestmentId: place.bankInvestmentId } : {}),
              }),
            );
            showToast(place ? 'Alterações salvas.' : 'Adicionado à reserva.');
            onClose();
          } catch (err) {
            setError(toStorageErrorMessage(err, 'Não foi possível salvar. Tente de novo.'));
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
            onChange={(event) => setName(event.target.value)}
            autoFocus={!place}
            maxLength={80}
            placeholder="Ex.: Nubank – Caixinha, dinheiro em casa"
            className="border-border bg-background text-foreground focus:ring-primary min-h-[44px] rounded-lg border px-3 py-2 text-base outline-none focus:ring-2"
          />
        </label>

        {fromBank && place ? (
          <div className="bg-background flex flex-col gap-1 rounded-lg px-3 py-2">
            <p className="text-foreground text-base font-semibold tabular-nums">
              {place.value === null ? '—' : formatBRL(place.value)}
            </p>
            <p className={`text-xs ${placeLine(place, now).warning ? 'text-warning' : 'text-muted'}`}>
              {placeLine(place, now).text}. O valor vem do banco.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {!notInformed && <AmountInput value={amount} onChange={setAmount} label="Quanto tem" />}
            <div className="flex flex-wrap gap-2">
              <Chip label="Informar o valor" selected={!notInformed} onClick={() => setNotInformed(false)} />
              <Chip label="Não informar" selected={notInformed} onClick={() => setNotInformed(true)} />
            </div>
          </div>
        )}

        {error && <p className="bg-danger-bg text-danger rounded-lg px-3 py-2 text-sm">{error}</p>}

        <div className="flex gap-3 pt-1">
          {place && (
            <button
              type="button"
              onClick={() => void handleDelete()}
              disabled={saving}
              className="border-danger text-danger min-h-[44px] rounded-lg border px-4 py-2 font-semibold disabled:opacity-50"
            >
              Tirar
            </button>
          )}
          <button
            type="submit"
            disabled={saving || !name.trim()}
            className="bg-primary text-primary-foreground min-h-[44px] flex-1 rounded-lg px-4 py-2 font-semibold disabled:opacity-50"
          >
            {saving ? 'Salvando…' : 'Salvar'}
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}

/** What a bank sent that is not in the reserve yet (accounts, and investments in no other place). */
export function freeBankSources(reserve: BankReserve, kinds: ReserveSource['kind'][]) {
  return reserve.banks
    .map((bank) => ({
      ...bank,
      sources: bank.sources.filter(
        (source) =>
          kinds.includes(source.kind) &&
          !source.marked &&
          !source.invested &&
          (source.kind === 'account' || (source.balance !== null && source.balance > 0)),
      ),
    }))
    .filter((bank) => bank.sources.length > 0);
}

/** "Do banco": one account or investment a bank sent becomes a place that follows its balance. */
function BankPlaceSheet({ onClose }: { onClose: () => void }) {
  const { run } = useWallet();
  const { showToast } = useToast();
  const [reserve, setReserve] = useState<BankReserve | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [requested, setRequested] = useState(false);
  const [saving, setSaving] = useState(false);

  if (!requested) {
    setRequested(true);
    banksRepository
      .getReserve()
      .then(setReserve)
      .catch((err) => setFailed(toStorageErrorMessage(err, 'Não foi possível ler os bancos agora.')));
  }

  async function choose(source: ReserveSource) {
    setSaving(true);
    try {
      await run(() =>
        walletRepository.savePlace({
          id: createId(),
          name: source.name,
          amount: source.balance,
          ...(source.kind === 'account' ? { bankAccountId: source.id } : { bankInvestmentId: source.id }),
        }),
      );
      showToast('Adicionado à reserva: o valor vem do banco.');
      onClose();
    } catch (err) {
      showToast(toStorageErrorMessage(err, 'Não foi possível adicionar. Tente de novo.'), 'error');
    } finally {
      setSaving(false);
    }
  }

  const banks = reserve ? freeBankSources(reserve, ['account', 'investment']) : [];

  return (
    <BottomSheet open title="Do banco" onClose={onClose}>
      <div className="flex flex-col gap-4">
        {failed && <p className="bg-danger-bg text-danger rounded-lg px-3 py-2 text-sm">{failed}</p>}
        {!reserve && !failed && <p className="text-muted text-sm">Carregando…</p>}
        {reserve && banks.length === 0 && (
          <p className="text-muted text-sm">
            Nenhuma conta nova para adicionar. Conecte um banco em Bancos, ou o que ele trouxe já está na reserva.
          </p>
        )}
        {banks.map((bank) => (
          <div key={bank.itemId} className="flex min-w-0 flex-col gap-1">
            <p className="text-foreground text-sm font-semibold">{bank.name}</p>
            {bank.sources.map((source) => (
              <button
                key={source.id}
                type="button"
                disabled={saving}
                onClick={() => void choose(source)}
                className="border-border hover:bg-background flex min-h-[52px] w-full items-center gap-3 rounded-lg border px-3 py-2 text-left disabled:opacity-50"
              >
                <span className="min-w-0 flex-1">
                  <span className="text-foreground block truncate text-sm">{source.name}</span>
                  <span className="text-muted block text-xs">{source.detail}</span>
                </span>
                {source.balance !== null && (
                  <span className="text-foreground shrink-0 text-sm tabular-nums">{formatBRL(source.balance)}</span>
                )}
              </button>
            ))}
          </div>
        ))}
      </div>
    </BottomSheet>
  );
}
