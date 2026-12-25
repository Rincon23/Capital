import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MonthData } from '@/lib/budget';
import { budgetRepository } from '@/lib/storage';
import { useAppReturn } from '../useAppReturn';
import { useMonthData } from '../useMonthData';

function month(description: string): MonthData {
  return {
    month: '2026-12',
    incomes: [],
    expenses: [
      {
        id: 'e1',
        categoryKind: 'topic',
        topicId: 'metas',
        description,
        amount: 10,
        date: '2026-12-10',
        singleInstallmentCard: false,
      },
    ],
    topicsSnapshot: [{ id: 'metas', name: 'Metas', targetPct: 1, order: 0 }],
    carryIn: {},
    closed: false,
  } as unknown as MonthData;
}

function show(state: 'visible' | 'hidden') {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
  document.dispatchEvent(new Event('visibilitychange'));
}

let clock = 0;
beforeEach(() => {
  clock = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
});
afterEach(() => vi.restoreAllMocks());

describe('useAppReturn', () => {
  it('roda ao voltar para a tela, uma vez por volta, e não ao sair', () => {
    const onReturn = vi.fn();
    renderHook(() => useAppReturn(onReturn));
    show('hidden');
    expect(onReturn).not.toHaveBeenCalled();
    show('visible');
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    expect(onReturn).toHaveBeenCalledTimes(1);
    clock = 5000;
    show('visible');
    expect(onReturn).toHaveBeenCalledTimes(2);
  });
});

describe('useMonthData quando o app volta', () => {
  it('lê o mês de novo sem mostrar "Carregando…", e uma falha não apaga o que está na tela', async () => {
    const peek = vi.spyOn(budgetRepository, 'peekMonth').mockResolvedValueOnce(month('antes'));
    const { result } = renderHook(() => useMonthData('2026-12'));
    await waitFor(() => expect(result.current.monthData?.expenses[0].description).toBe('antes'));

    peek.mockResolvedValueOnce(month('depois'));
    act(() => show('visible'));
    expect(result.current.loading).toBe(false);
    await waitFor(() => expect(result.current.monthData?.expenses[0].description).toBe('depois'));

    clock = 5000;
    peek.mockRejectedValueOnce(new Error('sem rede'));
    await act(async () => show('visible'));
    expect(result.current.error).toBeNull();
    expect(result.current.monthData?.expenses[0].description).toBe('depois');
  });

  it('a leitura silenciosa que termina depois de um salvamento é descartada', async () => {
    const peek = vi.spyOn(budgetRepository, 'peekMonth').mockResolvedValueOnce(month('antes'));
    const { result } = renderHook(() => useMonthData('2026-12'));
    await waitFor(() => expect(result.current.monthData).not.toBeNull());

    let finishSilent: (data: MonthData) => void = () => undefined;
    peek.mockReturnValueOnce(new Promise((resolve) => (finishSilent = resolve)));
    act(() => show('visible'));
    peek.mockResolvedValueOnce(month('salvo'));
    await act(() => result.current.refresh());
    await act(async () => finishSilent(month('velho')));
    expect(result.current.monthData?.expenses[0].description).toBe('salvo');
  });
});
