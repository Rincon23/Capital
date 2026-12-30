'use client';

import { useState } from 'react';
import { AmountInput } from '@/components/ui/AmountInput';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { formatBRL, parseAmountInput, round2, type Expense } from '@/lib/budget';

/**
 * "Recebi parte" of a "Reembolso": how much came back (cash or Pix). That part goes to "Já me
 * pagaram", and the rest stays in "Ainda devem".
 */
export function ReceivePartSheet({
  expense,
  onClose,
  onSave,
}: {
  expense: Expense;
  onClose: () => void;
  onSave: (amount: number) => Promise<void>;
}) {
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const amount = parseAmountInput(value);
  const rest = round2(expense.amount - amount);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!(amount > 0)) return setError('Informe quanto você recebeu.');
    if (rest < 0) return setError(`É mais que os ${formatBRL(expense.amount)} que faltam.`);
    setSaving(true);
    try {
      await onSave(amount);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar. Tente de novo.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <BottomSheet open title="Quanto você já recebeu?" onClose={onClose}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="bg-background flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm">
          <span className="text-foreground min-w-0 truncate font-medium">{expense.description}</span>
          <span className="text-foreground shrink-0 font-semibold tabular-nums">{formatBRL(expense.amount)}</span>
        </div>
        <AmountInput
          value={value}
          onChange={(next) => {
            setValue(next);
            setError(null);
          }}
          autoFocus
        />
        {amount > 0 && rest >= 0 && (
          <p className="text-muted text-center text-sm">
            {rest === 0 ? 'Tudo recebido.' : `Ainda faltam ${formatBRL(rest)}.`}
          </p>
        )}
        {error && <p className="bg-danger-bg text-danger rounded-lg px-3 py-2 text-sm">{error}</p>}
        <button
          type="submit"
          disabled={saving}
          className="bg-primary text-primary-foreground min-h-[44px] rounded-lg px-4 py-2 font-semibold disabled:opacity-50"
        >
          {saving ? 'Salvando…' : 'Salvar'}
        </button>
      </form>
    </BottomSheet>
  );
}
