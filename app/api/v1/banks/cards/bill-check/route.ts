import type { BankBillCheck } from '@/lib/banks';
import { billDueDate, billPurchaseWindow, nextMonth, previousMonth, type Month } from '@/lib/budget';
import { requireBanksAccess } from '@/lib/server/banks/access';
import { apiRoute } from '@/lib/server/http';
import { HttpError } from '@/lib/server/httpError';
import { monthKeySchema } from '@/lib/server/validation';

/**
 * The bill of a card due in `?month=` next to the bank's (`?card=`): the closed bill to the cent,
 * with what is missing on each side, or the open one by counts. Null when no bank card is tied to
 * the card. Nothing changes: the Cartão offers "Lançar" and "Mover", the person decides.
 */
export const GET = apiRoute(async ({ request, wallet, banks, access }): Promise<BankBillCheck | null> => {
  requireBanksAccess(await access());
  const search = request.nextUrl.searchParams;
  const month = monthKeySchema.parse(search.get('month'));
  const cardId = search.get('card');
  const card = (await wallet.listCards()).find((item) => item.id === cardId);
  if (!card) throw new HttpError(404, 'NOT_FOUND', 'Este cartão não está mais no Capital +.');
  const linesOf = async (of: Month) => (await wallet.getBillLines(of)).filter((line) => line.cardId === card.id);
  const [lines, before, after] = await Promise.all([
    linesOf(month),
    linesOf(previousMonth(month)),
    linesOf(nextMonth(month)),
  ]);
  return banks.cardBillCheck(
    card.id,
    { dueDate: billDueDate(card, month), ...billPurchaseWindow(card, month) },
    lines,
    [...before, ...after],
  );
});
