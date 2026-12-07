// Whether a page that finds the app running in another tab takes over at once,
// without waiting for "Use here". Each person's own choice (Settings, kept
// with the other settings) wins; without one, the operator's default, which
// the server wrote into the page (CALENDAR_AUTO_TAKEOVER in server/server.mjs).
//
// Read straight from what the page holds, not through the settings store: the
// page that waits loads none of the app's stores (see ./instance.ts). One
// flag read from storage cannot interfere with the copy that runs.

/** The meta tag the server writes its defaults for settings into (DEFAULTS_META in server/server.mjs). */
const DEFAULTS_META = 'calendar-defaults';
/** Where the settings store keeps its state (src/store/settings.ts). */
const SETTINGS_KEY = 'calendar.settings';

/** The operator's default, as the server wrote it into the page. */
export function servedAutoTakeOver(doc: Pick<Document, 'querySelector'> | undefined = globalThis.document): boolean {
  const content = doc?.querySelector(`meta[name="${DEFAULTS_META}"]`)?.getAttribute('content');
  if (!content) return false;
  try {
    return (JSON.parse(content) as { autoTakeOver?: unknown } | null)?.autoTakeOver === true;
  } catch {
    return false;
  }
}

/** The choice this browser's user made in Settings; undefined when there is none. */
export function ownAutoTakeOver(storage: Pick<Storage, 'getItem'> | undefined = safeLocalStorage()): boolean | undefined {
  try {
    const stored = storage?.getItem(SETTINGS_KEY);
    if (!stored) return undefined;
    const value = (JSON.parse(stored) as { state?: { autoTakeOver?: unknown } } | null)?.state?.autoTakeOver;
    return typeof value === 'boolean' ? value : undefined;
  } catch {
    return undefined;
  }
}

/** Whether to take over at once: the user's own choice, else the operator's default, else no. */
export function wantsAutoTakeOver(storage?: Pick<Storage, 'getItem'>, doc?: Pick<Document, 'querySelector'>): boolean {
  return ownAutoTakeOver(storage) ?? servedAutoTakeOver(doc);
}

function safeLocalStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}
