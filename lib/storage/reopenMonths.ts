import { formatMonthName, shiftMonth } from '../budget/date';
import type { Month } from '../budget/types';
import { budgetRepository } from './index';

/** Dispatched on `window` once the months are closed again: what was read meanwhile saw them open. */
export const MONTHS_CLOSED_AGAIN_EVENT = 'capital:months-closed-again';

/**
 * Runs `run` with the closed months among `months` open, and closes them again as they were — with
 * the same answer about the leftovers — whether it worked or not. An error of `run` is thrown after
 * that. Returns the months that could not be closed again (the connection dropped in between).
 */
export async function withMonthsOpen(months: Month[], run: () => Promise<void>): Promise<Month[]> {
  const closed: { month: Month; dropLeftovers: boolean }[] = [];
  for (const month of [...new Set(months)].sort()) {
    const data = await budgetRepository.peekMonth(month);
    if (data.closed) closed.push({ month, dropLeftovers: data.leftoversDropped === true });
  }

  const reopened: typeof closed = [];
  const leftOpen: Month[] = [];
  try {
    for (const item of closed) {
      await budgetRepository.reopenMonth(item.month);
      reopened.push(item);
    }
    await run();
  } finally {
    for (const { month, dropLeftovers } of reopened) {
      const close = () => budgetRepository.closeMonth(month, false, dropLeftovers);
      await close()
        .catch(close)
        .catch(() => leftOpen.push(month));
    }
    window.dispatchEvent(new Event(MONTHS_CLOSED_AGAIN_EVENT));
  }
  return leftOpen;
}

/** What opening `months` for one entry does, to be said before the person agrees. */
export interface ReopeningEffect {
  month: Month;
  /** The open month its leftovers were brought to, which changes with the entry; null: none. */
  reaches: Month | null;
}

/**
 * Follows the leftovers of each closed month: brought to the next one, and on through it while it is
 * closed too, up to the month in use now.
 */
export async function reopeningEffects(months: Month[], today: Month): Promise<ReopeningEffect[]> {
  const effects: ReopeningEffect[] = [];
  for (const month of months) {
    let reaches: Month | null = null;
    for (let current = month; current < today; ) {
      const data = await budgetRepository.peekMonth(current);
      if (!data.closed) break;
      if (data.leftoversDropped) {
        reaches = null;
        break;
      }
      current = shiftMonth(current, 1);
      reaches = current;
    }
    effects.push({ month, reaches });
  }
  return effects;
}

/** "dezembro de 2026" */
const named = (month: Month) => `${formatMonthName(month).toLowerCase()} de ${month.slice(0, 4)}`;
const listed = (months: Month[]) => {
  const names = months.map(named);
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} e ${names.at(-1)}`;
};

/** "Você está mexendo em dezembro de 2026, que está fechado." and what happens next. */
export function reopeningText(months: Month[], action: 'salvar' | 'excluir' = 'salvar'): string {
  const one = months.length === 1;
  const verb = action === 'salvar' ? 'salva' : 'exclui';
  return `Você está mexendo em ${listed(months)}, que ${one ? 'está fechado' : 'estão fechados'}. O app abre ${
    one ? 'o mês' : 'os meses'
  }, ${verb} e fecha de novo.`;
}

/** What happens to the month the leftovers went to, or that nothing does. */
export function reopeningEffectText(effects: ReopeningEffect[]): string {
  const moved = effects.filter((effect) => effect.reaches !== null);
  if (moved.length === 0) return 'O mês atual não muda: a sobra não foi levada para ele.';
  const targets = [...new Set(moved.map((effect) => effect.reaches!))];
  return `A sobra de ${listed(moved.map((effect) => effect.month))} foi levada para ${listed(targets)}: ela é refeita, e ${
    targets.length === 1 ? 'esse mês muda' : 'esses meses mudam'
  } também.`;
}
