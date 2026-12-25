import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { ToastProvider, useToast } from '@/components/ui/Toast';
import { DATA_CHANGED_EVENT } from '@/lib/storage/apiClient';
import { checkMissions } from '@/lib/storage/missions';
import { MissionsProvider } from '../MissionsProvider';

vi.mock('next/navigation', () => ({ usePathname: () => '/mes/2026-12/lancamentos' }));
vi.mock('@/lib/storage/missions', () => ({ checkMissions: vi.fn() }));
vi.mock('@/components/modules/tour/TourProvider', () => {
  // The same function on every render, as the real one: a new one would start the checks over.
  const tour = { isTourActive: () => false };
  return { useTour: () => tour };
});
vi.mock('@/components/providers/SettingsProvider', () => ({
  useSettings: () => ({ settings: null, saveSettings: vi.fn() }),
}));

const status = (xp: number, earned: { key: string; xp: number }[] = []) =>
  ({ xp, earned, missions: [], months: [], fact: null }) as never;

let toast: ReturnType<typeof useToast>;
function Grab() {
  const value = useToast();
  // eslint-disable-next-line react-hooks/globals
  toast = value;
  return null;
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

it('primeiro o "salvo", depois o XP e só então o nível novo', async () => {
  vi.mocked(checkMissions).mockResolvedValue(status(140));
  render(
    <ToastProvider>
      <MissionsProvider>
        <Grab />
      </MissionsProvider>
    </ToastProvider>,
  );
  await wait(200);

  vi.mocked(checkMissions).mockResolvedValueOnce(status(170, [{ key: 'first-expense', xp: 30 }]));
  act(() => {
    toast.showToast('Mercado salvo');
    window.dispatchEvent(new Event(DATA_CHANGED_EVENT));
  });
  await wait(2500);
  expect(screen.getByText('Mercado salvo')).toBeInTheDocument();
  expect(screen.queryByText(/\+30 XP/)).not.toBeInTheDocument();
  expect(screen.queryByText('Você subiu de nível!')).not.toBeInTheDocument();

  await wait(1200);
  expect(screen.getByText(/\+30 XP/)).toBeInTheDocument();
  expect(screen.queryByText('Você subiu de nível!')).not.toBeInTheDocument();

  await wait(4000);
  expect(screen.getByText('Você subiu de nível!')).toBeInTheDocument();
  expect(screen.getByText('Broto')).toBeInTheDocument();
});
