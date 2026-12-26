import { expect, test, type Page } from "@playwright/test";

const HOME = "/library-listen-looseleaf/";
const SIGN_IN = "用 Google 登入";

type Log = { asked: { prompt: string | null; hint: string | null }[]; media: { id: string; ok: boolean }[] };

async function google(page: Page, want: Record<string, unknown> = {}) {
  const res = await page.request.post("/fake/control", { data: want });
  return (await res.json()) as Log;
}

const shelf = (page: Page) => page.getByText("你的 Library", { exact: true });
const openBook = (page: Page) => page.getByRole("button", { name: "Hatchet", exact: true }).last().click();
const chapter = (page: Page, name: string) => page.getByRole("button", { name: new RegExp(name) }).first();

const sound = (page: Page) =>
  page.evaluate(() => {
    const el = document.querySelector("audio");
    return { src: el?.src ?? "", at: el?.currentTime ?? 0, paused: el?.paused ?? true, error: el?.error?.code ?? 0 };
  });

async function signIn(page: Page) {
  await page.goto(HOME);
  await page.getByRole("button", { name: SIGN_IN }).click();
  await expect(shelf(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "Hatchet", exact: true }).last()).toBeVisible();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("librarylisten.v2.account"))).toBe("reader@example.com");
}

test.beforeEach(async ({ page }) => {
  await google(page, { reset: true });
});

