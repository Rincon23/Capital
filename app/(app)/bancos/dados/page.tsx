'use client';

import { Suspense } from 'react';
import { BankDataScreen } from '@/components/screens/BankDataScreen';

export default function Page() {
  // The screen reads the bank, its tab and month from the address ("?banco=…&aba=transacoes&mes=2026-09").
  return (
    <Suspense>
      <BankDataScreen />
    </Suspense>
  );
}
