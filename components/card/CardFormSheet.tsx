'use client';

import { useState } from 'react';
import { Info } from 'lucide-react';
import {
  amountToInputValue,
  billClosingDate,
  billDueDate,
  CARD_NOTIFY_BEFORE_OPTIONS,
  cardBillMonth,
  createId,
  formatDayMonth,
  formatMonthName,
  formatWeekdayDayMonth,
  parseAmountInput,
  todayISO,
  type CardDays,
  type CreditCard,
} from '@/lib/budget';
import { AmountField, selectOnFocus } from '@/components/ui/AmountInput';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Chip } from '@/components/ui/Chip';
import { Switch } from '@/components/ui/Switch';

const INPUT =
  'border-border bg-background text-foreground focus:ring-primary min-h-[44px] rounded-lg border px-3 py-2 text-base outline-none focus:ring-2';

export function notifyBeforeLabel(days: number): string {
  if (days === 0) return 'Só no dia';
  return days === 1 ? '1 dia antes' : `${days} dias antes`;
}

/** The days of a card's bills as its bank says them (the Bancos module), for "Usar". */
export interface BankCardDays {
  dueDay: number | null;
  closingDay: number | null;
}

/**
 * A registered card: the name, the day the bill is due, the day it closes (optional: "Não sei"),
 * the notice and, if wanted, the limit. With Bancos, the days the bank says, to use with a tap.
 */