test("one sign-in survives a reload and a new visit, in the same place", async ({ page, context }) => {
  await signIn(page);
  await openBook(page);
  await expect(chapter(page, "The Lake")).toBeVisible();
  await page.reload();
  await expect(chapter(page, "The Lake")).toBeVisible();
  await expect(page).toHaveURL(/#\/book\//);
  const { asked } = await google(page);
  expect(asked).toEqual([
    { prompt: "select_account", hint: null },
    { prompt: "none", hint: "reader@example.com" },
  ]);

  const kept = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
  expect(kept).not.toContain("secret-");
  expect(page.url()).not.toContain("secret-");

  const later = await context.newPage();
  await page.close();
  await later.goto(HOME);
  await expect(shelf(later)).toBeVisible();
  await expect(later.getByRole("button", { name: SIGN_IN })).toHaveCount(0);
});

test("a first visit stays on the demo shelf and does not go to Google", async ({ page }) => {
  await page.goto(HOME);
  await expect(page.getByRole("button", { name: SIGN_IN })).toBeVisible();
  await page.waitForTimeout(500);
  expect((await google(page)).asked).toEqual([]);
});

test("when Google wants a click it asks once, and the click goes back to the book", async ({ page }) => {
  await signIn(page);
  await openBook(page);
  await expect(chapter(page, "The Lake")).toBeVisible();
  await google(page, { signedIn: false });
  await page.reload();
  await expect(page.getByText("Google 要你再登入一次")).toBeVisible();
  await page.waitForTimeout(1500);
  expect((await google(page)).asked).toHaveLength(2);
  await page.getByRole("button", { name: SIGN_IN }).first().click();
  await expect(chapter(page, "The Lake")).toBeVisible();
  await expect(page).toHaveURL(/#\/book\//);
});

test("the worker gets the token back after the browser stopped it", async ({ page }) => {
  await signIn(page);
  const status = await page.evaluate(async () => {
    const worker = navigator.serviceWorker.controller;
    worker?.postMessage({ type: "librarylisten-token", token: "" });
    const res = await fetch("drive-media/one?name=01.mp3", { headers: { Range: "bytes=0-9" } });
    return [res.status, (await res.arrayBuffer()).byteLength];
  });
  expect(status).toEqual([206, 10]);
});

async function listenPastTheToken(page: Page) {
  page.on("console", (message) => {
    if (message.type() === "warning") console.log(message.text());
  });
  await google(page, { reset: true, expiresIn: 100 });
  await page.addInitScript(() => localStorage.setItem("librarylisten.v2.playbackMode", "continue"));
  await signIn(page);
  await openBook(page);
  await chapter(page, "The Lake").click();
  await expect.poll(async () => (await sound(page)).at, { timeout: 20_000 }).toBeGreaterThan(1);
  await expect.poll(async () => (await sound(page)).src, { timeout: 20_000 }).toContain("blob:");
  /* The change-over keeps the place. It happens about ten seconds in. */
  await expect.poll(async () => (await sound(page)).at, { timeout: 5_000 }).toBeGreaterThan(5);

  await google(page, { signedIn: false, endTokens: true });
  await expect(page.getByRole("button", { name: /2\. The Crash/ })).toHaveAttribute("data-variant", "default", { timeout: 40_000 });
  const start = (await sound(page)).at;
  await expect.poll(async () => (await sound(page)).at, { timeout: 20_000 }).toBeGreaterThan(start + 1);
  const now = await sound(page);
  expect(now).toMatchObject({ paused: false, error: 0 });
  expect(now.src).toContain("blob:");
}

test("playback goes on into the next chapter after the token ran out", async ({ playwright, browserName }, info) => {
  test.setTimeout(120_000);
  const { defaultBrowserType: _, ...device } = info.project.use as Record<string, unknown>;
  const context = await playwright[browserName].launchPersistentContext(info.outputPath("profile"), device);
  try {
    await listenPastTheToken(context.pages()[0] ?? (await context.newPage()));
  } finally {
    await context.close();
  }
});

test("a private window plays on after the token ran out too", async ({ page }) => {
  test.setTimeout(120_000);
  await listenPastTheToken(page);
});

test("pressing a chapter after the token ran out renews it and lands on the player", async ({ page }) => {
  await google(page, { expiresIn: 62 });
  await signIn(page);
  await openBook(page);
  await expect(chapter(page, "The Crash")).toBeVisible();
  await page.waitForTimeout(2500);
  await google(page, { expiresIn: 3600, endTokens: true });
  await chapter(page, "The Crash").click();
  await expect(page).toHaveURL(/#\/player\//);
  await expect(page.locator('[data-screen="player"]')).toContainText("The Crash");
  const { asked } = await google(page);
  expect(asked.at(-1)?.prompt).toBe("none");
  if ((await sound(page)).paused) await page.getByRole("button", { name: "播放", exact: true }).first().click();
  await expect.poll(async () => (await sound(page)).at, { timeout: 20_000 }).toBeGreaterThan(1);
});

const SAVED = {
  chapterId: "02 - The Crash.mp3",
  positionSeconds: 8,
  chapterDurationSeconds: 25,
  updatedAt: "2026-12-20T00:00:00.000Z",
};

/** The book was stopped 8 seconds into its second chapter, on an earlier visit. */
async function stoppedEarlier(page: Page) {
  await page.addInitScript((spot) => {
    const key = "librarylisten.v2.progress";
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, JSON.stringify({ "hatchet/hatchet": { ...spot, chapters: { [spot.chapterId]: spot } } }));
  }, SAVED);
}

const resume = (page: Page) => page.getByRole("button", { name: "繼續聽 Hatchet", exact: true });

test("one press on continue plays from the saved spot, and the shelf stays", async ({ page }) => {
  await stoppedEarlier(page);
  await signIn(page);
  expect((await sound(page)).paused).toBe(true);
  await resume(page).click();
  await expect.poll(async () => (await sound(page)).at, { timeout: 20_000 }).toBeGreaterThan(9);
  expect(await savedSpot(page)).toBeGreaterThanOrEqual(8);
  expect(await sound(page)).toMatchObject({ paused: false, error: 0 });
  await expect(page.locator('[data-screen="shelf"]')).toBeVisible();
  const mini = page.locator("[data-mini-player]");
  await expect(mini).toContainText("The Crash");
  await expect(mini.getByRole("radio")).toHaveCount(0);

  await page.getByRole("button", { name: "暫停 Hatchet", exact: true }).click();
  await expect.poll(async () => (await sound(page)).paused).toBe(true);
  const stopped = (await sound(page)).at;
  await resume(page).click();
  await expect.poll(async () => (await sound(page)).at, { timeout: 20_000 }).toBeGreaterThan(stopped + 0.5);

  await mini.getByRole("button", { name: "展開播放器" }).click();
  await expect(page.locator("[data-player-sheet]").getByRole("radio")).toHaveCount(2);
});

/** What Safari sometimes does: the file is ready, its length is 0, and a jump lands on 0. */
async function lengthComesLate(page: Page, everOnFirstLoad: boolean) {
  await page.addInitScript((ever) => {
    const media = HTMLMediaElement.prototype;
    const duration = Object.getOwnPropertyDescriptor(media, "duration")!;
    const time = Object.getOwnPropertyDescriptor(media, "currentTime")!;
    let loads = 0;
    let known = false;
    document.addEventListener("loadstart", () => void (known = ++loads > 1 && ever ? true : false), true);
    document.addEventListener(
      "loadedmetadata",
      (event) => {
        if (ever) return;
        setTimeout(() => {
          known = true;
          event.target?.dispatchEvent(new Event("durationchange"));
        }, 400);
      },
      true,
    );
    Object.defineProperty(media, "duration", { get() { return known ? duration.get!.call(this) : 0; } });
    Object.defineProperty(media, "currentTime", {
      get() { return time.get!.call(this); },
      set(value) { time.set!.call(this, known ? value : 0); },
    });
  }, everOnFirstLoad);
}

const savedSpot = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("librarylisten.v2.progress") ?? "{}")["hatchet/hatchet"].positionSeconds as number);

