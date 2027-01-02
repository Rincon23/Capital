import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BankReview, ReviewItem } from '@/lib/banks';
import { createDefaultSettings } from '@/lib/budget';
import { BankReviewScreen } from '../BankReviewScreen';

/** "Foi um reembolso" on a Pix received: out of a purchase already entered, or a new one. */

const mocks = vi.hoisted(() => ({ getReview: vi.fn(), review: vi.fn(), showToast: vi.fn(), settings: null as unknown, search: 'tipo=recebimentos' }));

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(mocks.search),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => '/bancos/conferir',
}));
vi.mock('@/components/modules/ModuleGate', () => ({ ModuleGate: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/components/layout/PageHeader', () => ({ PageHeader: () => null }));
vi.mock('@/components/wallet/WalletProvider', () => ({
  WalletProvider: ({ children }: { children: React.ReactNode }) => children,
  useWallet: () => ({ snapshot: null, refresh: vi.fn() }),
}));
vi.mock('@/components/cards/CardsProvider', () => ({ useCards: () => ({ cards: [], defaultCard: null }) }));
vi.mock('@/components/providers/SettingsProvider', () => ({
  useSettings: () => ({ settings: mocks.settings, saveSettings: vi.fn().mockResolvedValue(undefined) }),
  useOptionalSettings: () => null,
}));
vi.mock('@/components/ui/Toast', () => ({
  useToast: () => ({ showToast: mocks.showToast }),
  useOptionalToast: () => ({ showToast: mocks.showToast }),
}));
vi.mock('@/components/ui/ConfirmSheet', () => ({ useConfirm: () => vi.fn() }));
vi.mock('@/components/tags/TagPicker', () => ({ TagPicker: () => null }));
vi.mock('@/lib/storage', () => ({
  banksRepository: { getReview: mocks.getReview, review: mocks.review },
  walletRepository: {},
}));

const pix = {
  key: 'pix',
  transactionIds: ['pix'],
  bankName: 'BTG Pactual',
  accountId: 'conta',
  accountName: 'BTG Banking',
  onCard: false,
  cardId: null,
  kind: 'income',
  date: '2026-12-29',
  description: 'PIX',
  amount: 16.11,
  payer: 'Vinícius Rodrigues',
  counterpart: 'Vinícius Rodrigues',
  category: null,
  usedName: null,
  installments: null,
  match: null,
  misplaced: null,
  partial: null,
  split: null,
  received: null,
  upfront: null,
  duplicate: null,
  reimbursement: null,
  leftOut: null,
} satisfies ReviewItem;

const purchase = (id: string, amount: number, date: string) => ({
  month: '2026-12',
  id,
  description: id,
  amount,
  date,
  onCard: true,
  cardId: null,
  kind: 'expense' as const,
  reimbursable: null,
  tied: null,
});

const side = () => ({ missing: [], matched: [], leftOut: [], ignored: [] });
const review = (): BankReview => ({
  month: '2026-12',
  months: ['2026-11', '2026-12'],
  expenses: side(),
  incomes: { ...side(), missing: [pix] },
  cards: [],
  entries: {
    expenses: [],
    incomes: [],
    purchases: [purchase('Mercado', 40, '2026-12-27'), purchase('Café', 8, '2026-12-27'), purchase('Depois', 50, '2026-12-30')],
  },
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.search = 'tipo=recebimentos';
  mocks.settings = { ...createDefaultSettings(), modules: { expenses: true, reimbursable: true, banks: true } };
  mocks.getReview.mockResolvedValue(review());
  mocks.review.mockResolvedValue(review());
});

describe('"Foi um reembolso"', () => {
  it('takes the Pix out of a purchase already entered, saying what stays', async () => {
    render(<BankReviewScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Foi um reembolso' }));
    // Smaller than the Pix, or bought after it: not offered.
    expect(screen.queryByText('Café')).toBeNull();
    expect(screen.queryByText('Depois')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Mercado/ }));
    expect(screen.getByText(/23,89 ficam como estão/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Separar/ }));
    await waitFor(() =>
      expect(mocks.review).toHaveBeenCalledWith(
        {
          action: 'paybackFrom',
          transactionIds: ['pix'],
          month: '2026-12',
          entryId: 'Mercado',
          description: 'Mercado — Vinícius Rodrigues',
        },
        '2026-12',
      ),
    );
  });

  it('creates the purchase when it was never entered, as a "Reembolso" with no category to choose', async () => {
    render(<BankReviewScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Foi um reembolso' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ainda não lancei a compra' }));
    expect(screen.getByDisplayValue('Compra para Vinícius Rodrigues')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() =>
      expect(mocks.review).toHaveBeenCalledWith(
        {
          action: 'payback',
          transactionIds: ['pix'],
          expense: expect.objectContaining({ categoryKind: 'reimbursable', amount: 16.11, date: '2026-12-29' }),
        },
        '2026-12',
      ),
    );
  });
});

describe('a mesma loja de novo', () => {
  const bread: ReviewItem = {
    ...pix,
    key: 'pao',
    transactionIds: ['pao'],
    kind: 'expense',
    description: 'Minuto Pa 5573 G',
    amount: 12.5,
    payer: null,
    counterpart: null,
    category: { categoryKind: 'fixedCost', label: 'Custos Fixos' } as ReviewItem['category'],
    usedName: 'Pão',
  };
  beforeEach(() => {
    mocks.search = 'tipo=gastos';
    mocks.getReview.mockResolvedValue({ ...review(), expenses: { ...side(), missing: [bread] }, incomes: side() });
  });

  it('a linha mostra o nome de antes, e "Lançar" entra com ele, com o nome do banco à parte', async () => {
    render(<BankReviewScreen />);
    expect(await screen.findByText('“Pão”')).toBeTruthy();
    expect(screen.getByText(/Entra como/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Lançar/ }));
    await waitFor(() => expect(mocks.review).toHaveBeenCalled());
    const { expense } = mocks.review.mock.calls[0][0];
    expect(expense.description).toBe('Pão');
    expect(expense.bankDescription).toMatch(/^Minuto Pa/);
  });

  it('no formulário a descrição abre vazia, e um toque usa o nome de antes', async () => {
    render(<BankReviewScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Editar antes de lançar' }));
    const field = screen.getByLabelText(/Descrição/) as HTMLInputElement;
    expect(field.value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Usar “Pão”' }));
    expect(field.value).toBe('Pão');
    expect(screen.queryByRole('button', { name: 'Usar “Pão”' })).toBeNull();
  });
});
