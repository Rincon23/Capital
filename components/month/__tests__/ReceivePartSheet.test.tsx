import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { ConfirmProvider } from '@/components/ui/ConfirmSheet';
import { ReceivePartSheet } from '../ReceivePartSheet';

it('says what is still owed, refuses more than that, and saves the part', async () => {
  const onSave = vi.fn().mockResolvedValue(undefined);
  const onClose = vi.fn();
  render(
    <ConfirmProvider>
      <ReceivePartSheet
        expense={{ id: 'x', categoryKind: 'reimbursable', description: 'Feira', amount: 21.9, date: '2026-12-22' }}
        onClose={onClose}
        onSave={onSave}
      />
    </ConfirmProvider>,
  );
  const input = screen.getByRole('textbox');
  fireEvent.change(input, { target: { value: '30,00' } });
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
  expect(screen.getByText(/É mais que os/)).toBeTruthy();
  expect(onSave).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: '10,00' } });
  expect(screen.getByText(/Ainda faltam R\$\s?11,90/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(onSave).toHaveBeenCalledWith(10);
});
