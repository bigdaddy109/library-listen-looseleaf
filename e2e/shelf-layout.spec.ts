import { expect, test } from "@playwright/test";

const widths = [320, 350, 375, 1024] as const;
const langs = ["en", "zh-TW"] as const;

test.describe("signed-in shelf", () => {
  for (const lang of langs) {
    for (const width of widths) {
      test(`${lang} at ${width}px`, async ({ page }) => {
        const label = lang === "en" ? "Continue" : "繼續聽";
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`/e2e/shelf-layout.html?lang=${encodeURIComponent(lang)}`);
        await page.waitForSelector('[data-screen="shelf"] [data-cover="designed"] [data-cover-mark]');
        const report = await page.evaluate(async ({ label, width }) => {
          await document.fonts.ready;
          await Promise.all(
            [...document.images].map((img) => (img.complete ? Promise.resolve() : img.decode().catch(() => undefined))),
          );
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(undefined))));

          const problems: string[] = [];
          const vw = document.documentElement.clientWidth;
          const scrollWidth = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
          const paper = document.querySelector("main[data-slot='paper']");
          if (!paper) return { problems: ["missing shelf paper"], vw, scrollWidth };
          const paperBox = paper.getBoundingClientRect();

          const appName = document.querySelector("[data-app-name]");
          if (!(appName instanceof HTMLElement)) problems.push("missing product name");
          else {
            const shown = (appName.textContent ?? "").replace(/\s+/g, " ").trim();
            if (shown !== "Library Listen Looseleaf") problems.push(`product name is ${JSON.stringify(shown)}`);
            if (shown.includes("-")) problems.push("product name is hyphenated");
            const glyphs: { ch: string; y: number | null }[] = [];
            const walker = document.createTreeWalker(appName, NodeFilter.SHOW_TEXT);
            while (walker.nextNode()) {
              const node = walker.currentNode;
              const raw = node.textContent ?? "";
              for (let i = 0; i < raw.length; i++) {
                const ch = raw[i] ?? "";
                if (!ch.trim()) {
                  glyphs.push({ ch: " ", y: null });
                  continue;
                }
                const range = document.createRange();
                range.setStart(node, i);
                range.setEnd(node, i + 1);
                const box = range.getClientRects()[0];
                glyphs.push({ ch, y: box ? box.top : null });
              }
            }
            for (let i = 1; i < glyphs.length; i++) {
              const prev = glyphs[i - 1];
              const cur = glyphs[i];
              if (!prev || !cur || prev.ch === " " || cur.ch === " ") continue;
              if (prev.y != null && cur.y != null && Math.abs(prev.y - cur.y) > 1) {
                problems.push(`product name breaks inside a word before "${cur.ch}"`);
              }
            }
            const nameBox = appName.getBoundingClientRect();
            if (nameBox.left < -1 || nameBox.right > vw + 1) problems.push("product name overflows the viewport");
          }

          if (scrollWidth > vw + 1) problems.push(`page scrolls sideways (${scrollWidth}px > ${vw}px)`);
          if (paperBox.left < -1 || paperBox.right > vw + 1) {
            problems.push(`paper outside viewport (${paperBox.left.toFixed(1)}..${paperBox.right.toFixed(1)}, viewport ${vw})`);
          }
          if (paperBox.width < vw * 0.9) {
            problems.push(`paper is only ${paperBox.width.toFixed(1)}px of the ${vw}px viewport`);
          }

          const shelf = document.querySelector("[data-screen='shelf']");
          if (!shelf) problems.push("missing shelf");
          const strayCovers = [...(shelf?.querySelectorAll("img") ?? [])].filter(
            (img) => img.getAttribute("data-series-icon") == null,
          );
          if (strayCovers.length) problems.push("shelf still shows a cover image");

          const covers = [...(shelf?.querySelectorAll("[data-cover]") ?? [])];
          if (covers.length < 2) problems.push(`expected designed covers on the book cards, found ${covers.length}`);
          for (const cover of covers) {
            if (cover.getAttribute("data-cover") !== "designed") problems.push("book card cover is not the designed icon");
            if (!cover.querySelector("[data-cover-mark]")) problems.push("designed cover icon is missing");
            const mark = cover.querySelector("[data-cover-mark]");
            const markBox = mark?.getBoundingClientRect();
            if (!markBox || markBox.width < 8 || markBox.height < 8) problems.push("designed cover icon is not visible");
          }

          const tiles = [...document.querySelectorAll<HTMLElement>("[data-book-tile]")];
          if (tiles.length !== 2) problems.push(`expected 2 books on the wall, found ${tiles.length}`);
          for (const tile of tiles) {
            const name = tile.getAttribute("aria-label") ?? "";
            const box = tile.getBoundingClientRect();
            if (!name) problems.push("book has no name for a screen reader");
            if (box.left < paperBox.left - 1 || box.right > paperBox.right + 1) problems.push(`book paints outside the paper: ${name}`);
            const cover = tile.querySelector("[data-cover]")?.getBoundingClientRect();
            const title = tile.querySelector("[data-cover-title]");
            if (!cover || !(title instanceof HTMLElement)) {
              problems.push(`missing cover title: ${name}`);
              continue;
            }
            const titleBox = title.getBoundingClientRect();
            if (titleBox.height < 10) problems.push(`cover title is not visible: ${name}`);
            if (titleBox.left < cover.left || titleBox.right > cover.right + 1 || titleBox.bottom > cover.bottom + 1) {
              problems.push(`title paints outside the cover: ${name}`);
            }
            if (title.scrollWidth > title.clientWidth + 1) problems.push(`title does not wrap inside the cover: ${name}`);
            if (Math.abs(cover.height / cover.width - 1.25) > 0.02) problems.push(`cover is stretched: ${name}`);
            const mark = tile.querySelector("[data-cover-mark]")?.getBoundingClientRect();
            if (mark && mark.bottom > titleBox.top + 4) problems.push(`title sits on the drawing: ${name}`);
          }
          const [first, second] = tiles.map((tile) => tile.getBoundingClientRect());
          if (first && second) {
            if (Math.abs(first.top - second.top) > 1) problems.push("the first two books are not side by side");
            if (second.left < first.right) problems.push("books overlap");
            const perRow = width >= 1024 ? 4 : 2;
            if (first.width < paperBox.width / (perRow + 1)) problems.push(`books are smaller than ${perRow} to a row`);
          }

          const card = document.querySelector("[data-continue]");
          const play = card?.querySelector("[data-slot='button']");
          if (!card || !(play instanceof HTMLElement)) problems.push("missing the continue card");
          else {
            const cardBox = card.getBoundingClientRect();
            const playBox = play.getBoundingClientRect();
            if (!play.getAttribute("aria-label")?.startsWith(label)) problems.push(`continue button says ${play.getAttribute("aria-label")}`);
            if (playBox.width < 44 || playBox.height < 44) problems.push("continue button is too small for a finger");
            if (playBox.right > cardBox.right + 1 || cardBox.right > paperBox.right + 1) problems.push("continue card overflows");
            if (width < 768 && first && first.top > 420) problems.push(`books start ${Math.round(first.top)}px down the screen`);
          }

          return {
            problems,
            vw,
            scrollWidth,
            paperWidth: Math.round(paperBox.width),
            books: tiles.length,
          };
        }, { label, width });

        expect(report.problems, JSON.stringify(report, null, 2)).toEqual([]);
      });
    }
  }
});

test("the menu holds the language and signing out", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/e2e/shelf-layout.html?lang=zh-TW");
  await expect(page.getByRole("button", { name: "登出" })).toHaveCount(0);
  await page.getByRole("button", { name: "選單" }).click();
  await expect(page.getByRole("radio", { name: "EN" })).toBeVisible();
  const box = await page.getByRole("button", { name: "登出" }).boundingBox();
  expect(box && box.x >= 0 && box.x + box.width <= 320).toBe(true);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "登出" })).toHaveCount(0);
});
