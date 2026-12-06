import type { BankData } from '@/lib/banks';
import { requireBanksAccess } from '@/lib/server/banks/access';
import { apiRoute } from '@/lib/server/http';

type Params = { itemId: string };

/**
 * "Ver tudo do banco": everything one bank sent through Pluggy — balances, limits, closed bills
 * and investments included. Only this screen gets them; the month's check never does.
 */
export const GET = apiRoute<Params>(async ({ params, banks, access }): Promise<BankData> => {
  requireBanksAccess(await access());
  return banks.bankData(params.itemId);
});
