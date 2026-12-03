// Smoke test of the browser demo built by tools/web-demo.py: start, validate a group, apply, open the report.
// Usage: node tools/web-demo-check.cjs <url of the built page>
const { chromium } = require("playwright");

(async () => {
const browser = await chromium.launch();
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (err) => errors.push(err.message));
await page.goto(process.argv[2]);
await page.waitForSelector(".g", { timeout: 120000 });
await page.click('.g:has(.d:text-is("amazon.fr"))');
await page.click(".foot .valid");
await page.click(".top .apply");
await page.click('.modal button:text-is("Apply")');
await page.waitForSelector("text=Finished", { timeout: 30000 });
await page.click('button:has-text("Open the report")');
await page.waitForSelector("iframe.report");
await browser.close();
if (errors.length) throw new Error(errors.join("\n"));
console.log("demo ok");
})().catch((err) => { console.error(err); process.exit(1); });
