import { expect, test } from "@playwright/test";

const spot = { positionSeconds: 8, chapterDurationSeconds: 25, updatedAt: "2026-12-20T00:00:00.000Z" };
const chapterId = "02 - The Crash.mp3";
const before = !!process.env.BEFORE;

test("diag", async ({ page }) => {
  await page.addInitScript((map) => {
    if (!localStorage.getItem("librarylisten.v2.progress")) localStorage.setItem("librarylisten.v2.progress", map);
    const log: string[] = [];
    (window as any).__log = log;
    const t0 = performance.now();
    const note = (what: string, el: HTMLMediaElement) => log.push(`${Math.round(performance.now() - t0)} ${what} t=${el.currentTime.toFixed(3)} rs=${el.readyState} ns=${el.networkState} p=${el.paused} sk=${el.seeking} d=${el.duration}`);
    for (const type of ["loadstart", "loadedmetadata", "canplay", "play", "playing", "pause", "seeking", "seeked", "waiting", "stalled", "emptied", "error", "ended", "suspend", "abort"])
      document.addEventListener(type, (event) => event.target instanceof HTMLMediaElement && note(type, event.target), true);
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      note("CALL play", this);
      return play.call(this);
    };
  }, JSON.stringify({ "hatchet/hatchet": { chapterId, ...spot, chapters: { [chapterId]: spot, "01 - The Lake.mp3": spot } } }));
  await page.request.post("/fake/control", { data: { reset: true } });
  await page.goto("/library-listen-looseleaf/");
  await page.getByRole("button", { name: "用 Google 登入" }).click();
  await expect(page.getByRole("button", { name: "Hatchet", exact: true }).last()).toBeVisible();
  if (before) {
    await page.getByRole("button", { name: "Hatchet", exact: true }).last().click();
    await page.getByRole("button", { name: /The Lake/ }).first().click();
  } else await page.getByRole("button", { name: "繼續聽 Hatchet", exact: true }).click();
  await page.waitForTimeout(4000);
  const out = await page.evaluate(() => {
    const el = document.querySelector("audio")!;
    return [`END t=${el.currentTime} rs=${el.readyState} ns=${el.networkState} p=${el.paused} sk=${el.seeking}`, ...(window as any).__log];
  });
  const ok = Number(/t=([\d.]+)/.exec(out[0]!)![1]) > 9;
  console.log(`${ok ? "GOOD" : "STUCK"}\n  ${out.join("\n  ")}`);
});
