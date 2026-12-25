import { CartaoScreen, type CardTab } from '@/components/screens/CartaoScreen';

const TABS: Record<string, CardTab> = {
  fatura: 'fatura',
  parcelados: 'parcelados',
  cartoes: 'cartoes',
};

export default async function CartaoPage({
  searchParams,
}: {
  searchParams: Promise<{ aba?: string | string[]; cartao?: string | string[]; mes?: string | string[] }>;
}) {
  const { aba, cartao, mes } = await searchParams;
  // "?cartao=…&mes=2027-01" opens that bill: the one the Início card shows.
  const initialBill =
    typeof cartao === 'string' && typeof mes === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(mes)
      ? { cardId: cartao, month: mes }
      : undefined;
  // "?aba=parcelados" opens that tab (the module's tour walks through all three).
  return <CartaoScreen initialTab={typeof aba === 'string' ? TABS[aba] : undefined} initialBill={initialBill} />;
}
