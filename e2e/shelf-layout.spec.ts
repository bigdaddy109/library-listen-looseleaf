import { expect, test } from "@playwright/test";

const widths = [320, 350, 375, 430, 834, 1024, 1440] as const;
const langs = ["en", "zh-TW"] as const;
const perRow = (width: number) => (width >= 1000 ? 4 : width >= 700 ? 3 : 2);

test.describe("signed-in shelf", () => {
  for (const lang of langs) {
    for (const width of widths) {
      test(`${lang} at ${width}px`, async ({ page }) => {
        const label = lang === "en" ? "Continue" : "繼續聽";
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`/e2e/shelf-layout.html?lang=${encodeURIComponent(lang)}`);
        await page.waitForSelector('[data-screen="shelf"] [data-window]');
        const problems = await page.evaluate(
          async ({ label, width, perRow }) => {
            await document.fonts.ready;
            await Promise.all([...document.images].map((img) => img.decode().catch(() => undefined)));
            const problems: string[] = [];
            const vw = document.documentElement.clientWidth;
            const wide = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
            if (wide > vw + 1) problems.push(`page scrolls sideways (${wide}px > ${vw}px)`);
            for (const img of document.images) if (!img.naturalWidth) problems.push(`picture did not load: ${img.src}`);

            const tiles = [...document.querySelectorAll<HTMLElement>("[data-book-tile]")];
            if (tiles.length !== 2) problems.push(`expected 2 books, found ${tiles.length}`);
            for (const tile of tiles) {
              const name = tile.getAttribute("aria-label") ?? "";
              if (!name) problems.push("book has no name for a screen reader");
              const box = tile.getBoundingClientRect();
              if (box.left < 0 || box.right > vw) problems.push(`book runs off the screen: ${name}`);
              const view = tile.querySelector("[data-window]")?.getBoundingClientRect();
              const title = tile.querySelector<HTMLElement>("[data-cover-title]");
              if (!view || !title) {
                problems.push(`missing window or title: ${name}`);
                continue;
              }
              if (Math.abs(view.width / view.height - 172 / 150) > 0.02) problems.push(`window is stretched: ${name}`);
              const words = title.getBoundingClientRect();
              if (words.height < 10 || words.top < view.bottom) problems.push(`title is not under its window: ${name}`);
              if (title.scrollWidth > title.clientWidth + 1) problems.push(`title does not wrap: ${name}`);
              if (parseFloat(getComputedStyle(title).fontSize) < 16) problems.push(`title is too small: ${name}`);
            }
            const [first, second] = tiles.map((tile) => tile.getBoundingClientRect());
            if (first && second) {
              if (Math.abs(first.top - second.top) > 1) problems.push("the first two books are not side by side");
              if (second.left < first.right) problems.push("books overlap");
              if (first.width < Math.min(vw, 1040) / (perRow + 1)) problems.push(`books are smaller than ${perRow} to a row`);
              if (width < 500 && first.top > 420) problems.push(`books start ${Math.round(first.top)}px down the screen`);
            }

            const play = document.querySelector<HTMLElement>("[data-continue] .ll-orb");
            const room = document.querySelector<HTMLElement>("[data-continue] .ll-room");
            const roof = document.querySelector(".ll-roof-art")?.getBoundingClientRect();
            if (!play || !room || !roof) problems.push("missing the reading room");
            else {
              const box = play.getBoundingClientRect();
              const words = room.getBoundingClientRect();
              if (!play.getAttribute("aria-label")?.startsWith(label)) problems.push(`button says ${play.getAttribute("aria-label")}`);
              if (box.width < 44 || box.height < 44) problems.push("play is too small for a finger");
              if (box.right > vw || words.left < 0 || words.right > box.left) problems.push("the reading room does not fit");
              if (room.scrollHeight > room.clientHeight + 1) problems.push(`words spill out of the reading room (${room.scrollHeight} > ${room.clientHeight})`);
              for (const part of room.querySelectorAll<HTMLElement>(".ll-room-label, .ll-room-spot"))
                if (parseFloat(getComputedStyle(part).fontSize) < 12) problems.push("words in the reading room are too small");
              if (box.bottom > roof.bottom) problems.push("play hangs below the roof");
            }
            const search = document.querySelector<HTMLElement>("#shelf-search");
            if (!search || parseFloat(getComputedStyle(search).fontSize) < 16) problems.push("iPhone would zoom in on the search field");
            const title = document.querySelector(".ll-roof-header h1")?.getBoundingClientRect();
            const menu = document.querySelector(".ll-roof-header .ll-icon")?.getBoundingClientRect();
            if (!title || !menu || menu.width < 44 || menu.right > vw || title.right > menu.left) problems.push("the header does not fit");
            return problems;
          },
          { label, width, perRow: perRow(width) },
        );
        expect(problems).toEqual([]);
      });
    }
  }
});

