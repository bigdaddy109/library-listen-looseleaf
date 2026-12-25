/**
 * Keeps one Google sign-in going.
 *
 * The access token lives in memory only, and Google lets it work for about an hour.
 * What stays in localStorage is the account's email address (as a hint for Google) and,
 * for the seconds the page is away at Google, where to come back to. Never a token.
 */

export const ACCOUNT_KEY = "librarylisten.v2.account";
export const PENDING_KEY = "librarylisten.v2.signin";
export const SILENT_KEY = "librarylisten.v2.silentAt";

/** Stop using a token this long before Google does, so a request does not start on a dying one. */
export const TOKEN_SKEW_MS = 60_000;
/** Coming back to a paused page with less than this left gets a new token first. */
export const RENEW_WHEN_IDLE_MS = 5 * 60_000;
/** A silent attempt that never came back must not be repeated straight away. */
export const SILENT_RETRY_MS = 10_000;
const PENDING_MAX_MS = 60 * 60_000;

type Token = { value: string; expiresAt: number };
let memory: Token | null = null;

export function setToken(value: string | null, expiresInSeconds = 3600, now = Date.now()) {
  memory = value ? { value, expiresAt: now + expiresInSeconds * 1000 } : null;
  return memory?.value ?? null;
}

/** The token while it can still be used. Null once it is about to run out. */
export function freshToken(now = Date.now()) {
  return tokenLeftMs(now) > 0 ? (memory?.value ?? null) : null;
}

export function tokenLeftMs(now = Date.now()) {
  if (!memory) return 0;
  return Math.max(0, memory.expiresAt - TOKEN_SKEW_MS - now);
}

/** Google refused this token. A newer one that arrived meanwhile stays. */
export function dropToken(value: string) {
  if (memory && memory.value === value) memory = null;
}

type Kept = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function browserStore(): Kept | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function read(store: Kept | null, key: string) {
  try {
    return store?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function write(store: Kept | null, key: string, value: string | null) {
  try {
    if (!store) return false;
    if (value === null) store.removeItem(key);
    else store.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/** Null when nobody has signed in here. An empty string when the address is not known. */
export function rememberedAccount(store = browserStore()) {
  return read(store, ACCOUNT_KEY);
}

export function rememberAccount(email: string, store = browserStore()) {
  write(store, ACCOUNT_KEY, email);
}

export function forgetAccount(store = browserStore()) {
  write(store, ACCOUNT_KEY, null);
  write(store, PENDING_KEY, null);
  write(store, SILENT_KEY, null);
}

export type Return = {
  silent: boolean;
  /** Page hash to come back to, for example `#/book/hatchet`. */
  route: string;
  /** Playback was wanted when the page left. */
  play: boolean;
};

type PendingMap = Record<string, Return & { at: number }>;

function readPending(store: Kept | null, now: number): PendingMap {
  try {
    const map = JSON.parse(read(store, PENDING_KEY) || "{}") as PendingMap;
    return Object.fromEntries(Object.entries(map).filter(([, item]) => now - Number(item?.at) < PENDING_MAX_MS));
  } catch {
    return {};
  }
}

function nonce() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Call right before leaving for Google. The returned value travels as OAuth `state`. */
export function startRedirect(back: Return, store = browserStore(), now = Date.now()) {
  const state = nonce();
  const map = readPending(store, now);
  map[state] = { ...back, at: now };
  write(store, PENDING_KEY, JSON.stringify(map));
  if (back.silent) write(store, SILENT_KEY, String(now));
  return state;
}

/** Null when this page did not ask for the answer that came back. */
export function finishRedirect(state: string | undefined, ok: boolean, store = browserStore(), now = Date.now()): Return | null {
  const map = readPending(store, now);
  const found = state && Object.hasOwn(map, state) ? map[state] : undefined;
  if (!state || !found) return null;
  delete map[state];
  write(store, PENDING_KEY, Object.keys(map).length ? JSON.stringify(map) : null);
  if (ok) write(store, SILENT_KEY, null);
  return { silent: !!found.silent, route: String(found.route || ""), play: !!found.play };
}

/**
 * Whether the page may go to Google and back by itself.
 * It needs an earlier sign-in here, a network, and storage that works, so that it cannot loop.
 */
export function maySignInSilently({
  store = browserStore(),
  online = globalThis.navigator?.onLine !== false,
  now = Date.now(),
}: { store?: Kept | null; online?: boolean; now?: number } = {}) {
  if (!online || rememberedAccount(store) === null) return false;
  const last = Number(read(store, SILENT_KEY)) || 0;
  return now - last > SILENT_RETRY_MS;
}
