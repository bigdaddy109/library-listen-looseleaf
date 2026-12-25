import { beforeEach, describe, expect, it } from "vitest";
import { implicitAuthUrl } from "./drive";
import {
  PENDING_KEY,
  SILENT_RETRY_MS,
  dropToken,
  finishRedirect,
  forgetAccount,
  freshToken,
  maySignInSilently,
  rememberAccount,
  setToken,
  startRedirect,
  tokenLeftMs,
} from "./session";

function fakeStore() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  };
}

const loc = { origin: "https://bigdaddy109.github.io", pathname: "/library-listen-looseleaf/" } as Location;

describe("token", () => {
  beforeEach(() => setToken(null));

  it("stops being used a minute before Google drops it", () => {
    setToken("hour", 3600, 1000);
    expect(freshToken(1000 + 3539_000)).toBe("hour");
    expect(freshToken(1000 + 3540_000)).toBeNull();
    expect(tokenLeftMs(1000)).toBe(3540_000);
  });

  it("drops only the token Google refused", () => {
    setToken("new");
    dropToken("old");
    expect(freshToken()).toBe("new");
    dropToken("new");
    expect(freshToken()).toBeNull();
  });
});

describe("going to Google and back", () => {
  it("comes back to the same place, once", () => {
    const store = fakeStore();
    const state = startRedirect({ silent: true, route: "#/book/hatchet", play: true }, store, 1000);
    expect(finishRedirect(state, true, store, 2000)).toEqual({ silent: true, route: "#/book/hatchet", play: true });
    expect(finishRedirect(state, true, store, 2000)).toBeNull();
    expect(store.map.has(PENDING_KEY)).toBe(false);
  });

  it("refuses an answer it did not ask for", () => {
    const store = fakeStore();
    startRedirect({ silent: false, route: "", play: false }, store, 1000);
    expect(finishRedirect("someone-else", true, store, 1000)).toBeNull();
    expect(finishRedirect("constructor", true, store, 1000)).toBeNull();
    expect(finishRedirect(undefined, true, store, 1000)).toBeNull();
  });

  it("goes by itself only after an earlier sign-in, with a network, and never in a loop", () => {
    const store = fakeStore();
    expect(maySignInSilently({ store, online: true, now: 50_000 })).toBe(false);
    rememberAccount("reader@example.com", store);
    expect(maySignInSilently({ store, online: false, now: 50_000 })).toBe(false);
    expect(maySignInSilently({ store, online: true, now: 50_000 })).toBe(true);
    const state = startRedirect({ silent: true, route: "", play: false }, store, 50_000);
    expect(maySignInSilently({ store, online: true, now: 50_000 + SILENT_RETRY_MS })).toBe(false);
    finishRedirect(state, false, store, 51_000);
    expect(maySignInSilently({ store, online: true, now: 52_000 })).toBe(false);
    const again = startRedirect({ silent: true, route: "", play: false }, store, 90_000);
    finishRedirect(again, true, store, 91_000);
    expect(maySignInSilently({ store, online: true, now: 92_000 })).toBe(true);
    forgetAccount(store);
    expect(maySignInSilently({ store, online: true, now: 500_000 })).toBe(false);
  });

  it("never writes a token to storage", () => {
    const store = fakeStore();
    rememberAccount("reader@example.com", store);
    const state = startRedirect({ silent: true, route: "#/", play: false }, store);
    setToken("secret-token");
    finishRedirect(state, true, store);
    expect(JSON.stringify([...store.map])).not.toContain("secret-token");
    setToken(null);
  });
});

describe("the address at Google", () => {
  it("asks for nothing on screen when it renews", () => {
    const url = new URL(implicitAuthUrl({ loc, state: "s", silent: true, account: "reader@example.com" }));
    expect(url.searchParams.get("prompt")).toBe("none");
    expect(url.searchParams.get("login_hint")).toBe("reader@example.com");
    expect(url.searchParams.get("state")).toBe("s");
    expect(url.searchParams.get("scope")).toBe("https://www.googleapis.com/auth/drive.readonly");
  });

  it("lets a first visit choose the account", () => {
    const url = new URL(implicitAuthUrl({ loc, state: "s" }));
    expect(url.searchParams.get("prompt")).toBe("select_account");
    expect(url.searchParams.has("login_hint")).toBe(false);
  });
});
