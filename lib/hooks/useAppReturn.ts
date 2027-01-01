'use client';

import { useEffect, useRef } from 'react';
import { MONTHS_CLOSED_AGAIN_EVENT } from '@/lib/storage/reopenMonths';

/** What the service worker posts after a notification button saved something (`runAction` in sw.js). */
export const DATA_CHANGED_MESSAGE = 'capital:data-changed';

/** `visibilitychange` and `pageshow` arrive together when a page comes back from memory. */
const SAME_RETURN_MS = 1000;

/**
 * Runs `onReturn` when the app comes back to the screen, and when a notification button saved
 * something behind it. An installed app stays in memory for days: without this, what is on screen
 * is what was read when it was opened — before a bill paid from a notification, an expense made on
 * another device, or the turn of the month. Also when closed months opened for one entry are closed
 * again (`withMonthsOpen`): what was read meanwhile saw them open.
 *
 * What runs here reads silently: no "Carregando…", no error over data that is already on screen,
 * nothing that closes or clears an open form.
 */
export function useAppReturn(onReturn: () => void) {
  const latest = useRef(onReturn);
  useEffect(() => {
    latest.current = onReturn;
  });

  useEffect(() => {
    let last = -SAME_RETURN_MS;
    const returned = () => {
      if (document.visibilityState !== 'visible') return;
      const now = performance.now();
      if (now - last < SAME_RETURN_MS) return;
      last = now;
      latest.current();
    };
    // The first `pageshow` is the page opening, which already reads everything.
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) returned();
    };
    const onMessage = (event: MessageEvent) => {
      if ((event.data as { type?: unknown } | null)?.type === DATA_CHANGED_MESSAGE) latest.current();
    };

    const worker = 'serviceWorker' in navigator ? navigator.serviceWorker : undefined;
    document.addEventListener('visibilitychange', returned);
    window.addEventListener('pageshow', onPageShow);
    const closedAgain = () => latest.current();
    window.addEventListener(MONTHS_CLOSED_AGAIN_EVENT, closedAgain);
    worker?.addEventListener?.('message', onMessage);
    return () => {
      document.removeEventListener('visibilitychange', returned);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener(MONTHS_CLOSED_AGAIN_EVENT, closedAgain);
      worker?.removeEventListener?.('message', onMessage);
    };
  }, []);
}
