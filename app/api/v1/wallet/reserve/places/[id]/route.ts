import { requireBanksAccess } from '@/lib/server/banks/access';
import { HttpError, apiRoute, readJson } from '@/lib/server/http';
import { reservePlaceSchema } from '@/lib/server/validation';

type Params = { id: string };

/** A place of the emergency reserve ("Onde está a sua reserva"): typed, or tied to a bank. */
export const PUT = apiRoute<Params>(async ({ request, params, wallet, access }) => {
  const place = await readJson(request, reservePlaceSchema);
  if (place.id !== params.id) {
    throw new HttpError(400, 'INVALID_INPUT', 'O id do lugar da reserva não confere com o endereço.');
  }
  // Tying a place to a bank is Open Finance, a restricted module.
  if (place.bankAccountId || place.bankInvestmentId) requireBanksAccess(await access());
  await wallet.savePlace({
    id: place.id,
    name: place.name,
    amount: place.amount,
    ...(place.bankAccountId ? { bankAccountId: place.bankAccountId } : {}),
    ...(place.bankInvestmentId ? { bankInvestmentId: place.bankInvestmentId } : {}),
  });
});

export const DELETE = apiRoute<Params>(async ({ params, wallet }) => {
  await wallet.deletePlace(params.id);
});
