import { apiRoute } from '@/lib/server/http';

/** "Atualizar": fresh quotes of every investment (B3, Yahoo, the CVM — through the Invest +). */
export const POST = apiRoute(async ({ wallet }) => {
  await wallet.refreshPrice();
});