for (const [name, never] of [["comes late", false], ["never comes on the first load", true]] as const) {
  test(`the saved spot is kept when the length of the file ${name}`, async ({ page }) => {
    await lengthComesLate(page, never);
    await stoppedEarlier(page);
    await signIn(page);
    await resume(page).click();
    const spots: number[] = [];
    await expect
      .poll(async () => {
        spots.push(await savedSpot(page));
        return (await sound(page)).at;
      }, { timeout: 20_000, intervals: [100] })
      .toBeGreaterThan(9.5);
    expect(Math.min(...spots)).toBeGreaterThanOrEqual(8);
  });
}

test("continue renews the sign-in when the token ran out", async ({ page }) => {
  await stoppedEarlier(page);
  await google(page, { expiresIn: 62 });
  await signIn(page);
  await page.waitForTimeout(2500);
  await google(page, { expiresIn: 3600, endTokens: true });
  await resume(page).click();
  await expect(page).toHaveURL(/#\/player\//);
  await expect(page.locator('[data-screen="player"]')).toContainText("The Crash");
  const { asked } = await google(page);
  expect(asked.at(-1)?.prompt).toBe("none");
  /* The browser may want a press of Play after coming back. */
  const play = page.locator('[data-screen="player"]').getByRole("button", { name: "播放", exact: true });
  await expect(async () => {
    if (await play.isVisible()) await play.click({ timeout: 1000 });
    expect((await sound(page)).at).toBeGreaterThan(9);
  }).toPass({ timeout: 20_000, intervals: [2000] });
});

test("signing out forgets the account and does not come back by itself", async ({ page }) => {
  await signIn(page);
  await page.getByRole("button", { name: "選單" }).click();
  await page.getByRole("button", { name: "登出" }).click();
  await expect(page.getByRole("button", { name: SIGN_IN })).toBeVisible();
  const before = (await google(page)).asked.length;
  await page.reload();
  await expect(page.getByRole("button", { name: SIGN_IN })).toBeVisible();
  await page.waitForTimeout(500);
  expect((await google(page)).asked).toHaveLength(before);
});

test("the home screen gets a picture and a short name", async ({ page }) => {
  await page.goto(HOME);
  await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute("content", "聽書");
  const sizes = await page.evaluate(async () => {
    const size = async (src: string) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      return img.naturalWidth;
    };
    const touch = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]')!.href;
    const manifest = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')!.href;
    const { icons } = await (await fetch(manifest)).json();
    return [await size(touch), ...(await Promise.all(icons.map((icon: { src: string }) => size(new URL(icon.src, manifest).href))))];
  });
  expect(sizes).toEqual([180, 192, 512]);
});
