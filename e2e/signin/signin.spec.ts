import { test, type Page } from "@playwright/test";
async function shot(page: Page, name: string, fullPage = false) {
  await page.waitForTimeout(700);
  const data = (await page.screenshot({ type: "jpeg", quality: 60, fullPage, scale: "css" })).toString("base64");
  for (let i = 0; i < data.length; i += 4000) console.log(`SHOT ${name} ${data.slice(i, i + 4000)}`);
}
test("look", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/library-listen-looseleaf/");
  await page.getByRole("button", { name: "用 Google 登入" }).click();
  await page.getByRole("button", { name: "Hatchet", exact: true }).last().waitFor();
  await page.getByRole("button", { name: "Hatchet", exact: true }).last().click();
  await page.getByRole("button", { name: /The Lake/ }).first().click();
  await page.waitForTimeout(4000);
  await shot(page, "book");
  await page.locator("[data-mini-expand]").click();
  await shot(page, "player");
  await page.getByRole("button", { name: "暫停", exact: true }).last().click();
  await page.getByRole("button", { name: "收合播放器" }).click();
  await page.getByRole("button", { name: "回書架" }).first().click();
  await shot(page, "shelf");
  await shot(page, "shelffull", true);
});
