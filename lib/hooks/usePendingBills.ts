'use client';

import { useEffect, useState } from 'react';
import { currentMonthKey, recurringChecklist, type CreditCard, type Month, type RecurringStatus } from '@/lib/budget';
import { walletRepository } from '@/lib/storage';

export interface PendingBills {
  /** The bills of "Contas do mês" not launched yet this month. */
  pending: RecurringStatus[];
  /** What they add up to, as "Contas do mês" says it. */
  total: number;
  /** Whether any bill is registered at all. */
  any: boolean;
  today: string;
  cards: CreditCard[];
}

/**
 * What "Contas do mês" still has to launch, for the screens of a month (they have no
 * `WalletProvider`). Only today's month has it: a month already over is not waiting for bills.
 * `version` reads it again (pass the month's data, so a bill just launched leaves). A failed read
 * only leaves the information out.
 */
export function usePendingBills(month: Month, enabled: boolean, version?: unknown): PendingBills | null {
  const [found, setFound] = useState<(PendingBills & { month: Month }) | null>(null);
  const wanted = enabled && month === currentMonthKey();

  useEffect(() => {
    if (!wanted) return;
    let stale = false;
    walletRepository
      .getSnapshot()
      .then((snapshot) => {
        if (stale) return;
        const { recurring, recurringLaunches, today, cards } = snapshot;
        const { pending, pendingTotal } = recurringChecklist(recurring, recurringLaunches, month, today);
        setFound({ month, pending, total: pendingTotal, any: recurring.length > 0, today, cards });
      })
      .catch(() => undefined);
    return () => {
      stale = true;
    };
  }, [wanted, month, version]);

  return wanted && found?.month === month ? found : null;
}
