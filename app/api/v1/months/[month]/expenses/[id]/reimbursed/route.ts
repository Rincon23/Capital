import { z } from 'zod';
import { round2 } from '@/lib/budget';
import { createId } from '@/lib/budget/id';
import { apiRoute, readJson } from '@/lib/server/http';
import { HttpError } from '@/lib/server/httpError';
import { monthKeySchema } from '@/lib/server/validation';

type Params = { month: string; id: string };

const bodySchema = z.object({ reimbursedAt: z.iso.datetime().nullable() });

const partSchema = z.object({ amount: z.number().min(0.01).max(1_000_000_000) });

/**
 * "Recebi parte" of a "Reembolso": the part becomes an entry already received, and what is still
 * owed stays (see `splitReimbursed`). Answers the id of what was received.
 */
export const POST = apiRoute<Params>(async ({ request, params, repo, banks }): Promise<{ id: string }> => {
  const { amount } = await readJson(request, partSchema);
  const month = monthKeySchema.parse(params.month);
  const expense = (await repo.getMonth(month))?.expenses.find((entry) => entry.id === params.id);
  if (expense?.categoryKind !== 'reimbursable') {
    throw new HttpError(404, 'NOT_FOUND', 'Esse Reembolso não existe mais.');
  }
  const id = await repo.splitReimbursed(month, params.id, {
    id: createId(),
    amount: round2(amount),
    reimbursedAt: new Date().toISOString(),
  });
  await banks.followSplit(month, params.id, id);
  return { id };
});

/** "Já me pagou" on a "Reembolso", in any month — closed ones included (see `setReimbursed`). */
export const PUT = apiRoute<Params>(async ({ request, params, repo }) => {
  const { reimbursedAt } = await readJson(request, bodySchema);
  await repo.setReimbursed(monthKeySchema.parse(params.month), params.id, reimbursedAt);
});
