import assert from "node:assert/strict";
import { chromium } from "playwright";

// Run against the local Astro preview. Set CHANNEL=chrome to use installed Chrome.
const browser = await chromium.launch({ channel: process.env.CHANNEL });
try {
  const page = await browser.newPage({ reducedMotion: "reduce" });
  const errors = [];
  const videos = [];
  page.on("request", (request) => {
    if (request.url().endsWith(".mp4")) videos.push(request.url());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(
    process.env.PORTFOLIO_URL || "http://localhost:4321/my-portfolio/",
  );
  await page.waitForSelector("html[data-boot=ready]");
  await page.setViewportSize({ width: 320, height: 668 });
  await page.locator("[data-open-resume]").first().click();
  await page.locator(".paper canvas").waitFor({ timeout: 10000 });
  assert.ok(
    await page
      .locator(".resume-reader footer")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  );
  await page.keyboard.press("Escape");
  const disclosure = page.locator(".repo-head");
  const lab = page.locator(".lab-grid");
  assert.ok(await lab.isHidden());
  await disclosure.press("Enter");
  assert.ok(await lab.isVisible());
  await disclosure.press("Space");
  assert.ok(await lab.isHidden());
  await disclosure.click();
  for (const width of [320, 390, 768, 960, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await page
      .locator(".repo-archive")
      .evaluate((el) => el.scrollIntoView({ behavior: "instant" }));
    await page.waitForSelector(".mast.morphed");
    await page.waitForTimeout(500);
    const layout = await page.evaluate(() => {
      const box = (selector) =>
        document.querySelector(selector).getBoundingClientRect();
      const globe = box(".contact-globe");
      return {
        equalCards:
          new Set(
            Array.from(
              document.querySelectorAll(".experiment"),
              (el) => el.offsetHeight,
            ),
          ).size === 1,
        simulations: [
          ...document.querySelectorAll(".experiment fieldset"),
        ].every((e) => e.scrollWidth <= e.clientWidth + 1),
        nav: box(".nav-actions").right <= box(".mast-shell").right + 1,
        width: document.documentElement.scrollWidth <= innerWidth,
        globe: Math.abs(globe.width / globe.height - 440 / 400) < 0.01,
        ring:
          innerWidth > 1100 ||
          box(".black-hole-scene").top >= box(".footer-line").bottom,
        poster: getComputedStyle(
          document.querySelector(".black-hole-scene"),
        ).backgroundImage.includes("black-hole-"),
      };
    });
    console.log(width, layout);
    for (const [name, ok] of Object.entries(layout))
      assert.ok(ok, name + " at " + width);
  }
  const cards = page.locator("[data-experiment]");
  assert.deepEqual(
    await cards.evaluateAll((els) => els.map((el) => el.dataset.experiment)),
    ["memory", "fleet", "bike", "sort", "network", "habits"],
  );
  for (const card of await cards.all()) {
    for (const option of await card.locator("input[type=radio]").all()) {
      await option.check();
      assert.ok(await option.isChecked());
    }
  }
  assert.equal(await page.locator("[data-replay]").count(), 0);
  for (const [distance, level] of [
    [350, 1],
    [300, 2],
    [200, 3],
    [100, 4],
    [50, 5],
  ]) {
    await page.locator("[data-distance]").fill(String(distance));
    assert.equal(
      await page.locator("[data-level]").textContent(),
      String(level),
    );
  }
  await page.locator('input[name="sort"]').first().check();
  assert.equal(await page.locator("[data-rounds]").textContent(), "8");
  assert.equal(await page.locator("[data-swaps]").textContent(), "23");
  for (const [i, bytes] of [
    [1, 8],
    [2, 56],
    [0, 32],
  ]) {
    await page.locator(".policies input").nth(i).check();
    assert.match(
      await page.locator(".allocation-result:visible").innerText(),
      new RegExp("→ " + bytes + " B"),
    );
  }
  await page.setViewportSize({ width: 390, height: 844 });
  assert.deepEqual((await page.locator(".bento-card h3").allTextContents()).slice(0, 3),
    ["DLPguard", "UDP Map", "PharmaLogic"]);
  const firstCard = page.locator(".bento-card").first();
  assert.doesNotMatch(await firstCard.innerText(), /Terminado|Python|Lua|React/);
  assert.equal(await firstCard.locator(".open-source").getAttribute("href"), "https://github.com/ForcexDev");
  assert.equal(videos.length, 0, "Trailers must not compete with the intro");
  await firstCard.locator("[data-trailer]").click();
  const trailer = page.locator("#project-preview video");
  assert.match(await trailer.getAttribute("src"), /dlpguard\.mp4$/);
  // Chromium builds without H.264 still support the preview UI.
  if (await trailer.evaluate((v) => v.canPlayType('video/mp4; codecs="avc1.640028"'))) {
    await page.waitForFunction(() => document.querySelector("#project-preview video")?.currentTime > 0);
    const seconds = await trailer.evaluate((video) => Math.round(video.duration));
    assert.equal(seconds, 82, "Unexpected DLPguard trailer duration");
    const duration = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
    assert.ok((await firstCard.locator("[data-trailer]").innerText()).endsWith(duration));
    const author = page.locator("#project-preview .author");
    assert.ok(await author.isVisible());
    assert.equal(await author.getAttribute("href"), "https://github.com/ForcexDev");
    assert.ok(videos.length > 0);
  }
  await page.keyboard.press("Escape");
  await trailer.waitFor({ state: "detached" });
  for (const i of [0, 2]) {
    await page.locator("[data-preview]").nth(i).click();
    await page.locator(".image-pane img").waitFor();
    await page.locator("#project-preview [data-zoom]").click();
    assert.ok(
      await page
        .locator(".image-pane")
        .evaluate((el) => el.scrollWidth > el.clientWidth),
    );
    await page.keyboard.press("Escape");
  }
  await page.locator(".language-picker summary").click();
  await page.locator('.languages a[lang="en"]').click();
  await page.waitForSelector("html[lang=en]");
  assert.ok(await lab.isVisible());
  await firstCard.locator("[data-trailer]").click();
  assert.match(await trailer.getAttribute("src"), /dlpguard\.en\.mp4$/);
  assert.equal(await trailer.locator('track[kind="captions"]').getAttribute("srclang"), "en");
  if (await trailer.evaluate((v) => v.canPlayType('video/mp4; codecs="avc1.640028"'))) {
    await page.waitForFunction(() => document.querySelector("#project-preview video")?.currentTime > 0);
    assert.equal(await trailer.evaluate((v) => Math.round(v.duration)), 72);
    assert.ok((await firstCard.locator("[data-trailer]").innerText()).endsWith("1:12"));
  }
  await page.keyboard.press("Escape");
  assert.match(
    await page.locator(".allocation-result:visible").innerText(),
    /left/,
  );
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
