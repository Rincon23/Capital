import { banksRepository } from '@/lib/storage';

/**
 * The bank being authorized again, remembered across the trip to the bank's page (on some phones it
 * comes back on another tab, to /bancos). Only for as long as Pluggy's token lasts.
 */
const REPLACES_KEY = 'capital:bancos:trocando';
const REPLACES_TTL_MS = 30 * 60_000;

export function bringBankHref(replaces?: string): string {
  return replaces ? `/bancos/trazer?troca=${encodeURIComponent(replaces)}` : '/bancos/trazer';
}

/** Called when the window opens: with a bank to replace, or null to forget an older one. */
export function rememberReplaces(itemId: string | null): void {
  try {
    if (itemId) localStorage.setItem(REPLACES_KEY, JSON.stringify({ itemId, at: Date.now() }));
    else localStorage.removeItem(REPLACES_KEY);
  } catch {
    // Without storage the old bank stays, for the person to remove.
  }
}

function rememberedReplaces(): string | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(REPLACES_KEY) ?? 'null') as { itemId?: string; at?: number } | null;
    return saved?.itemId && Date.now() - (saved.at ?? 0) < REPLACES_TTL_MS ? saved.itemId : undefined;
  } catch {
    return undefined;
  }
}

/** Tells the Capital about the bank Pluggy's window created. Calling it again changes nothing. */
export function registerBank(itemId: string): Promise<void> {
  return banksRepository.arrived(itemId, rememberedReplaces());
}