test("each window shows how far the book is", async ({ page }) => {
  await page.goto("/e2e/shelf-layout.html?lang=zh-TW&fixture=grouped");
  await expect(page.locator("[data-window]").first()).toBeVisible();
  expect(await page.locator("[data-window]").evaluateAll((all) => all.map((one) => [one.getAttribute("data-window"), one.getAttribute("data-state")]))).toEqual([
    ["classroom", "new"],
    ["corridor", "new"],
    ["cells", "new"],
  ]);
  await expect(page.getByText("還沒聽")).toHaveCount(3);
  await page.goto("/e2e/shelf-layout.html?lang=zh-TW");
  await expect(page.locator('[data-book-tile] [data-state="started"]')).toHaveCount(1);
});

test("a long shelf only fetches the pictures it needs, and shares them", async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await page.goto("/e2e/shelf-layout.html?lang=zh-TW&fixture=many");
  await expect(page.locator("[data-book-tile]")).toHaveCount(200);
  const seen = await page.evaluate(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += 700) {
      window.scrollTo(0, y);
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    return new Set([...document.querySelectorAll<HTMLImageElement>("[data-window] img")].map((img) => img.src)).size;
  });
  expect(seen).toBeLessThanOrEqual(4);
});

test("a search with no result says so", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  await page.goto("/e2e/shelf-layout.html?lang=zh-TW&query=zzz");
  await expect(page.getByRole("heading", { name: "沒有符合的書" })).toBeVisible();
  await expect(page.locator("[data-book-tile]")).toHaveCount(0);
});

for (const width of [320, 393, 834, 1194]) {
  test(`the book page at ${width}px shows the title once and the chapters soon`, async ({ page }) => {
    await page.setViewportSize({ width, height: 852 });
    await page.goto("/e2e/shelf-layout.html?lang=zh-TW&fixture=book");
    await expect(page.getByText("The Worst Years of My Life")).toHaveCount(1);
    await expect(page.locator('[aria-current="true"]')).toHaveCount(1);
    const top = await page.getByRole("button", { name: /^1\. Chapter 1/ }).evaluate((el) => el.getBoundingClientRect().top);
    expect(top).toBeLessThan(560);
    /* The light around the window must not lie over the way back. */
    await page.getByRole("button", { name: "回書架" }).click({ timeout: 3000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
  });
}

test("the menu holds the language and signing out", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/e2e/shelf-layout.html?lang=zh-TW");
  await expect(page.getByRole("button", { name: "登出" })).toHaveCount(0);
  await page.getByRole("button", { name: "選單" }).click();
  await expect(page.getByRole("radio", { name: "EN" })).toBeVisible();
  await expect(page.locator("[data-app-name]")).toHaveText("Library Listen Looseleaf");
  const box = await page.getByRole("button", { name: "登出" }).boundingBox();
  expect(box && box.x >= 0 && box.x + box.width <= 320).toBe(true);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "登出" })).toHaveCount(0);
});
