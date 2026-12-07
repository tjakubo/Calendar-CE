// One copy of the app per browser profile at a time.
//
// Every copy keeps its stores in memory and writes them back whole whenever
// something changes: the calendar list (`calendar.data`), the settings, all
// items of a calendar at once (IndexedDB). Nothing reads back what another
// copy wrote. Two copies side by side would write each other's changes away:
// a calendar made in one tab, or moved there from another place, would be
// gone after the other tab's next save, and so would items added to the same
// calendar. (`./tabs` keeps a tab from putting back an account that another
// one removed; this keeps a second copy from running at all.)
//
// So a page runs the app only while it holds the lock named here. Any other
// page of the same site says that the app is open elsewhere, starts by itself
// once the copy before it is gone, and can ask that copy to give way. The
// copy asked loads again, and from then on waits like any other page. It
// holds the lock until it is gone, so its last write lands before the next
// copy reads anything. A copy that does not answer (the browser froze it)
// has the lock taken from it after a few seconds, and loads again as soon as
// it runs.
//
// A page that waits may also take over by itself, as soon as the person uses
// it (`whenActive`; whether to is decided by the caller). A copy that was taken
// over from while the person was using it (`yielded`) does not do that when it
// loads again: it would take the app straight back, and the two would pass it
// between them for good. It waits, with the button, like any other page. A
// copy that was in the background is taken over from quietly, and takes the app
// back when the person comes to it.
//
// This module loads nothing else of the app: a page that waits must not have
// read what the copy that runs is still changing.

const LOCK = 'calendar-app';
const CHANNEL = 'calendar-app';
const GIVE_WAY = 'give-way';
/** Kept in sessionStorage, which a page keeps when it loads again: this copy was taken over from while in use. */
const REPLACED_MARK = 'calendar-app-replaced';

/** Whether the person is looking at this page: visible, and the window in front. */
export function isActive(): boolean {
  try {
    return document.visibilityState === 'visible' && document.hasFocus();
  } catch {
    return false;
  }
}

/**
 * Runs `run` once, as soon as this page is in use: now if it is, else when the
 * person comes to it. Returns a function that cancels it.
 */
export function whenActive(run: () => void): () => void {
  if (isActive()) {
    run();
    return () => {};
  }
  const stop = () => {
    document.removeEventListener('visibilitychange', check);
    window.removeEventListener('focus', check);
  };
  function check() {
    if (!isActive()) return;
    stop();
    run();
  }
  document.addEventListener('visibilitychange', check);
  window.addEventListener('focus', check);
  return stop;
}

function markReplaced(): void {
  try {
    sessionStorage.setItem(REPLACED_MARK, '1');
  } catch {
    // Without it this copy may take the app back once, which it can be told off for by the user.
  }
}

/** Whether this page is the one that was taken over from while in use, loading again; the mark is used up by asking. */
function consumeReplacedMark(): boolean {
  try {
    const marked = sessionStorage.getItem(REPLACED_MARK) === '1';
    if (marked) sessionStorage.removeItem(REPLACED_MARK);
    return marked;
  } catch {
    return false;
  }
}

/** How long the copy that runs has to give way before the lock is taken from it. */
export const TAKE_OVER_MS = 5000;

export interface InstanceOptions {
  /**
   * Another page runs the app. Shown until `ready` resolves, with a way to
   * `takeOver`. `yielded`: this page ran the app while the person used it,
   * until another took over, and has loaded again, so it must not take it back
   * by itself.
   */
  onWaiting: (info: { yielded: boolean }) => void;
  /** This page ran the app and another one took over: it must stop at once. Loads the page again unless given. */
  onReplaced?: () => void;
  /** The browser's lock manager; null where there is none to use (the Android app is one copy by itself). */
  locks?: LockManager | null;
}

export interface Instance {
  /** Resolves once this page may run the app, and from then on it holds it. */
  ready: Promise<void>;
  /** Asks the page that runs the app to give way to this one. */
  takeOver: () => void;
}

function browserLocks(): LockManager | null {
  try {
    return typeof navigator !== 'undefined' && navigator.locks ? navigator.locks : null;
  } catch {
    return null;
  }
}

/**
 * Claims the app for this page. Without Web Locks or a BroadcastChannel
 * (older browsers) every page runs, as before there was this.
 */
export function claimInstance(options: InstanceOptions): Instance {
  const locks = options.locks === undefined ? browserLocks() : options.locks;
  if (!locks || typeof BroadcastChannel === 'undefined') return { ready: Promise.resolve(), takeOver: () => {} };
  const yielded = consumeReplacedMark();
  const replaced = () => {
    // Taken over from in the background is no reason to stay away when the person comes back.
    if (isActive()) markReplaced();
    (options.onReplaced ?? (() => window.location.reload()))();
  };

  let granted = false;
  let asked = false;
  let resolveReady!: () => void;
  const ready = new Promise<void>((resolve) => (resolveReady = resolve));

  /** Holds the lock for as long as the page is there, and listens for a page that wants it. */
  const hold = (lock: Lock | null): Promise<void> | undefined => {
    if (!lock || granted) return undefined;
    granted = true;
    const channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = (event: MessageEvent<unknown>) => {
      if ((event.data as { type?: unknown } | null)?.type !== GIVE_WAY) return;
      channel.close();
      replaced();
    };
    resolveReady();
    return new Promise<void>(() => {});
  };

  /** The lock was taken from this page (`steal`): what runs here must stop. */
  const lost = () => {
    if (granted) replaced();
  };

  void locks
    .request(LOCK, { ifAvailable: true }, (lock) => {
      if (lock) return hold(lock);
      options.onWaiting({ yielded });
      // Waits its turn: starts by itself once the copy before it is gone.
      void locks.request(LOCK, hold).catch(lost);
      return undefined;
    })
    .catch(lost);

  const takeOver = () => {
    if (granted || asked) return;
    asked = true;
    const channel = new BroadcastChannel(CHANNEL);
    channel.postMessage({ type: GIVE_WAY });
    channel.close();
    setTimeout(() => {
      if (!granted) void locks.request(LOCK, { steal: true }, hold).catch(lost);
    }, TAKE_OVER_MS);
  };

  return { ready, takeOver };
}
