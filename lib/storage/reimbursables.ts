import type { Month, PendingReimbursable } from '../budget/types';
import { apiRequest, seg } from './apiClient';

/** Every "Reembolso" still not paid back, from `until` and the months before it. */
export function listPendingReimbursables(until: Month): Promise<PendingReimbursable[]> {
  return apiRequest('GET', `/reimbursables?ate=${encodeURIComponent(until)}`);
}

/** "Já me pagou" (an ISO instant) or undoing it (null), in any month, closed ones included. */
export function setReimbursed(month: Month, expenseId: string, reimbursedAt: string | null): Promise<void> {
  return apiRequest('PUT', `/months/${seg(month)}/expenses/${seg(expenseId)}/reimbursed`, { reimbursedAt });
}

/** "Recebi parte": what was paid leaves the "Reembolso" as one already received (its id comes back). */
export function receivePart(month: Month, expenseId: string, amount: number): Promise<{ id: string }> {
  return apiRequest('POST', `/months/${seg(month)}/expenses/${seg(expenseId)}/reimbursed`, { amount });
}
