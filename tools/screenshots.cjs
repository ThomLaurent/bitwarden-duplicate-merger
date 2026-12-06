// Regenerates docs/screenshots from the demo vault. See AGENTS.md.
// Usage: node tools/screenshots.cjs <url printed by `bw_dedupe.py --demo --no-browser`> <output dir>
const { chromium } = require("playwright");

(async () => {
const [url, out] = process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 800 }, deviceScaleFactor: 2, colorScheme: "light" });
const shot = (name) => page.screenshot({ path: `${out}/${name}.png` });
const group = (name) => page.click(`.g:has(.d:text-is("${name}"))`);

await page.goto(url);
// The README shows the screens as users see them, without the demo badge.
await page.addStyleTag({ content: ".tag.demo { display: none !important; }" });
await page.waitForSelector(".g");
await group("amazon.fr");
await page.waitForTimeout(300);
await shot("review-rule");

await group("steampowered.com");
await page.click('.r[data-id="st-2"] .mpill');
await page.click('.r[data-id="st-1"] .choose');
await page.click('.r[data-id="st-3"] .choose');
await page.keyboard.press("Enter");
await page.click('.r.kid[data-id="st-1"] .c.pwc');
await page.waitForTimeout(500);
await page.mouse.move(0, 0);
await shot("review-conflict");
await page.click(".foot .valid");

for (const name of ["amazon.fr", "github.com", "dropbox.com"]) {
  await page.click('.side .filters .f-all');
  await group(name);
  await page.click(".foot .valid");
  await page.waitForTimeout(300);
}
await page.click(".top .apply");
await page.uncheck(".modal input[type=checkbox]");
await page.click('.modal button:text-is("Apply")');
await page.waitForSelector("text=Finished", { timeout: 20000 });
await page.click('button:has-text("Open the report")');
await page.waitForSelector("iframe.report");
// The report file as users get it outside the tool, not framed in the window.
const report = await browser.newPage({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: 2, colorScheme: "light" });
await report.setContent(await page.locator("iframe.report").getAttribute("srcdoc"));
await report.screenshot({ path: `${out}/report.png` });
await browser.close();
})();
