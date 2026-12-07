import { apiRoute, readJson } from '@/lib/server/http';
import { cashSettingsSchema } from '@/lib/server/validation';

/**
 * The reserve's target: the monthly costs without income and how many months. Where the money is
 * kept is "Onde está a sua reserva" (`/wallet/reserve/places`); an older app still sends the old
 * "Reserva em conta" number here, and it is ignored.
 */
export const PUT = apiRoute(async ({ request, wallet }) => {
  const { emergencyCosts, reserveMultiplier } = await readJson(request, cashSettingsSchema);
  await wallet.saveCashSettings({ emergencyCosts, reserveMultiplier });
});
