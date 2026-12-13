import { chromium } from "playwright";
import assert from "node:assert/strict";

// Optional live test. YouTube availability varies with location and browser settings.
const browser = await chromium.launch({
  channel: process.env.CHANNEL,
  args: ["--mute-audio"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 375, height: 812 },
    hasTouch: true,
  });
  await page.goto(
    process.env.PORTFOLIO_URL || "http://localhost:4321/my-portfolio/",
  );
  await page.waitForSelector("html[data-boot=ready]");
  await page
    .locator("#game-hub")
    .evaluate((el) => el.scrollIntoView({ behavior: "instant" }));
  const keys = await page
    .locator("[data-game]")
    .evaluateAll((els) => [...new Set(els.map((el) => el.dataset.game))]);
  assert.ok(keys.length);
  const failed = [];
  for (const key of keys) {
    const start = Date.now();
    await page
      .locator(`[data-game="${key}"]`)
      .first()
      .evaluate((el) => el.click());
    await page.waitForFunction(
      () =>
        document.querySelector(".radio-dock.playing, [data-radio-feedback] a"),
      null,
      { timeout: 11000 },
    );
    if (!(await page.locator(".radio-dock.playing").count())) failed.push(key);
    console.log(key, Date.now() - start, "ms");
  }
  assert.deepEqual(failed, []);
} finally {
  await browser.close();
}
