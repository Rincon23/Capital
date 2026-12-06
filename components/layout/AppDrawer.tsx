'use client';

import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type Ref,
  type RefObject,
} from 'react';
import { LayoutGrid, List, Server, Settings, ShieldCheck, X } from 'lucide-react';
import type { ModuleKey, Month } from '@/lib/budget';
import { moduleDefinition, moreItems, navEntry } from '@/lib/modules';
import type { NotificationCategory } from '@/lib/notifications';
import { getStoredMoreLayout, setStoredMoreLayout, type MoreLayout } from '@/lib/storage/preferences';
import { MoreMenu, type MoreMenuSection } from '@/components/layout/MoreMenu';
import { MODULE_VISUALS } from '@/components/modules/visuals';
import { useNotifications } from '@/components/notifications/NotificationsProvider';
import { useAuth } from '@/components/providers/AuthProvider';
import { MissionsCard } from '@/components/missions/MissionsCard';
import { useSettings } from '@/components/providers/SettingsProvider';
import { popSheetEntry, pushSheetEntry, registerSheet } from '@/components/ui/sheetHistory';
import { BACK_MS, COMMIT_VELOCITY, EASE, IN_MS, MIN_FLICK_DISTANCE } from './swipePhysics';
import { useDirectionalDrag } from './useDirectionalDrag';

/** Which app icons carry a count of unread notifications, and which category counts toward it. */
const MODULE_NOTIFICATION_CATEGORY: Partial<Record<ModuleKey, NotificationCategory>> = {
  reminders: 'reminder',
  recurring: 'recurring',
};

/** How much of its width the menu has to travel (pushed right) to close. */
export const DRAWER_COMMIT_FRACTION = 0.25;

/** Whether a drag of `distance` px at `speed` px/ms opens (or closes) a panel `size` px long. */
export function drawerCommits(distance: number, size: number, speed: number): boolean {
  return (
    distance > size * DRAWER_COMMIT_FRACTION || (speed > COMMIT_VELOCITY && distance > MIN_FLICK_DISTANCE)
  );
}

/** If the page a tapped app opens takes this long to show, the menu gets out of the way anyway. */
const NAVIGATION_FALLBACK_MS = 1500;

/**
 * Which notification categories have something unread to show in the menu, as counts on the icons
 * of the apps (Lembretes, Contas do mês) and on Administração for the server's owner.
 */
function useMenuCategories(): Set<NotificationCategory> {
  const { user } = useAuth();
  const { settings } = useSettings();
  const categories = new Set<NotificationCategory>();
  for (const key of moreItems(settings).flatMap((group) => group.keys)) {
    const category = MODULE_NOTIFICATION_CATEGORY[key];
    if (category) categories.add(category);
  }
  if (user.owner) categories.add('system');
  return categories;
}

/** Everything unread the menu shows on its icons, added up: the count on the ☰ button. */
export function useMenuUnread(): number {
  const categories = useMenuCategories();
  const { snapshot } = useNotifications();
  return snapshot?.notifications.filter((n) => categories.has(n.category) && !n.readAt).length ?? 0;
}

export interface AppDrawerHandle {
  /** Opens it with a slide (a tap on the ☰ button, an old link to /mais). */
  open: () => void;
}

/**
 * The menu (the ☰ at the top right of the Início), which used to be the "Mais" tab and then the
 * app drawer under the up-arrow: the account, every module (with the unread count of Lembretes on
 * its icon), Privacidade, Configurações and, for the server's owner, Administração. A panel that
 * comes in from the right over a blurred backdrop, like the side menu of a phone app.
 *
 * Open, it is a dialog: it keeps the focus inside, the phone's back button closes it (its own
 * history entry, see `sheetHistory.ts`), and so do Esc, the "×", a tap outside it and pushing it
 * back to the right (it follows the finger). Tapping an app opens it, and the menu goes with the
 * Início.
 */
