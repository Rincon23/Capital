import { describe, expect, it } from 'vitest';
import { repeatedIncomes } from '../incomes';
import type { Income } from '../types';

const salary: Income = { id: 'a', source: 'Salário', amount: 3000, date: '2026-12-05', repeatId: 'a' };

describe('renda que se repete todo mês', () => {
  it('só as marcadas passam para o mês novo, no mesmo dia', () => {
    const bonus: Income = { id: 'b', source: 'Bico', amount: 200, date: '2026-12-10' };
    expect(repeatedIncomes([salary, bonus], '2026-12', '2027-01')).toEqual([
      { id: 'a:2027-01', source: 'Salário', amount: 3000, date: '2027-01-05', repeatId: 'a' },
    ]);
  });

  it('mantém a distância do mês (salário de janeiro pago em dezembro) e cabe em mês curto', () => {
    const early = { ...salary, date: '2026-12-30' };
    expect(repeatedIncomes([early], '2027-01', '2027-02')[0].date).toBe('2027-01-30');
    expect(repeatedIncomes([early], '2027-01', '2027-03')[0].date).toBe('2027-02-28');
  });

  it('leva a categoria única e as tags; uma vez por série', () => {
    const own = { ...salary, topicId: 't', tagIds: ['x'] };
    const list = repeatedIncomes([salary, { ...own, id: 'c' }], '2026-12', '2027-02');
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ topicId: 't', tagIds: ['x'], date: '2027-02-05' });
  });
});
