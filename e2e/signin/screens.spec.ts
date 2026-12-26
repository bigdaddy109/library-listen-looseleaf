import { expect, test, type Page } from "@playwright/test";

const OUT = process.env.SHOTS || "shots";
const before = !!process.env.BEFORE;
const at = (chapterId: string, positionSeconds: number, day: number) => {
  const spot = { positionSeconds, chapterDurationSeconds: 25, updatedAt: `2026-12-${day}T00:00:00.000Z` };
  return { chapterId, ...spot, chapters: { [chapterId]: spot } };
};
const progress = {
  "hatchet/hatchet": at("07 - Smoke.mp3", 9, 25),
  "middle-school/middle-school-01-first-day": at("11 - The Shelter.mp3", 20, 20),
  "middle-school/middle-school-02-get-me-out": at("04 - First Light.mp3", 5, 21),
  "the-lighthouse/the-lighthouse-01-storm-season": at("02 - The Crash.mp3", 5, 10),
};

test("screens", async ({ page }, info) => {
  test.setTimeout(120_000);
  const shot = async (name: string, fullPage = false) => {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${OUT}/${info.project.name}-${before ? "before-" : ""}${name}.png`, fullPage });
  };
  await page.request.post("/fake/control", { data: { reset: true, sample: true } });
  await page.addInitScript((map) => {
    if (!localStorage.getItem("librarylisten.v2.progress")) localStorage.setItem("librarylisten.v2.progress", map);
  }, JSON.stringify(progress));
  await page.goto("/library-listen-looseleaf/");
  await shot("demo");
  await page.getByRole("button", { name: "用 Google 登入" }).click();
  await expect(page.getByRole("button", { name: "Hatchet", exact: true }).last()).toBeVisible();
  await shot("shelf");
  await shot("shelf-full", true);
  if (before) return;
  await page.getByRole("button", { name: "選單" }).click();
  await shot("menu");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "繼續聽 Hatchet", exact: true }).click();
  await expect(page.locator("[data-mini-player]")).toBeVisible();
  await page.waitForTimeout(1500);
  await shot("shelf-playing");
  await page.getByRole("button", { name: "展開播放器" }).click();
  await expect.poll(async () => (await page.locator("[data-player-sheet]").boundingBox())?.y).toBe(0);
  await shot("player");
  await page.getByRole("button", { name: "收合播放器" }).click();
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "Middle School 03 The Longest Field Trip Ever", exact: true }).click();
  await shot("book");
});