export function AppDrawer({
  ref,
  month,
  onClosed,
}: {
  ref?: Ref<AppDrawerHandle>;
  /** The month the module screens open on: the one the Início is showing. */
  month: Month;
  /** It finished closing: the focus goes back to the ☰ button. */
  onClosed?: () => void;
}) {
  const [mounted, setMounted] = useState(false);
  /** Settled open: a history entry of its own and the focus inside. */
  const [settled, setSettled] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const backdrop = useRef<HTMLDivElement>(null);
  /** Set by `open` before the panel exists: it slides in as soon as it mounts. */
  const pendingOpen = useRef(false);
  const entry = useRef<string | null>(null);
  const timer = useRef<number | null>(null);

  const width = useCallback(() => panel.current?.offsetWidth ?? window.innerWidth, []);

  /** Puts the panel `hidden` px off the right edge (0: all in), sliding there over `ms`. */
  const place = useCallback(
    (hidden: number, ms = 0) => {
      const el = panel.current;
      if (!el) return;
      const transition = ms > 0 ? `${ms}ms ${EASE}` : null;
      el.style.transition = transition ? `transform ${transition}` : 'none';
      el.style.transform = `translate3d(${hidden}px, 0, 0)`;
      if (backdrop.current) {
        backdrop.current.style.transition = transition ? `opacity ${transition}` : 'none';
        backdrop.current.style.opacity = String(Math.max(0, Math.min(1, 1 - hidden / width())));
      }
    },
    [width],
  );

  const later = useCallback((ms: number, run: () => void) => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      run();
    }, ms);
  }, []);

  const slideOpen = useCallback(() => {
    place(0, IN_MS);
    later(IN_MS, () => setSettled(true));
  }, [place, later]);

  /** Slides away. `popEntry: false` when its history entry is already gone (the back button took it). */
  const close = useCallback(
    (popEntry = true) => {
      if (popEntry && entry.current) popSheetEntry(entry.current);
      entry.current = null;
      setSettled(false);
      place(width(), BACK_MS);
      later(BACK_MS, () => {
        setMounted(false);
        onClosed?.();
      });
    },
    [place, width, later, onClosed],
  );

  useImperativeHandle(
    ref,
    () => ({
      open: () => {
        if (panel.current) return slideOpen();
        pendingOpen.current = true;
        setMounted(true);
      },
    }),
    [slideOpen],
  );

  // First frame of a freshly mounted menu: off the right edge, then the slide in.
  useLayoutEffect(() => {
    if (!mounted || !pendingOpen.current) return;
    pendingOpen.current = false;
    place(width());
    // The start position has to be laid out before the slide can run from it.
    void panel.current?.offsetWidth;
    slideOpen();
  }, [mounted, place, width, slideOpen]);

  // The latest `close`, so the Início re-rendering under an open menu pushes no history entry of
  // its own: one on top of a sheet opened from here, and the back button would close the menu.
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });

  // Open for good: the back button closes it.
  useEffect(() => {
    if (!settled) return;
    entry.current = pushSheetEntry();
    return registerSheet({
      get entry() {
        return entry.current ?? '';
      },
      onBack: () => closeRef.current(false),
    });
  }, [settled]);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  if (!mounted) return null;
  return (
    <div className="fixed inset-0 z-50">
      <div
        ref={backdrop}
        aria-hidden
        className="absolute inset-0 bg-black/30 opacity-0 backdrop-blur-sm"
        onClick={() => close()}
      />
      <DrawerPanel
        panelRef={panel}
        month={month}
        settled={settled}
        onClose={() => close()}
        onDrag={(distance) => place(distance)}
        onDragEnd={(distance, speed) => {
          if (drawerCommits(distance, width(), speed)) close();
          else place(0, BACK_MS);
        }}
        onNavigate={() => later(NAVIGATION_FALLBACK_MS, () => close())}
      />
    </div>
  );
}

