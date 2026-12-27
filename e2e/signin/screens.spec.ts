import { writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const OUT = process.env.SHOTS || "shots";
const at = (chapterId: string, positionSeconds: number, day: number) => {
  const spot = { positionSeconds, chapterDurationSeconds: 25, updatedAt: `2026-12-${day}T00:00:00.000Z` };
  return { chapterId, ...spot, chapters: { [chapterId]: spot } };
};
const progress = {
  "hatchet/hatchet": at("07 - Smoke.mp3", 9, 25),
  "middle-school/middle-school-01-first-day": at("12 - First Light.mp3", 25, 20),
  "middle-school/middle-school-02-get-me-out": at("04 - First Light.mp3", 5, 21),
  "the-lighthouse/the-lighthouse-01-storm-season": at("06 - Rain.mp3", 5, 10),
};
const HOME = "/library-listen-looseleaf/";
const shot = async (page: Page, project: string, name: string, fullPage = false) => {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].filter((i) => i.getBoundingClientRect().top < innerHeight * 1.5).map((i) => i.decode().catch(() => undefined)));
  });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/${project}-${name}.png`, fullPage });
};
const seed = (page: Page, map: unknown) =>
  page.addInitScript((value) => {
    if (!localStorage.getItem("librarylisten.v2.progress")) localStorage.setItem("librarylisten.v2.progress", value);
  }, JSON.stringify(map));
async function signIn(page: Page) {
  await page.goto(HOME);
  await page.getByRole("button", { name: "用 Google 登入" }).first().click();
  await expect(page.locator("[data-book-tile]").first()).toBeVisible({ timeout: 20_000 });
}
const sizes: Record<string, [string, number, number][]> = {
  "iphone-webkit": [["iphone", 393, 852], ["small", 320, 568]],
  "ipad-webkit": [["ipad", 834, 1194], ["ipad-side", 1194, 834]],
  "desktop-chromium": [["desktop", 1600, 900]],
};
for (const name of ["a", "b"] as const)
  test(`screens ${name}`, async ({ page }, info) => {
    test.skip(!!process.env.BEFORE);
    const size = sizes[info.project.name]?.[name === "a" ? 0 : 1];
    test.skip(!size);
    if (!size) return;
    test.setTimeout(150_000);
    const [tag, width, height] = size;
    await page.setViewportSize({ width, height });
    await page.request.post("/fake/control", { data: { reset: true, sample: true } });
    await page.goto(HOME);
    await shot(page, tag, "demo");
    await page.evaluate(() => localStorage.clear());
    await seed(page, progress);
    await signIn(page);
    await shot(page, tag, "shelf");
    await page.evaluate(async () => {
      for (const img of document.images) img.loading = "eager";
      await Promise.all([...document.images].map((i) => i.decode().catch(() => undefined)));
    });
    await shot(page, tag, "shelf-full", true);
    await page.getByRole("button", { name: "選單" }).click();
    await shot(page, tag, "menu");
    await page.keyboard.press("Escape");
    await page.locator("#shelf-search").fill("zzz");
    await shot(page, tag, "no-result");
    await page.locator("#shelf-search").fill("");
    await page.getByRole("button", { name: "繼續聽 Hatchet", exact: true }).click();
    await expect(page.locator("[data-mini-player]")).toBeVisible();
    await page.waitForTimeout(1500);
    await shot(page, tag, "shelf-playing");
    await page.getByRole("button", { name: "展開播放器" }).click();
    await expect.poll(async () => (await page.locator("[data-player-sheet]").boundingBox())?.y).toBe(0);
    await shot(page, tag, "player");
    await page.getByRole("button", { name: "收合播放器" }).click();
    await page.waitForTimeout(500);
    await page.getByRole("button", { name: "Hatchet", exact: true }).last().click();
    await shot(page, tag, "book");
    await page.getByRole("button", { name: "回書架" }).click();
    await page.getByRole("button", { name: "Middle School 03 The Longest Field Trip Ever", exact: true }).click();
    await shot(page, tag, "book-new");
    await page.getByRole("button", { name: "回書架" }).click();
    /* near the end, and just begun */
    for (const [label, chapter] of [["player-start", /^1\. The Lake/], ["player-end", /^19\. /]] as const) {
      await page.getByRole("button", { name: "Hatchet", exact: true }).last().click();
      await page.getByRole("button", { name: chapter }).click();
      await page.waitForTimeout(900);
      await page.getByRole("button", { name: "展開播放器" }).click();
      await expect.poll(async () => (await page.locator("[data-player-sheet]").boundingBox())?.y).toBe(0);
      await shot(page, tag, label);
      await page.getByRole("button", { name: "收合播放器" }).click();
      await page.waitForTimeout(400);
      await page.goBack();
    }
  });

test("scroll 200 books", async ({ page, browserName }, info) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 393, height: 852 });
  await page.request.post("/fake/control", { data: { reset: true, sample: "many" } });
  const many = Object.fromEntries(
    Array.from({ length: 200 }, (_, n) => n)
      .filter((n) => n % 3)
      .map((n) => [`series-${String(n).padStart(3, "0")}/a-book-with-number-${n}`, at("01 - The Lake.mp3", (n % 10) * 2.4, 10)]),
  );
  await seed(page, many);
  const client = browserName === "chromium" ? await page.context().newCDPSession(page) : null;
  await page.goto(HOME);
  await page.getByRole("button", { name: "用 Google 登入" }).first().click();
  await expect(page.getByText(/Number 199/).first()).toBeAttached({ timeout: 60_000 });
  await page.waitForTimeout(1500);
  await client?.send("Emulation.setCPUThrottlingRate", { rate: 6 });
  const result = await page.evaluate(async () => {
    const long: number[] = [];
    try {
      new PerformanceObserver((list) => list.getEntries().forEach((e) => long.push(e.duration))).observe({ entryTypes: ["longtask"] });
    } catch {
      /* not in WebKit */
    }
    const run = async (step: number) => {
      window.scrollTo(0, 0);
      await new Promise((r) => setTimeout(r, 500));
      const gaps: number[] = [];
      let last = performance.now();
      const end = document.documentElement.scrollHeight - innerHeight;
      for (let y = 0; y < end && gaps.length < 600; y += step) {
        window.scrollTo(0, y);
        await new Promise((r) => requestAnimationFrame(r));
        const now = performance.now();
        gaps.push(now - last);
        last = now;
      }
      gaps.sort((a, b) => a - b);
      const q = (p: number) => Math.round((gaps[Math.floor(gaps.length * p)] ?? 0) * 10) / 10;
      return { frames: gaps.length, median: q(0.5), p95: q(0.95), worst: q(0.999), slowerThan34ms: gaps.filter((g) => g > 34).length };
    };
    const first = await run(60);
    const again = await run(60);
    const files = performance.getEntriesByType("resource").filter((e) => /webp|png/.test(e.name)) as PerformanceResourceTiming[];
    return {
      first,
      again,
      longTasks: long.length,
      nodes: document.querySelectorAll("*").length,
      height: document.documentElement.scrollHeight,
      pictures: files.length,
      pictureKB: Math.round(files.reduce((sum, e) => sum + e.encodedBodySize, 0) / 1024),
      images: new Set([...document.images].map((i) => i.currentSrc)).size,
    };
  });
  const metrics = client ? (await client.send("Performance.enable"), await client.send("Performance.getMetrics")).metrics.filter((m: { name: string }) => /JSHeapUsed|^Nodes/.test(m.name)) : [];
  writeFileSync(`${OUT}/${info.project.name}-scroll${process.env.BEFORE ? "-before" : ""}.json`, JSON.stringify({ result, metrics }, null, 1));
});
