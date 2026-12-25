// @vitest-environment node
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { beforeAll, describe, expect, it } from 'vitest';
import { currentMonthKey, shiftMonth, type Income } from '@/lib/budget';
import { latestCurrentMonth } from '../monthEnd';
import { PostgresBudgetRepository } from '../budgetRepository';
import * as schema from '../db/schema';
import type { Database } from '../db/types';

let db: Database;

beforeAll(async () => {
  const pglite = drizzle({ client: new PGlite(), schema });
  await migrate(pglite, { migrationsFolder: path.join(process.cwd(), 'drizzle') });
  db = pglite;
}, 60_000);

async function newRepo() {
  const id = randomUUID();
  await db.insert(schema.user).values({ id, name: 'Teste', email: `${id}@teste.local` });
  return new PostgresBudgetRepository(db, id);
}

// The month the server takes as today's: the turn of the month never changes these tests.
const NOW = latestCurrentMonth();
const NEXT = shiftMonth(NOW, 1);
const AFTER = shiftMonth(NOW, 2);

const salary = (amount = 3000, over: Partial<Income> = {}): Income => ({
  id: 'sal',
  source: 'Salário',
  amount,
  date: `${NOW}-05`,
  repeatId: 'sal',
  ...over,
});
const amounts = async (repo: PostgresBudgetRepository, month: string) =>
  (await repo.peekMonth(month)).incomes.map((income) => income.amount);

describe('Renda que se repete todo mês', () => {
  it('já aparece nos meses que ainda não existem, e fica igual quando o mês passa a existir', async () => {
    const repo = await newRepo();
    await repo.saveIncome(NOW, salary());
    const shown = await repo.peekMonth(NEXT);
    expect(shown.incomes).toEqual([{ ...salary(), id: `sal:${NEXT}`, date: `${NEXT}-05` }]);
    expect(await repo.listMonths()).toEqual([NOW]);

    await repo.ensureMonth(NEXT);
    expect((await repo.peekMonth(NEXT)).incomes).toEqual(shown.incomes);
    expect(await amounts(repo, AFTER)).toEqual([3000]);
  });

  it('mudar num mês que só estava à vista vale dali em diante, sem mexer no anterior', async () => {
    const repo = await newRepo();
    await repo.saveIncome(NOW, salary());
    const [copy] = (await repo.peekMonth(NEXT)).incomes;
    await repo.saveIncome(NEXT, { ...copy, amount: 3500 });
    expect(await amounts(repo, NOW)).toEqual([3000]);
    expect(await amounts(repo, NEXT)).toEqual([3500]);
    expect(await amounts(repo, AFTER)).toEqual([3500]);
  });

  it('excluir num mês que ainda não existia para a repetição ali', async () => {
    const repo = await newRepo();
    await repo.saveIncome(NOW, salary());
    await repo.deleteIncome(NEXT, `sal:${NEXT}`);
    expect(await amounts(repo, NOW)).toEqual([3000]);
    expect(await amounts(repo, NEXT)).toEqual([]);
    expect(await amounts(repo, AFTER)).toEqual([]);
  });

  it('alcança o mês seguinte que já existia, e acompanha mudança e desligamento', async () => {
    const repo = await newRepo();
    await repo.ensureMonth(NEXT);
    await repo.saveIncome(NOW, salary());
    expect(await amounts(repo, NEXT)).toEqual([3000]);
    await repo.saveIncome(NOW, salary(3200));
    expect(await amounts(repo, NEXT)).toEqual([3200]);
    // An older client says nothing about repeating: it keeps as it was.
    await repo.saveIncome(NOW, salary(3300, { repeatId: undefined }));
    expect(await amounts(repo, NEXT)).toEqual([3300]);
    await repo.saveIncome(NOW, salary(3300, { repeatId: null }));
    expect(await amounts(repo, NEXT)).toEqual([]);
    expect(await amounts(repo, NOW)).toEqual([3300]);
  });

  it('não passa por cima de um valor mudado à mão no mês seguinte', async () => {
    const repo = await newRepo();
    await repo.ensureMonth(NEXT);
    await repo.saveIncome(NOW, salary());
    const [copy] = (await repo.peekMonth(NEXT)).incomes;
    await repo.saveIncome(NEXT, { ...copy, amount: 4000 });
    await repo.saveIncome(NOW, salary(3100));
    expect(await amounts(repo, NEXT)).toEqual([4000]);
  });

  it('marcada num mês passado: o salário já lançado hoje entra na série, sem repetir', async () => {
    const repo = await newRepo();
    const old = shiftMonth(NOW, -2);
    await repo.saveIncome(old, { id: 'velho', source: 'Salário', amount: 2800, date: `${old}-05` });
    await repo.saveIncome(NOW, { id: 'hoje', source: 'salário ', amount: 3000, date: `${NOW}-05` });
    await repo.saveIncome(old, { id: 'velho', source: 'Salário', amount: 2800, date: `${old}-05`, repeatId: 'velho' });
    expect(await amounts(repo, NOW)).toEqual([3000]);
    expect(await amounts(repo, NEXT)).toEqual([3000]);
  });

  it('marcada num mês passado com outro no meio: vale de hoje em diante', async () => {
    const repo = await newRepo();
    const old = shiftMonth(NOW, -2);
    await repo.ensureMonth(shiftMonth(NOW, -1));
    await repo.saveIncome(old, { ...salary(), date: `${old}-05` });
    expect(await amounts(repo, shiftMonth(NOW, -1))).toEqual([]);
    expect(await amounts(repo, NOW)).toEqual([3000]);
    expect(await amounts(repo, NEXT)).toEqual([3000]);
  });

  it('vai e volta no backup, com o custo fixo informado', async () => {
    const repo = await newRepo();
    const month = currentMonthKey();
    await repo.saveSettings({ ...(await repo.getSettings()), fixedCostsEstimate: 1000 });
    await repo.saveIncome(month, { ...salary(), date: `${month}-05` });
    const payload = await repo.exportData();
    const other = await newRepo();
    await other.importData(payload);
    expect((await other.getSettings()).fixedCostsEstimate).toBe(1000);
    expect((await other.peekMonth(shiftMonth(month, 1))).incomes).toHaveLength(1);
    // Settings saved by an older client leave the estimate alone; null takes it back.
    await other.saveSettings({ ...(await other.getSettings()), fixedCostsEstimate: undefined });
    expect((await other.getSettings()).fixedCostsEstimate).toBe(1000);
    await other.saveSettings({ ...(await other.getSettings()), fixedCostsEstimate: null });
    expect((await other.getSettings()).fixedCostsEstimate).toBeNull();
  });
});