function DrawerPanel({
  panelRef,
  month,
  settled,
  onClose,
  onDrag,
  onDragEnd,
  onNavigate,
}: {
  panelRef: RefObject<HTMLDivElement | null>;
  month: Month;
  settled: boolean;
  onClose: () => void;
  onDrag: (distance: number) => void;
  onDragEnd: (distance: number, speed: number) => void;
  onNavigate: () => void;
}) {
  const { user } = useAuth();
  const { settings } = useSettings();
  const { snapshot } = useNotifications();
  const categories = useMenuCategories();
  // Mounted only in the browser (it opens on a gesture), so the device's choice is read directly.
  const [layout, setLayout] = useState<MoreLayout>(getStoredMoreLayout);
  const closeButton = useRef<HTMLButtonElement>(null);

  // Pushed back to the right: the menu follows the finger and closes. Scrolling the list stays a
  // scroll (the drag only takes a movement that goes more sideways than up or down).
  const { wasDragged } = useDirectionalDrag(panelRef, {
    direction: 'right',
    onMove: onDrag,
    onEnd: onDragEnd,
  });

  useEffect(() => {
    if (settled) closeButton.current?.focus({ preventScroll: true });
  }, [settled]);

  function toggleLayout() {
    const next: MoreLayout = layout === 'grid' ? 'list' : 'grid';
    setLayout(next);
    setStoredMoreLayout(next);
  }

  /** Esc closes; Tab goes round inside the menu instead of reaching the Início under it. */
  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== 'Tab' || !panelRef.current) return;
    const focusable = Array.from(
      panelRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    );
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  const unread = (category: NotificationCategory): number =>
    categories.has(category)
      ? (snapshot?.notifications.filter((n) => n.category === category && !n.readAt).length ?? 0)
      : 0;

  const sections: MoreMenuSection[] = [
    ...moreItems(settings).map((group) => ({
      title: group.label,
      // Missões is its card here (level, bar and the next missions), not an icon.
      content: group.keys.includes('missions') ? <MissionsCard onNavigate={onNavigate} /> : undefined,
      items: group.keys
        .filter((key) => key !== 'missions')
        .map((key) => {
          const category = MODULE_NOTIFICATION_CATEGORY[key];
          return {
            key,
            label: moduleDefinition(key).name,
            description: moduleDefinition(key).tagline,
            icon: MODULE_VISUALS[key].icon,
            tone: MODULE_VISUALS[key].tone,
            href: navEntry(key).href(month),
            badge: category ? unread(category) : 0,
          };
        }),
    })),
    {
      title: 'Ajustes',
      items: [
        {
          key: 'privacidade',
          label: 'Privacidade',
          description: 'Como o Capital + trata os seus dados',
          icon: ShieldCheck,
          tone: 'green',
          href: '/privacidade',
        },
        {
          key: 'configuracoes',
          label: 'Configurações',
          description: 'Conta, tema e backup',
          icon: Settings,
          tone: 'neutral',
          href: '/configuracoes',
        },
        // Only whoever runs the server (OWNER_EMAIL) sees it; for anyone else the page is a 404.
        ...(user.owner
          ? [
              {
                key: 'admin',
                label: 'Administração',
                description: 'Saúde do servidor, testes, contas e acessos',
                icon: Server,
                tone: 'amber' as const,
                href: '/admin',
                // Server warnings (a test that failed, the board heating up) land in the bell as "system".
                badge: unread('system'),
              },
            ]
          : []),
      ],
    },
  ];

  const ToggleIcon = layout === 'grid' ? List : LayoutGrid;

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-menu-title"
      onKeyDown={handleKeyDown}
      // The click a mouse leaves at the end of a drag is the drag's, not a tap on what is under it.
      onClickCapture={(event) => {
        if (!wasDragged()) return;
        event.preventDefault();
        event.stopPropagation();
      }}
      className="bg-background border-border absolute inset-y-0 right-0 flex w-[min(88vw,26rem)] flex-col border-l shadow-2xl"
      style={{ transform: 'translate3d(100%, 0, 0)', paddingTop: 'env(safe-area-inset-top)' }}
    >
      <div className="flex shrink-0 items-center justify-between gap-2 py-2 pr-2 pl-4">
        <h2 id="app-menu-title" className="text-foreground text-lg font-semibold">
          Menu
        </h2>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={toggleLayout}
            aria-label={layout === 'grid' ? 'Ver em lista' : 'Ver em grade'}
            className="text-muted hover:text-foreground hover:bg-card flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors"
          >
            <ToggleIcon aria-hidden className="h-5 w-5" />
          </button>
          <button
            ref={closeButton}
            type="button"
            onClick={onClose}
            aria-label="Fechar o menu"
            className="text-muted hover:text-foreground hover:bg-card flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors"
          >
            <X aria-hidden className="h-6 w-6" />
          </button>
        </div>
      </div>
      <div
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-10"
        style={{ paddingBottom: 'calc(2.5rem + env(safe-area-inset-bottom))' }}
      >
        <MoreMenu
          user={{ name: user.name, email: user.email }}
          sections={sections}
          layout={layout}
          onNavigate={onNavigate}
        />
      </div>
    </div>
  );
}
