import assert from "node:assert/strict";
import { chromium } from "playwright";

const url = process.env.PORTFOLIO_URL || "http://localhost:4321/my-portfolio/";
const browser = await chromium.launch({ channel: process.env.CHANNEL });
try {
  const page = await browser.newPage({ reducedMotion: "no-preference" });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...options) {
      const loader = document.getElementById("orbital-loader");
      if (type.startsWith("webgl") && loader) {
        const isWarmEarth =
          loader.dataset.stage === "warm" &&
          Boolean(this.closest(".earth-scene"));
        if (!isWarmEarth) {
          window.earlyGraphics = true;
        }
      }
      return getContext.call(this, type, ...options);
    };
  });
  const loader = page.locator("#orbital-loader");
  const go = (target = url) => page.goto(target, { waitUntil: "domcontentloaded" });

  for (const viewport of [
    { width: 1280, height: 720 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await go();
    await page.waitForFunction(() => {
      const logo = document.querySelector("#orbital-loader.running .loader-signature");
      return logo && Number(logo.style.opacity) > 0.9;
    }, null, { timeout: 5000 });
    assert.ok(await loader.locator("img").evaluate((img) => img.naturalWidth > 0));
    assert.equal(await page.locator("html").getAttribute("data-boot"), "loading");
    // The portfolio starts animating while the aperture is still opening.
    await page.waitForSelector("html[data-boot=ready] #orbital-loader.running", {
      timeout: 4500,
    });
    await loader.waitFor({ state: "detached", timeout: 3000 });
    assert.equal(await page.evaluate(() => !!window.earlyGraphics), false);
    // The Hero Earth WebGL canvas should already be painted without waiting after the intro.
    await page.waitForFunction(() => {
      const canvas = document.querySelector(".earth-scene canvas");
      return canvas && Number(getComputedStyle(canvas).opacity) > 0.95;
    }, null, { timeout: 1500 });
  }

  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("#orbital-loader.running");
  await page.keyboard.press("Escape");
  await loader.waitFor({ state: "detached", timeout: 1000 });
  assert.equal(await page.locator("html").getAttribute("data-boot"), "ready");

  await go("about:blank");
  await go(url + "#projects");
  assert.equal(await loader.count(), 0);
  await page.waitForFunction(() => scrollY > 0);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("#orbital-loader.running", { timeout: 5000 });
  await loader.waitFor({ state: "detached", timeout: 8000 });
  assert.equal(await page.evaluate(() => location.hash), "#projects");
  assert.ok(await page.evaluate(() => scrollY > 0 && !window.earlyGraphics));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload({ waitUntil: "domcontentloaded" });
  assert.equal(await loader.count(), 0);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
