import { shiftMonth } from './date';
import type { Income, Month } from './types';

/**
 * "Repete todo mês": an income that comes back by itself. Nothing but the income is stored — each
 * month keeps its own copy, tied to the others by `repeatId`, and a new month is born with a copy
 * of what the month before it repeats. So changing the salary in March changes April on, and never
 * what was already received.
 */

const monthsBetween = (from: Month, to: Month): number => {
  const [fromYear, fromMonth] = from.split('-').map(Number);
  const [toYear, toMonth] = to.split('-').map(Number);
  return (toYear - fromYear) * 12 + (toMonth - fromMonth);
};

/** `date` some months later, on the same day, or the last one of a shorter month. */
function shiftDate(date: string, months: number): string {
  const month = shiftMonth(date.slice(0, 7), months);
  const [year, monthNum] = month.split('-').map(Number);
  const last = new Date(Date.UTC(year, monthNum, 0)).getUTCDate();
  return `${month}-${String(Math.min(Number(date.slice(8, 10)), last)).padStart(2, '0')}`;
}

/**
 * The copy of a repeating income in another month. Its id comes from the series and the month: a
 * month only being looked at and the same month once it exists show the very same income.
 */
export function repeatedIncome(income: Income & { repeatId: string }, from: Month, to: Month): Income {
  const copy: Income = {
    id: `${income.repeatId}:${to}`,
    source: income.source,
    amount: income.amount,
    repeatId: income.repeatId,
  };
  if (income.date) copy.date = shiftDate(income.date, monthsBetween(from, to));
  if (income.topicId) copy.topicId = income.topicId;
  if (income.tagIds && income.tagIds.length > 0) copy.tagIds = income.tagIds;
  return copy;
}

/** Whether an income repeats every month. */
export function repeats(income: Income): income is Income & { repeatId: string } {
  return Boolean(income.repeatId);
}

/** What the month `to` starts with: a copy of each income that `from` repeats, once per series. */
export function repeatedIncomes(incomes: Income[], from: Month, to: Month): Income[] {
  const series = new Map(incomes.filter(repeats).map((income) => [income.repeatId, income]));
  return [...series.values()].map((income) => repeatedIncome(income, from, to));
}
