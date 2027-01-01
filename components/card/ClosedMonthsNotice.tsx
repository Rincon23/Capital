'use client';

import { useEffect, useState } from 'react';
import { currentMonthKey, type Month } from '@/lib/budget';
import { reopeningEffects, reopeningEffectText, reopeningText } from '@/lib/storage/reopenMonths';
import { ApiRequestError } from '@/lib/storage/apiClient';

/**
 * Why an entry could not be saved: one of its months is closed. The way through is right here, with
 * the form still open and everything typed in it: the months are opened, the entry goes in and they
 * are closed again as they were (`useReopenMonths`). It says first which month is being changed, that
 * it opens and closes, and whether the month its leftovers went to changes with it.
 */
export function ClosedMonthsNotice({
  months,
  action = 'salvar',
  busy = false,
  onReopen,
}: {
  months: Month[];
  /** What is done while they are open. */
  action?: 'salvar' | 'excluir';
  busy?: boolean;
  onReopen: () => void;
}) {
  const key = months.join(',');
  const [effect, setEffect] = useState<{ key: string; text: string } | null>(null);
  useEffect(() => {
    let current = true;
    reopeningEffects(key.split(','), currentMonthKey())
      .then((effects) => {
        if (current) setEffect({ key, text: reopeningEffectText(effects) });
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [key]);
  return (
    <div role="alert" className="bg-warning-bg text-warning flex flex-col gap-2 rounded-lg px-3 py-3 text-sm">
      <p>{reopeningText(months, action)}</p>
      {effect?.key === key && <p>{effect.text}</p>}
      <button
        type="button"
        onClick={onReopen}
        disabled={busy}
        className="border-warning min-h-[44px] rounded-lg border px-3 py-2 font-semibold disabled:opacity-50"
      >
        {busy ? 'Um instante…' : `Abrir, ${action} e fechar de novo`}
      </button>
    </div>
  );
}

/** The closed months the server named, when they were the reason a write was refused. */
export function closedMonthsOf(err: unknown): Month[] | null {
  if (!(err instanceof ApiRequestError)) return null;
  if (err.code !== 'INSTALLMENT_MONTH_CLOSED' && err.code !== 'MONTH_CLOSED') return null;
  const months = err.details?.months;
  return Array.isArray(months) && months.length > 0 && months.every((item) => typeof item === 'string')
    ? (months as Month[])
    : null;
}

/** Both lists, in order, each month once: a second refusal may name another month. */
export function joinMonths(a: Month[], b: Month[]): Month[] {
  return [...new Set([...a, ...b])].sort();
}
