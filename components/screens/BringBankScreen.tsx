'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal, preconnect } from 'react-dom';
import { LoaderCircle } from 'lucide-react';
import { registerBank, rememberReplaces } from '@/components/banks/bringBank';
import { PageHeader } from '@/components/layout/PageHeader';
import { ModuleGate } from '@/components/modules/ModuleGate';
import { banksRepository } from '@/lib/storage';
import { toStorageErrorMessage } from '@/lib/storage/errors';

/** The Meu Pluggy connector: one connection per bank the person authorizes at meu.pluggy.ai. */
const MEU_PLUGGY_CONNECTOR_ID = 200;

/** Pluggy's window is about 1 MB: on a weak signal it takes minutes, showing only a spinner. */
const SLOW_AFTER_MS = 12_000;

/**
 * "Trazer um banco": Pluggy's own window (Pluggy Connect), the only way the free plan brings one.
 * A page apart because only its address may show that window (`next.config.ts`); it is left by a
 * full load too, so the rest of the app goes back to its stricter rules.
 */
export function BringBankScreen() {
  return (
    <ModuleGate module="banks">
      <BringBank />
    </ModuleGate>
  );
}

const leave = () => window.location.replace('/bancos');

function BringBank() {
  const [error, setError] = useState<string | null>(null);
  /** The window is taking long to load: said over it, with a way out. */
  const [slow, setSlow] = useState(false);
  const started = useRef(false);

  const open = useCallback(async () => {
    setError(null);
    preconnect('https://connect.pluggy.ai');
    const timer = window.setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    try {
      const replaces = new URLSearchParams(window.location.search).get('troca');
      rememberReplaces(replaces);
      const [{ connectToken }, { PluggyConnect }] = await Promise.all([
        banksRepository.connect(replaces ?? undefined),
        import('pluggy-connect-sdk'),
      ]);
      let seen: string | null = null;
      let finishing = false;
      // As soon as the item exists the server follows it: the bank arrives even if this page dies.
      const see = (item: { id?: string } | undefined) => {
        if (!item?.id || item.id === seen) return;
        seen = item.id;
        void registerBank(item.id).catch(() => undefined);
      };
      const finish = async (item: { id: string }) => {
        finishing = true;
        try {
          await registerBank(item.id);
          leave();
        } catch (err) {
          setError(toStorageErrorMessage(err, 'O banco foi autorizado, mas não consegui guardar. Tente de novo.'));
        }
      };
      await new PluggyConnect({
        connectToken,
        connectorIds: [MEU_PLUGGY_CONNECTOR_ID],
        selectedConnectorId: MEU_PLUGGY_CONNECTOR_ID,
        includeSandbox: false,
        language: 'pt',
        theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
        onEvent: (payload) => see('item' in payload ? payload.item : undefined),
        onSuccess: ({ item }) => void finish(item),
        // The window explains its own errors; the item, if there is one, may still arrive.
        onError: ({ data }) => see(data?.item),
        onClose: () => {
          if (!finishing) leave();
        },
      }).init();
    } catch (err) {
      setError(toStorageErrorMessage(err, 'Não foi possível abrir a janela dos bancos.'));
    } finally {
      // `init` ends when Pluggy's page is up; until then only its spinner shows.
      window.clearTimeout(timer);
      setSlow(false);
    }
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void open();
  }, [open]);

  return (
    <div className="flex flex-1 flex-col gap-4 pb-10">
      <PageHeader title="Trazer um banco" backHref="/bancos" />
      {error ? (
        <div className="mx-4 flex flex-col gap-3">
          <p className="bg-danger-bg text-danger rounded-lg px-3 py-2 text-sm" role="alert">
            {error}
          </p>
          <button
            type="button"
            onClick={() => void open()}
            className="bg-primary text-primary-foreground min-h-[44px] rounded-lg px-4 font-semibold"
          >
            Tentar de novo
          </button>
          <button
            type="button"
            onClick={leave}
            className="border-border text-foreground min-h-[44px] rounded-lg border px-4 text-sm font-medium"
          >
            Voltar para Bancos
          </button>
        </div>
      ) : (
        <p className="text-muted flex flex-1 items-center justify-center gap-2 px-4 py-16 text-sm">
          <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden />
          Abrindo a janela da Pluggy…
        </p>
      )}
      {/* Last in the body, with the same top layer as Pluggy's window: it shows over it. */}
      {slow &&
        createPortal(
          <div
            role="status"
            className="bg-card text-foreground border-border fixed inset-x-4 bottom-[calc(env(safe-area-inset-bottom)+1rem)] z-[2147483647] flex flex-col gap-3 rounded-xl border p-4 shadow-lg"
          >
            <p className="text-sm font-semibold">A janela da Pluggy ainda está carregando</p>
            <p className="text-muted text-sm">
              Ela é pesada e a internet parece lenta agora. Espere mais um pouco ou tente num Wi-Fi.
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={leave}
                className="border-border min-h-[44px] flex-1 rounded-lg border px-4 text-sm font-medium"
              >
                Voltar
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="bg-primary text-primary-foreground min-h-[44px] flex-1 rounded-lg px-4 text-sm font-semibold"
              >
                Tentar de novo
              </button>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
