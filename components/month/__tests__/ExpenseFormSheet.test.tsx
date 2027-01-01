import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DEFAULT_SPECIAL_CATEGORY_LABELS, type Expense, type TopicConfig } from '@/lib/budget';
import { ConfirmProvider } from '@/components/ui/ConfirmSheet';
import { ApiRequestError } from '@/lib/storage/apiClient';
import { budgetRepository } from '@/lib/storage';
import { reopeningEffects, reopeningEffectText } from '@/lib/storage/reopenMonths';
import { ExpenseFormSheet } from '../ExpenseFormSheet';

const TOPICS: TopicConfig[] = [
  { id: 'diversos', name: 'Diversos', targetPct: 0.5, order: 0 },
  { id: 'metas', name: 'Metas', targetPct: 0.5, order: 1 },
];

function renderSheet(props: Partial<ComponentProps<typeof ExpenseFormSheet>> = {}) {
  const onSave = vi.fn().mockResolvedValue(undefined);
  render(
    <ConfirmProvider>
      <ExpenseFormSheet
        month="2026-09"
        topics={TOPICS}
        specialCategories={DEFAULT_SPECIAL_CATEGORY_LABELS}
        onClose={vi.fn()}
        onSave={onSave}
        {...props}
      />
    </ConfirmProvider>,
  );
  return { onSave };
}

