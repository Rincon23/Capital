import { requireBanksAccess } from '@/lib/server/banks/access';
import { HttpError, apiRoute, readJson } from '@/lib/server/http';
import { reserveAssetSchema } from '@/lib/server/validation';

type Params = { id: string };

/** An investment of the Reserva investida (AUPO11, a fund by its CNPJ, one a bank sent…). */
export const PUT = apiRoute<Params>(async ({ request, params, wallet, access }) => {
  const asset = await readJson(request, reserveAssetSchema);
  if (asset.id !== params.id) {
    throw new HttpError(400, 'INVALID_INPUT', 'O id do investimento não confere com o endereço.');
  }
  // Following an investment a bank sent is Open Finance, a restricted module.
  if (asset.bankInvestmentId) requireBanksAccess(await access());
  await wallet.saveAsset({
    id: asset.id,
    name: asset.name,
    quotas: asset.quotas,
    ...(asset.ticker ? { ticker: asset.ticker } : {}),
    ...(asset.cnpj ? { cnpj: asset.cnpj } : {}),
    ...(asset.bankInvestmentId ? { bankInvestmentId: asset.bankInvestmentId } : {}),
    ...(asset.manualPrice !== undefined ? { manualPrice: asset.manualPrice } : {}),
    ...(asset.manualValue !== undefined ? { manualValue: asset.manualValue } : {}),
  });
});

/** The investment and its partes da reserva go; the expenses they made stay in the months. */
export const DELETE = apiRoute<Params>(async ({ params, wallet }) => {
  await wallet.deleteAsset(params.id);
});
