import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
await mkdir(".qa", { recursive: true });
const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || "msedge",
  headless: true,
});
for (const [name, width, height] of [
  ["desktop", 1440, 1000],
  ["mobile", 360, 800],
]) {
  const page = await browser.newPage({
    viewport: { width, height },
    reducedMotion: "reduce",
  });
  await page.goto("http://127.0.0.1:3000", { waitUntil: "networkidle" });
  await page.screenshot({ path: `.qa/${name}.png`, fullPage: true });
  await page.screenshot({ path: `.qa/${name}-viewport.png` });
  await page.close();
}
await browser.close();
console.log("Capturas locais: .qa/desktop.png e .qa/mobile.png");