describe('ExpenseFormSheet e a categoria "Reembolso"', () => {
  it('não mostra a categoria enquanto o módulo está desligado', () => {
    renderSheet();
    expect(screen.queryByRole('button', { name: 'Reembolso' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Custos Fixos' })).toBeInTheDocument();
  });

  it('mostra a categoria e a explicação quando o módulo está ligado', async () => {
    const { onSave } = renderSheet({ reimbursableEnabled: true });

    fireEvent.click(screen.getByRole('button', { name: 'Reembolso' }));
    expect(screen.getByText(/alguém vai te devolver/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/valor em reais/i), { target: { value: '73,00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    const saved = onSave.mock.calls[0][0] as Expense;
    expect(saved.categoryKind).toBe('reimbursable');
    expect(saved.topicId).toBeUndefined();
    expect(saved.amount).toBe(73);
  });

  it('empresta dinheiro sem cartão: a pergunta do cartão fica livre', async () => {
    const { onSave } = renderSheet({ reimbursableEnabled: true });

    fireEvent.click(screen.getByRole('button', { name: 'Reembolso' }));
    const card = screen.getByRole('checkbox');
    // Emprestar em dinheiro é a mesma coisa: a pessoa decide se foi no cartão ou não.
    expect(card).not.toBeChecked();
    expect(card).not.toBeDisabled();

    fireEvent.change(screen.getByLabelText(/valor em reais/i), { target: { value: '50,00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    const saved = onSave.mock.calls[0][0] as Expense;
    expect(saved.categoryKind).toBe('reimbursable');
    expect(saved.singleInstallmentCard).toBe(false);

    fireEvent.click(card);
    expect(card).toBeChecked();
  });

  it('continua editável quando o módulo é desligado depois do lançamento', () => {
    const existing: Expense = {
      id: 'r1',
      categoryKind: 'reimbursable',
      description: 'Compra para outra pessoa',
      amount: 73,
      date: '2026-09-05',
      singleInstallmentCard: true,
    };
    renderSheet({ initial: existing, reimbursableEnabled: false });
    expect(screen.getByRole('button', { name: 'Reembolso' })).toBeInTheDocument();
  });

  it('usa o rótulo que o usuário escolheu para a categoria', () => {
    renderSheet({
      reimbursableEnabled: true,
      specialCategories: { ...DEFAULT_SPECIAL_CATEGORY_LABELS, reimbursable: 'Me devem' },
    });
    expect(screen.getByRole('button', { name: 'Me devem' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reembolso' })).not.toBeInTheDocument();
  });
});

describe('excluir um gasto', () => {
  it('pergunta antes, dizendo o que sai de qual mês', async () => {
    const onDelete = vi.fn().mockResolvedValue(undefined);
    renderSheet({
      onDelete,
      initial: {
        id: 'e1',
        categoryKind: 'topic',
        topicId: 'metas',
        description: 'Mercado',
        amount: 55,
        date: '2026-09-03',
        singleInstallmentCard: false,
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
    expect(await screen.findByText('Excluir Mercado?')).toBeInTheDocument();
    expect(screen.getByText(/55,00 sai de setembro\.$/)).toBeInTheDocument();
    expect(onDelete).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole('button', { name: 'Excluir' }).at(-1)!);
    await waitFor(() => expect(onDelete).toHaveBeenCalledWith('e1'));
  });
});

describe('ExpenseFormSheet sem o módulo Cartão de crédito', () => {
  it('não pergunta se a compra foi no cartão e salva sem marcar', async () => {
    const { onSave } = renderSheet({ cardEnabled: false });
    expect(screen.queryByText('A compra foi no cartão?')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/valor em reais/i), { target: { value: '20,00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect((onSave.mock.calls[0][0] as Expense).singleInstallmentCard).toBe(false);
  });

  it('mantém marcado no cartão um gasto antigo que já estava', async () => {
    const existing: Expense = {
      id: 'e1',
      categoryKind: 'topic',
      topicId: 'diversos',
      description: 'Mercado',
      amount: 50,
      date: '2026-09-03',
      singleInstallmentCard: true,
    };
    const { onSave } = renderSheet({ cardEnabled: false, initial: existing });
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect((onSave.mock.calls[0][0] as Expense).singleInstallmentCard).toBe(true);
  });
});

describe('compra no cartão sem nenhum cartão cadastrado', () => {
  it('pergunta em qual cartão, com "+ Cadastrar cartão" e "Não informar"', () => {
    renderSheet();
    fireEvent.click(screen.getByRole('checkbox'));
    expect(screen.getByText('Em qual cartão?')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Não informar' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '+ Cadastrar cartão' }));
    expect(screen.getByRole('dialog', { name: 'Novo cartão' })).toBeInTheDocument();
    // The purchase being typed stays open behind it.
    expect(screen.getByRole('dialog', { name: 'Lançar gasto' })).toBeInTheDocument();
  });
});

describe('ExpenseFormSheet com a data de um mês anterior', () => {
  it('diz que o gasto vai para o mês fechado da data e que a sobra trazida diminui', async () => {
    const lateDestinationOf = vi
      .fn()
      .mockResolvedValue({ month: '2026-08', closed: true, reachesFrom: true });
    renderSheet({ lateDestinationOf });

    fireEvent.change(screen.getByLabelText('Data'), { target: { value: '2026-08-30' } });

    expect(
      await screen.findByText(
        'Agosto já está fechado, mas o gasto entra nele assim mesmo e sai das categorias de lá. Como a sobra veio para setembro, setembro diminui junto.',
      ),
    ).toBeInTheDocument();
    expect(lateDestinationOf).toHaveBeenCalledWith('2026-08-30');
  });

  it('sem a sobra trazida, diz que o mês de agora não muda', async () => {
    renderSheet({
      lateDestinationOf: vi.fn().mockResolvedValue({ month: '2026-08', closed: true, reachesFrom: false }),
    });
    fireEvent.change(screen.getByLabelText('Data'), { target: { value: '2026-08-30' } });
    expect(await screen.findByText(/então setembro não muda\.$/)).toBeInTheDocument();
  });

  it('um mês que nunca foi usado só leva o aviso de sempre', async () => {
    const lateDestinationOf = vi.fn().mockResolvedValue(null);
    renderSheet({ lateDestinationOf });
    fireEvent.change(screen.getByLabelText('Data'), { target: { value: '2026-08-30' } });
    await waitFor(() => expect(lateDestinationOf).toHaveBeenCalled());
    expect(screen.getByText('Conta em setembro, mesmo com data de agosto.')).toBeInTheDocument();
  });
});

describe('ExpenseFormSheet com o nome que veio do banco', () => {
  const draft: Partial<Expense> = {
    description: 'Minuto Pa 5573 G',
    bankDescription: 'Minuto Pa 5573 G',
    amount: 49.5,
    date: '2026-09-10',
    categoryKind: 'topic',
    topicId: 'diversos',
  };

  it('abre a Descrição vazia, mostra o nome do banco e guarda os dois', async () => {
    const { onSave } = renderSheet({ draft });
    const field = screen.getByLabelText(/Descrição/);
    expect(field).toHaveValue('');
    expect(screen.getByText('No banco: Minuto Pa 5573 G')).toBeInTheDocument();
    fireEvent.change(field, { target: { value: 'Pão' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toMatchObject({ description: 'Pão', bankDescription: 'Minuto Pa 5573 G' });
  });

  it('sem descrição, fica o nome do banco; ao editar, o que a pessoa escreveu aparece', async () => {
    const { onSave } = renderSheet({ draft });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toMatchObject({ description: 'Minuto Pa 5573 G' });
  });

  it('editando, mostra o que a pessoa escreveu', () => {
    renderSheet({ initial: { ...(draft as Expense), id: 'a', description: 'Pão' } });
    expect(screen.getByLabelText(/Descrição/)).toHaveValue('Pão');
  });
});

describe('ExpenseFormSheet com o mês fechado', () => {
  const refused = () =>
    new ApiRequestError('Dezembro 2026 está fechado.', 409, 'MONTH_CLOSED', { months: ['2026-12'] });
  const draft: Partial<Expense> = { amount: 10, date: '2026-12-30', categoryKind: 'topic', topicId: 'diversos' };

  function mockMonth(leftoversDropped: boolean) {
    const calls: string[] = [];
    vi.spyOn(budgetRepository, 'peekMonth').mockImplementation(async (month) => ({
      month, incomes: [], expenses: [], carryIn: {}, topicsSnapshot: TOPICS, closed: month === '2026-12', leftoversDropped,
    }));
    vi.spyOn(budgetRepository, 'reopenMonth').mockImplementation(async (month) => void calls.push(`abre ${month}`));
    vi.spyOn(budgetRepository, 'closeMonth').mockImplementation(
      async (month, _next, drop) => void calls.push(`fecha ${month} ${drop}`),
    );
    return calls;
  }

  it('abre, salva o que estava escrito e fecha de novo, do jeito que estava', async () => {
    const calls = mockMonth(true);
    const onSave = vi.fn().mockRejectedValueOnce(refused()).mockImplementation(async () => void calls.push('salva'));
    const onClose = vi.fn();
    renderSheet({ month: '2026-12', draft, onSave, onClose });
    fireEvent.change(screen.getByLabelText(/Descrição/), { target: { value: 'Pão de açúcar' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    const again = await screen.findByRole('button', { name: 'Abrir, salvar e fechar de novo' });
    expect(
      screen.getByText('Você está mexendo em dezembro de 2026, que está fechado. O app abre o mês, salva e fecha de novo.'),
    ).toBeInTheDocument();
    expect(await screen.findByText(/O mês atual não muda/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Descrição/)).toHaveValue('Pão de açúcar');
    expect(calls).toEqual([]);

    fireEvent.click(again);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls).toEqual(['abre 2026-12', 'salva', 'fecha 2026-12 true']);
    expect(onSave.mock.calls[1][0]).toMatchObject({ description: 'Pão de açúcar', amount: 10 });
  });

  it('se salvar falhar, fecha o mês de novo e mantém o formulário', async () => {
    const calls = mockMonth(false);
    const onSave = vi.fn().mockRejectedValueOnce(refused()).mockRejectedValue(new Error('Caiu.'));
    const onClose = vi.fn();
    renderSheet({ month: '2026-12', draft, onSave, onClose });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir, salvar e fechar de novo' }));
    expect(await screen.findByText('Caiu.')).toBeInTheDocument();
    expect(calls).toEqual(['abre 2026-12', 'fecha 2026-12 false']);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('segue a sobra levada até o mês em uso, e para quando ela não foi levada', async () => {
    mockMonth(false);
    const effects = await reopeningEffects(['2026-12'], '2027-01');
    expect(effects).toEqual([{ month: '2026-12', reaches: '2027-01' }]);
    expect(reopeningEffectText(effects)).toBe(
      'A sobra de dezembro de 2026 foi levada para janeiro de 2027: ela é refeita, e esse mês muda também.',
    );
    mockMonth(true);
    expect(await reopeningEffects(['2026-12'], '2027-01')).toEqual([{ month: '2026-12', reaches: null }]);
  });
});

describe('ExpenseFormSheet parcelado', () => {
  it('"De cada parcela" guarda o total; de volta a "À vista", vale o que foi digitado', async () => {
    const onSaveInstallment = vi.fn().mockResolvedValue(undefined);
    const { onSave } = renderSheet({ startOnCard: true, onSaveInstallment });
    fireEvent.change(screen.getByLabelText(/valor em reais/i), { target: { value: '124,60' } });
    fireEvent.click(screen.getByRole('button', { name: 'Parcelado' }));
    fireEvent.change(screen.getByLabelText('Em quantas vezes'), { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: 'De cada parcela' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(onSaveInstallment).toHaveBeenCalledTimes(1));
    expect(onSaveInstallment.mock.calls[0][0]).toMatchObject({ totalAmount: 1495.2, count: 12 });

    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'À vista' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toMatchObject({ amount: 124.6 });
  });
});
