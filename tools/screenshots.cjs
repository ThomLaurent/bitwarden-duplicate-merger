// Regenerates docs/screenshots from the demo vault. See AGENTS.md.
// Usage: node tools/screenshots.cjs <url printed by `bw_dedupe.py --demo --no-browser`> <output dir>
const { chromium } = require("playwright");

(async () => {
const [url, out] = process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 760 }, deviceScaleFactor: 2, colorScheme: "light" });
const shot = (name) => page.screenshot({ path: `${out}/${name}.png` });

await page.goto(url);
// The README shows the screens as users see them, without the demo badge.
await page.addStyleTag({ content: ".tag.demo { display: none !important; }" });
await page.waitForSelector(".row");
await page.click('.row:has-text("amazon.fr")');
await shot("review-rule");

await page.click('.row:has-text("steampowered.com")');
await page.click('.r:has-text("Steam help") .mpill');
await page.click('.r.selectable:has-text("store.steampowered.com")');
await page.click('.r.selectable:has-text("2019-12-01")');
await page.click(".mpill.on");
await page.waitForTimeout(500);
await shot("review-conflict");
await page.click(".actions .validate");

await page.click('.chip:has-text("To review")');
for (const name of ["amazon.fr", "github.com", "dropbox.com"]) {
  await page.click(`.row:has-text("${name}")`);
  await page.click(".actions .validate");
  await page.waitForTimeout(300);
}
await page.click(".top .btn.primary");
await page.uncheck(".modal input[type=checkbox]");
await page.click('.modal button:text-is("Apply")');
await page.waitForSelector("text=Finished", { timeout: 20000 });
const [report] = await Promise.all([page.context().waitForEvent("page"), page.click('button:has-text("Open the report")')]);
await report.setViewportSize({ width: 1100, height: 900 });
await report.waitForLoadState();
await report.screenshot({ path: `${out}/report.png` });
await browser.close();
})();
