import { apiRoute, readJson } from '@/lib/server/http';
import { tickerSchema } from '@/lib/server/validation';

/** From before several investments (an app still in cache): the code of the first one. */
export const PUT = apiRoute(async ({ request, wallet }) => {
  const { ticker } = await readJson(request, tickerSchema);
  await wallet.setTicker(ticker);
});
