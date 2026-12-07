import type { BillLine } from '@/lib/budget';
import { apiRoute } from '@/lib/server/http';
import { monthKeySchema } from '@/lib/server/validation';

type Params = { month: string };

/**
 * Everything on the bills due in `month` (each card's, and "Não informado" by the month of its
 * purchases): the purchases, wherever they are in the budget, and the charges with no line yet.
 */
export const GET = apiRoute<Params>(async ({ params, wallet }): Promise<BillLine[]> => {
  return wallet.getBillLines(monthKeySchema.parse(params.month));
});
