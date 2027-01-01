import { requireBanksAccess } from '@/lib/server/banks/access';
import { startConnection } from '@/lib/server/banks/service';
import { apiRoute, HttpError, readJson } from '@/lib/server/http';
import { allowAttempt } from '@/lib/server/rateLimit';
import { bankConnectSchema } from '@/lib/server/validation';

/** Step 4, "Trazer um banco": answers the token that opens Pluggy's window. */
export const POST = apiRoute(async ({ request, banks, access, userId }) => {
  requireBanksAccess(await access());
  if (!allowAttempt(`banks-connect:${userId}`, 10, 10 * 60_000)) {
    throw new HttpError(429, 'RATE_LIMITED', 'Muitas tentativas seguidas. Espere alguns minutos.');
  }
  const { replaces } = await readJson(request, bankConnectSchema);
  return startConnection(banks, userId, fetch, replaces ?? null);
});
