import { apiRoute, readJson } from '@/lib/server/http';
import { allocateSchema } from '@/lib/server/validation';

/** "Separar / Retirar": money into or out of a parte da reserva, in quotas of its investment. */
export const POST = apiRoute(async ({ request, wallet }) => {
  await wallet.allocate(await readJson(request, allocateSchema));
});
