import type { BankReserve } from '@/lib/banks';
import { requireBanksAccess } from '@/lib/server/banks/access';
import { apiRoute, readJson } from '@/lib/server/http';
import { bankReserveSchema } from '@/lib/server/validation';

/**
 * What the Reserva can follow (accounts and investments, bank by bank), and which a place of "Onde
 * está a sua reserva" or an investment of the Reserva investida already follows.
 */
export const GET = apiRoute(async ({ banks, access }): Promise<BankReserve> => {
  requireBanksAccess(await access());
  return banks.reserve();
});

/**
 * From before "Onde está a sua reserva" (an app still in cache): these accounts and investments
 * become the places that follow a bank, valued right away.
 */
export const PUT = apiRoute(async ({ request, banks, access }): Promise<BankReserve> => {
  requireBanksAccess(await access());
  const { accounts, investments } = await readJson(request, bankReserveSchema);
  await banks.setReserveSources(accounts, investments);
  await banks.writeReserve();
  return banks.reserve();
});
