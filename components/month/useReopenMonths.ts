'use client';

import { useCallback } from 'react';
import { formatMonthLabel, type Month } from '@/lib/budget';
import { withMonthsOpen } from '@/lib/storage/reopenMonths';
import { useOptionalToast } from '@/components/ui/Toast';

/**
 * Saves something with its closed months opened just for it (none: simply saves). In the rare case
 * one could not be closed again the entry is saved all the same, and the person is told.
 */
export function useReopenMonths() {
  const toast = useOptionalToast();
  return useCallback(
    async (months: Month[], run: () => Promise<void>): Promise<void> => {
      if (months.length === 0) return run();
      const leftOpen = await withMonthsOpen(months, run);
      if (leftOpen.length > 0) {
        toast?.showToast(`${leftOpen.map(formatMonthLabel).join(', ')} ficou aberto. Feche de novo em Categorias.`, 'error');
      }
    },
    [toast],
  );
}
