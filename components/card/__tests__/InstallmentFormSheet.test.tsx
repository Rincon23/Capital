import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  DEFAULT_SPECIAL_CATEGORY_LABELS,
  nextChargeDate,
  type CreditCard,
  type InstallmentPlan,
  type TopicConfig,
} from '@/lib/budget';
import { ConfirmProvider } from '@/components/ui/ConfirmSheet';
import { InstallmentFormSheet } from '../InstallmentFormSheet';

const TOPICS: TopicConfig[] = [{ id: 'metas', name: 'Metas', targetPct: 1, order: 0 }];
const CARD = {
  id: 'nubank',
  name: 'Nubank',
  dueDay: 10,
  closingDay: 3,
  dueMonth: 'next',
  isDefault: true,
  notifyEnabled: false,
} as unknown as CreditCard;

/** Bought on 15/10, in 6×: by 24/12 two charges had already fallen. */
const PLAN: InstallmentPlan = {
  id: 'p1',
  name: 'Notebook',
  categoryKind: 'topic',
  topicId: 'metas',
  purchaseDate: '2026-10-15',
  firstDebitDate: nextChargeDate(CARD, '2026-10-15'),
  count: 6,
  totalAmount: 1200,
  accounting: 'upfront',
  cardId: 'nubank',
};

function renderSheet(props: Partial<ComponentProps<typeof InstallmentFormSheet>> = {}) {
  const onSave = vi.fn().mockResolvedValue(undefined);
  const onDelete = vi.fn().mockResolvedValue(undefined);
  render(
    <ConfirmProvider>
      <InstallmentFormSheet
        plan={PLAN}
        topics={TOPICS}
        specialCategories={DEFAULT_SPECIAL_CATEGORY_LABELS}
        showReimbursable={false}
        cards={[CARD]}
        closedMonths={[]}
        today="2026-12-24"
        onClose={vi.fn()}
        onSave={onSave}
        onDelete={onDelete}
        {...props}
      />
    </ConfirmProvider>,
  );
  return { onSave, onDelete };
}

async function saved(onSave: ReturnType<typeof vi.fn>): Promise<InstallmentPlan> {
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
  await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
  return onSave.mock.calls[0][0] as InstallmentPlan;
}

describe('editar uma compra parcelada', () => {
  it('mudar só o nome não muda nenhum número, mesmo com parcelas que já caíram', async () => {
    const { onSave } = renderSheet();
    expect(screen.queryByText('Essa compra já começou')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Nome da compra'), { target: { value: 'Notebook novo' } });
    expect(await saved(onSave)).toEqual({ ...PLAN, name: 'Notebook novo', tagIds: [] });
  });

  it('mantém as parcelas já pagas antes do cadastro', async () => {
    const { onSave } = renderSheet({ plan: { ...PLAN, accounting: 'installment', paidCount: 1 } });
    expect(screen.getByText('Essa compra já começou')).toBeInTheDocument();
    const plan = await saved(onSave);
    expect(plan.paidCount).toBe(1);
    expect(plan.accounting).toBe('installment');
  });

  it('trocar a data leva a primeira cobrança junto', async () => {
    const { onSave } = renderSheet();
    fireEvent.change(screen.getByLabelText(/Data da compra/), { target: { value: '2026-12-20' } });
    expect((await saved(onSave)).firstDebitDate).toBe(nextChargeDate(CARD, '2026-12-20'));
  });

  it('não mexe numa primeira cobrança escolhida à mão', async () => {
    const { onSave } = renderSheet({ plan: { ...PLAN, firstDebitDate: '2027-02-10' } });
    fireEvent.change(screen.getByLabelText(/Data da compra/), { target: { value: '2026-12-20' } });
    expect((await saved(onSave)).firstDebitDate).toBe('2027-02-10');
  });

  it('excluir pergunta antes, e "Manter" não apaga nada', async () => {
    const { onDelete } = renderSheet();
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
    expect(await screen.findByText('Apaga as 6 parcelas, em todos os meses.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Manter' }));
    await waitFor(() => expect(screen.queryByText('Excluir Notebook?')).not.toBeInTheDocument());
    expect(onDelete).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
    await screen.findByText('Excluir Notebook?');
    fireEvent.click(screen.getAllByRole('button', { name: 'Excluir' }).at(-1)!);
    await waitFor(() => expect(onDelete).toHaveBeenCalledTimes(1));
  });
});

describe('o valor de cada parcela', () => {
  it('vira o total da compra, sem mexer no número digitado, e volta a ser o total', async () => {
    const { onSave } = renderSheet({
      plan: undefined,
      draft: { name: 'Seguro', totalAmount: 124.6, count: 12, purchaseDate: '2026-12-24', categoryKind: 'topic', topicId: 'metas' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'De cada parcela' }));
    expect(screen.getByLabelText('Valor de cada parcela')).toHaveValue('124,60');
    expect(screen.getByText(/12× R\$\s124,60/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'O total' }));
    fireEvent.click(screen.getByRole('button', { name: 'De cada parcela' }));
    expect(await saved(onSave)).toMatchObject({ totalAmount: 1495.2, count: 12 });
  });
});
