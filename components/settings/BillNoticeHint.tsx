'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  NotificationsBlockedError,
  pushSupport,
  rememberEndpoint,
  subscribeThisBrowser,
} from '@/lib/notifications/browser';
import type { RecurringSettings } from '@/lib/budget';
import { notificationsRepository } from '@/lib/storage';

type Device =
  | { kind: 'ready' }
  /** No device of the account receives anything yet; this one can start now. */
  | { kind: 'off'; publicKey: string }
  | { kind: 'blocked' }
  | { kind: 'unavailable' };

/**
 * Under "Dia do vencimento": whether, when and where the app will warn about this bill. Said only
 * as it really is — with no device receiving notifications, the button that turns them on here is
 * what is on screen, not a promise.
 */
export function BillNoticeHint({ dueDay, settings }: { dueDay: number; settings: RecurringSettings }) {
  const [device, setDevice] = useState<Device | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    const { devices, publicKey } = await notificationsRepository.getPushStatus();
    if (devices.length > 0) setDevice({ kind: 'ready' });
    else if (!publicKey || pushSupport() !== 'supported') setDevice({ kind: 'unavailable' });
    else if (Notification.permission === 'denied') setDevice({ kind: 'blocked' });
    else setDevice({ kind: 'off', publicKey });
  }, []);

  useEffect(() => {
    // State is only set once the API answers (asynchronously), not during the effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load().catch(() => setDevice(null));
  }, [load]);

  async function enable(publicKey: string) {
    setBusy(true);
    setFailed(false);
    try {
      const subscription = await subscribeThisBrowser(publicKey);
      await notificationsRepository.registerDevice(subscription);
      rememberEndpoint(subscription.endpoint);
      setDevice({ kind: 'ready' });
    } catch (err) {
      if (err instanceof NotificationsBlockedError) setDevice({ kind: 'blocked' });
      else setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  if (!settings.notifyEnabled) {
    return <p className="text-muted text-xs">Sem aviso: ele está desligado na engrenagem desta tela.</p>;
  }
  if (!device) return null;

  const when = `todo dia ${dueDay}, às ${settings.notifyTime}`;
  if (device.kind === 'ready') {
    return (
      <p className="text-muted text-xs">
        O app avisa {when}
        {settings.repeatUntilLaunched ? ', e de novo até você lançar.' : '.'}
      </p>
    );
  }
  if (device.kind === 'off') {
    return (
      <div className="flex flex-col items-start gap-1">
        <p className="text-muted text-xs">Para receber o aviso {when}, ative as notificações.</p>
        <button
          type="button"
          disabled={busy}
          onClick={() => void enable(device.publicKey)}
          className="text-primary min-h-[36px] text-sm font-semibold disabled:opacity-50"
        >
          {busy ? 'Ativando…' : 'Ativar neste aparelho'}
        </button>
        {failed && (
          <p role="alert" className="text-danger text-xs">
            Não foi possível ativar. Tente pela engrenagem desta tela.
          </p>
        )}
      </div>
    );
  }
  return (
    <p className="text-muted text-xs">
      {device.kind === 'blocked'
        ? 'Sem aviso: as notificações estão bloqueadas neste navegador.'
        : 'Sem aviso neste aparelho: ative as notificações no celular, com o app instalado.'}
    </p>
  );
}
