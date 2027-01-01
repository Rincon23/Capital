import { requireBanksAccess } from '@/lib/server/banks/access';
import { registerConnection } from '@/lib/server/banks/service';
import { apiRoute, HttpError, readJson } from '@/lib/server/http';
import { allowAttempt } from '@/lib/server/rateLimit';
import { bankArrivedSchema } from '@/lib/server/validation';

/** The bank Pluggy's window created: checked with Pluggy, then followed like any other. */
export const POST = apiRoute(async ({ request, banks, access, userId }) => {
  requireBanksAccess(await access());
  if (!allowAttempt(`banks-arrived:${userId}`, 30, 10 * 60_000)) {
    throw new HttpError(429, 'RATE_LIMITED', 'Muitas tentativas seguidas. Espere alguns minutos.');
  }
  const { itemId, replaces } = await readJson(request, bankArrivedSchema);
  await registerConnection(banks, userId, itemId, replaces ?? null);
});