export function CardFormSheet({
  initial,
  isFirst,
  order,
  bankDays,
  onClose,
  onSave,
  onDelete,
}: {
  initial?: CreditCard;
  isFirst: boolean;
  order: number;
  /** What the bank says of this card's days, when a bank card is tied to it. */
  bankDays?: BankCardDays | null;
  onClose: () => void;
  onSave: (card: CreditCard) => Promise<void>;
  onDelete?: () => Promise<void>;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [dueDay, setDueDay] = useState(String(initial?.dueDay ?? 10));
  const [closingDay, setClosingDay] = useState(initial?.closingDay ? String(initial.closingDay) : '');
  const [aboutClosing, setAboutClosing] = useState(false);
  // Only for a card without a closing day, which keeps the rule it had (a new card: "no mês seguinte").
  const dueMonth = initial?.dueMonth ?? 'next';
  const [notifyEnabled, setNotifyEnabled] = useState(initial?.notifyEnabled ?? true);
  const [notifyBeforeDays, setNotifyBeforeDays] = useState(initial?.notifyBeforeDays ?? 1);
  const [isDefault, setIsDefault] = useState(initial?.isDefault ?? isFirst);
  const [limit, setLimit] = useState(initial?.limit === undefined ? '' : amountToInputValue(initial.limit));
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const day = Number.parseInt(dueDay, 10);
  const closing = closingDay.trim() ? Number.parseInt(closingDay, 10) : undefined;
  const closingValid = closing === undefined || (closing >= 1 && closing <= 31);
  const preview =
    day >= 1 && day <= 31 && closingValid
      ? previewLine({ dueDay: day, dueMonth, ...(closing ? { closingDay: closing } : {}) }, todayISO())
      : null;
  const parsedLimit = parseAmountInput(limit);
  // "Usar" only when the bank says something these fields do not have yet.
  const suggestion =
    bankDays &&
    ((bankDays.dueDay !== null && bankDays.dueDay !== day) ||
      (bankDays.closingDay !== null && bankDays.closingDay !== closing))
      ? bankDays
      : null;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const problems: string[] = [];
    if (!name.trim()) problems.push('Dê um nome ao cartão (Nubank, Itaú...).');
    if (!(day >= 1 && day <= 31)) problems.push('O dia do vencimento vai de 1 a 31.');
    if (!closingValid) problems.push('O dia do fechamento vai de 1 a 31. Se não souber: Não sei.');
    if (limit.trim() && !(parsedLimit > 0)) problems.push('O limite deve ser maior que zero.');
    if (problems.length > 0) {
      setErrors(problems);
      return;
    }

    setSaving(true);
    try {
      await onSave({
        id: initial?.id ?? createId(),
        name: name.trim(),
        dueDay: day,
        dueMonth,
        ...(closing ? { closingDay: closing } : {}),
        notifyEnabled,
        notifyBeforeDays,
        isDefault,
        ...(parsedLimit > 0 ? { limit: parsedLimit } : {}),
        ...(initial?.color ? { color: initial.color } : {}),
        order: initial?.order ?? order,
      });
    } catch (err) {
      setErrors([err instanceof Error ? err.message : 'Não foi possível salvar. Tente de novo.']);
    } finally {
      setSaving(false);
    }
  }

  return (
    <BottomSheet open title={initial ? 'Editar cartão' : 'Novo cartão'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        <label className="text-muted flex flex-col gap-1.5 text-sm font-medium">
          Nome do cartão
          <input
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Ex.: Nubank, Itaú..."
            autoFocus
            className={INPUT}
          />
        </label>

        {suggestion && (
          <div className="bg-background flex items-center gap-3 rounded-xl px-3 py-2">
            <p className="text-muted min-w-0 flex-1 text-xs">
              No banco:{' '}
              {[
                suggestion.dueDay !== null ? `vence dia ${suggestion.dueDay}` : null,
                suggestion.closingDay !== null ? `fecha dia ${suggestion.closingDay}` : null,
              ]
                .filter(Boolean)
                .join(', ')}
              .
            </p>
            <button
              type="button"
              onClick={() => {
                if (suggestion.dueDay !== null) setDueDay(String(suggestion.dueDay));
                if (suggestion.closingDay !== null) setClosingDay(String(suggestion.closingDay));
              }}
              className="text-primary min-h-[40px] shrink-0 px-2 text-sm font-semibold"
            >
              Usar
            </button>
          </div>
        )}

        <div className="flex gap-3">
          <label className="text-muted flex flex-1 flex-col gap-1.5 text-sm font-medium">
            Vence no dia
            <input
              type="number"
              onFocus={selectOnFocus}
              inputMode="numeric"
              min={1}
              max={31}
              value={dueDay}
              onChange={(event) => setDueDay(event.target.value)}
              className={INPUT}
            />
          </label>
          <div className="flex flex-1 flex-col gap-1.5">
            <span className="text-muted flex items-center gap-1 text-sm font-medium">
              <label htmlFor="card-closing-day">Fecha no dia</label>
              <button
                type="button"
                onClick={() => setAboutClosing((open) => !open)}
                aria-expanded={aboutClosing}
                aria-label="O que é o dia do fechamento"
                className="text-muted -my-2 flex h-9 w-9 items-center justify-center rounded-full"
              >
                <Info aria-hidden className="h-4 w-4" />
              </button>
            </span>
            <div className="flex items-center gap-2">
              <input
                id="card-closing-day"
                type="number"
                onFocus={selectOnFocus}
                inputMode="numeric"
                min={1}
                max={31}
                value={closingDay}
                onChange={(event) => setClosingDay(event.target.value)}
                placeholder="—"
                className={`${INPUT} w-full min-w-0`}
              />
              <Chip label="Não sei" selected={!closingDay.trim()} onClick={() => setClosingDay('')} />
            </div>
          </div>
        </div>
        {aboutClosing && (
          <p className="bg-background text-muted -mt-3 rounded-xl px-3 py-2 text-xs">
            É o último dia de compras de cada fatura: o que você compra depois dele já vai para a fatura
            seguinte. O app do banco costuma mostrar o &ldquo;melhor dia de compra&rdquo;, que é o dia
            depois do fechamento. Se não souber, deixe &ldquo;Não sei&rdquo;: as compras de um mês vão
            para a fatura {dueMonth === 'same' ? 'que vence no mesmo mês' : 'que vence no mês seguinte'}.
          </p>
        )}
        {preview && <p className="text-muted -mt-3 text-xs">{preview}</p>}

        <label className="text-muted flex flex-col gap-1.5 text-sm font-medium">
          Limite
          <AmountField
            value={limit}
            onChange={setLimit}
            placeholder="R$ 0,00"
            className={`${INPUT} w-40`}
          />
          <span className="text-muted text-xs">Deixe em branco se não quiser acompanhar.</span>
        </label>

        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-foreground text-sm font-medium">Avisar do vencimento</p>
            <p className="text-muted text-xs">Uma notificação no celular quando a fatura estiver perto.</p>
          </div>
          <Switch checked={notifyEnabled} label="Avisar do vencimento" onChange={setNotifyEnabled} />
        </div>

        {notifyEnabled && (
          <div>
            <p className="text-muted mb-2 text-sm font-medium">Avisar</p>
            <div className="flex flex-wrap gap-2">
              {CARD_NOTIFY_BEFORE_OPTIONS.map((days) => (
                <Chip
                  key={days}
                  label={notifyBeforeLabel(days)}
                  selected={notifyBeforeDays === days}
                  onClick={() => setNotifyBeforeDays(days)}
                />
              ))}
            </div>
          </div>
        )}

        {!isFirst && (
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-foreground text-sm font-medium">Cartão padrão</p>
              <p className="text-muted text-xs">O que já vem escolhido ao lançar uma compra no cartão.</p>
            </div>
            <Switch checked={isDefault} label="Cartão padrão" onChange={setIsDefault} />
          </div>
        )}

        {errors.length > 0 && (
          <ul className="bg-danger-bg text-danger rounded-lg px-3 py-2 text-sm">
            {errors.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        )}

        <div className="flex gap-3 pt-1">
          {onDelete && (
            <button
              type="button"
              onClick={() => void onDelete()}
              className="border-danger text-danger min-h-[44px] rounded-lg border px-4 py-2 font-semibold"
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

/**
 * Where a purchase made today goes: "Compras de hoje vão para a fatura de dezembro: fecha 23/12,
 * vence seg, 30/12." Without the closing day, the rule the card keeps.
 */
function previewLine(card: CardDays, today: string): string {
  const month = cardBillMonth(card, today);
  const due = formatWeekdayDayMonth(billDueDate(card, month));
  const bill = `a fatura de ${formatMonthName(month).toLowerCase()}`;
  if (!card.closingDay) return `Compras deste mês vão para ${bill}, que vence ${due}.`;
  return `Compras de hoje vão para ${bill}: fecha ${formatDayMonth(billClosingDate(card, month))}, vence ${due}.`;
}
