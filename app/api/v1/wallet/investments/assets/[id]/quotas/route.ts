import { apiRoute, readJson } from '@/lib/server/http';
import { tradeQuotasSchema } from '@/lib/server/validation';

type Params = { id: string };

/** "Comprar ou vender": quotas of one investment bought (positive delta) or sold (negative). */
export const POST = apiRoute<Params>(async ({ request, params, wallet }) => {
  const { delta } = await readJson(request, tradeQuotasSchema);
  await wallet.tradeAssetQuotas(params.id, delta);
});
