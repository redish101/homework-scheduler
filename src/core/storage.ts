import type { SessionState } from "./session";
import type { SessionSummary } from "./session";

const SESSION_KEY = "hw-scheduler/v1/session";
const HISTORY_KEY = "hw-scheduler/v1/history";

function safeGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* private mode / quota: the app still works, it just forgets */
  }
}

export function loadSession(): SessionState | null {
  const raw = safeGet(SESSION_KEY);
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as SessionState;
    if (!s || s.version !== 2 || !Array.isArray(s.tasks)) return null;
    return s;
  } catch {
    return null;
  }
}

export function saveSession(s: SessionState): void {
  safeSet(SESSION_KEY, JSON.stringify(s));
}

export function clearSession(): void {
  try {
    window.localStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}

export function loadHistory(): SessionSummary[] {
  const raw = safeGet(HISTORY_KEY);
  if (!raw) return [];
  try {
    const list = JSON.parse(raw) as SessionSummary[];
    return Array.isArray(list) ? list.slice(-40) : [];
  } catch {
    return [];
  }
}

export function saveHistory(list: SessionSummary[]): void {
  safeSet(HISTORY_KEY, JSON.stringify(list.slice(-40)));
}

export function clearHistory(): void {
  try {
    window.localStorage.removeItem(HISTORY_KEY);
  } catch {
    /* ignore */
  }
}
