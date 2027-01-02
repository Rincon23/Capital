'use client';

import { History } from 'lucide-react';

/** "Usar “Pão”": under an empty description, the name given before to the same shop, one tap away. */
export function UsedNameChip({ name, onUse }: { name?: string | null; onUse: (name: string) => void }) {
  if (!name) return null;
  return (
    <button
      type="button"
      onClick={() => onUse(name)}
      className="border-primary/40 bg-primary/10 text-primary flex min-h-[44px] max-w-full items-center gap-2 self-start rounded-full border px-4 text-sm font-semibold"
    >
      <History aria-hidden className="h-4 w-4 shrink-0" />
      <span className="truncate">Usar “{name}”</span>
    </button>
  );
}
