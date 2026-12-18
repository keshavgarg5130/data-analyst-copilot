/** Small typed wrappers around localStorage that never throw (private mode, quota, SSR). */

export const SESSION_KEY = 'dac.sessionId';
export const pinnedChartsKey = (sessionId: string) => `dac.pinnedCharts.${sessionId}`;
export const conversationKey = (sessionId: string) => `dac.conversation.${sessionId}`;

export function readJson<T>(key: string, isValid: (value: unknown) => value is T, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    const parsed: unknown = JSON.parse(raw);
    return isValid(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

export function writeJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage unavailable: state still works for the current page lifetime.
  }
}

export function removeKey(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
}
