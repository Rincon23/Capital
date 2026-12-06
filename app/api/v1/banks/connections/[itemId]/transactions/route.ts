import type { BankDataTransactions } from '@/lib/banks';
import { zonedToday } from '@/lib/reminders/time';
import { requireBanksAccess } from '@/lib/server/banks/access';
import { apiRoute } from '@/lib/server/http';
import { monthKeySchema } from '@/lib/server/validation';

type Params = { itemId: string };

/** Every transaction one bank sent in a month (`?month=YYYY-MM`; none: this month), read-only. */
export const GET = apiRoute<Params>(async ({ request, params, banks, access }): Promise<BankDataTransactions> => {
  requireBanksAccess(await access());
  const asked = request.nextUrl.searchParams.get('month');
  const month = asked ? monthKeySchema.parse(asked) : zonedToday().slice(0, 7);
  return banks.bankDataTransactions(params.itemId, month);
});
