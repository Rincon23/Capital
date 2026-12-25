import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { NotificationsBlockedError, pushSupport, subscribeThisBrowser } from '@/lib/notifications/browser';
import { notificationsRepository } from '@/lib/storage';
import { BillNoticeHint } from '../BillNoticeHint';

vi.mock('@/lib/storage', () => ({
  notificationsRepository: { getPushStatus: vi.fn(), registerDevice: vi.fn().mockResolvedValue(undefined) },
}));
vi.mock('@/lib/notifications/browser', () => ({
  NotificationsBlockedError: class extends Error {},
  pushSupport: vi.fn(() => 'supported'),
  rememberEndpoint: vi.fn(),
  subscribeThisBrowser: vi.fn().mockResolvedValue({ endpoint: 'https://push.test/1' }),
}));

const settings = { notifyEnabled: true, notifyTime: '09:00', repeatUntilLaunched: true };
const status = (devices: unknown[]) =>
  vi.mocked(notificationsRepository.getPushStatus).mockResolvedValue({ devices, publicKey: 'chave' } as never);

describe('BillNoticeHint (quando o app avisa da conta)', () => {
  beforeEach(() => {
    vi.stubGlobal('Notification', { permission: 'default' });
    vi.mocked(pushSupport).mockReturnValue('supported');
  });

  it('diz o dia e a hora quando algum aparelho já recebe avisos', async () => {
    status([{ id: 'celular' }]);
    render(<BillNoticeHint dueDay={5} settings={settings} />);
    expect(
      await screen.findByText('O app avisa todo dia 5, às 09:00, e de novo até você lançar.'),
    ).toBeInTheDocument();
  });

  it('sem aparelho, não promete: oferece ativar ali mesmo', async () => {
    status([]);
    render(<BillNoticeHint dueDay={5} settings={settings} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ativar neste aparelho' }));
    expect(await screen.findByText(/^O app avisa todo dia 5/)).toBeInTheDocument();
    expect(notificationsRepository.registerDevice).toHaveBeenCalled();
  });

  it('bloqueado, desligado ou sem suporte: diz que não vai avisar', async () => {
    status([]);
    vi.mocked(subscribeThisBrowser).mockRejectedValueOnce(new NotificationsBlockedError());
    const { unmount } = render(<BillNoticeHint dueDay={5} settings={settings} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ativar neste aparelho' }));
    expect(await screen.findByText(/estão bloqueadas neste navegador/)).toBeInTheDocument();
    unmount();

    vi.mocked(pushSupport).mockReturnValue('unsupported');
    const second = render(<BillNoticeHint dueDay={5} settings={settings} />);
    expect(await screen.findByText(/Sem aviso neste aparelho/)).toBeInTheDocument();
    second.unmount();

    render(<BillNoticeHint dueDay={5} settings={{ ...settings, notifyEnabled: false }} />);
    expect(screen.getByText(/está desligado na engrenagem/)).toBeInTheDocument();
  });
});
