import { apiRoute, readJson } from '@/lib/server/http';
import { tradeQuotasSchema } from '@/lib/server/validation';

/** From before several investments: buys (positive delta) or sells quotas of the first one. */
export const POST = apiRoute(async ({ request, wallet }) => {
  const { delta } = await readJson(request, tradeQuotasSchema);
  await wallet.tradeQuotas(delta);
});
