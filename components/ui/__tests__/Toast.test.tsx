import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { ToastProvider, useToast } from '../Toast';

let toast: ReturnType<typeof useToast>;
function Grab() {
  const value = useToast();
  // eslint-disable-next-line react-hooks/globals
  toast = value;
  return null;
}

const show = (message: string, queued = false) => act(() => toast.showToast(message, 'success', { queued }));
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe('Toast', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    render(
      <ToastProvider>
        <Grab />
      </ToastProvider>,
    );
  });
  afterEach(() => vi.useRealTimers());

  it('o XP espera a confirmação do que foi salvo', () => {
    show('Mercado salvo');
    show('+30 XP', true);
    expect(screen.getByText('Mercado salvo')).toBeInTheDocument();
    expect(screen.queryByText('+30 XP')).not.toBeInTheDocument();
    wait(3300);
    expect(screen.getByText('+30 XP')).toBeInTheDocument();
    expect(toast.isQuiet()).toBe(false);
    wait(3300);
    expect(toast.isQuiet()).toBe(true);
  });

  it('se a confirmação chega depois, passa na frente e o XP volta', () => {
    show('+30 XP', true);
    show('Mercado salvo');
    expect(screen.getByText('Mercado salvo')).toBeInTheDocument();
    wait(3300);
    expect(screen.getByText('+30 XP')).toBeInTheDocument();
  });

  it('uma confirmação nova toma o lugar da anterior, que não volta', () => {
    show('Um');
    show('Dois');
    expect(screen.queryByText('Um')).not.toBeInTheDocument();
    wait(3300);
    expect(toast.isQuiet()).toBe(true);
  });
});
