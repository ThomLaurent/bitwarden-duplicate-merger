// Screenshots for docs/USE_CASES.md (PNG, converted to WebP for the repo).
// Usage: python tools/use_cases_server.py <folder> <port>, then
//        node tools/use-cases.cjs <printed url> <output dir> <folder>
const { chromium } = require("playwright");
const fs = require("fs");
(async () => {
const [url, out, runDir] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2, colorScheme: "light" });
page.on("dialog", (d) => d.accept());
const shot = async (name) => { await page.waitForTimeout(350); await page.screenshot({ path: `${out}/${name}.png` }); console.log("shot", name); };
const row = (name) => page.click(`.row:has(.t:text-is("${name}"))`);
const top = () => page.evaluate(() => { const d = document.querySelector(".detail"); if (d) d.scrollTop = 0; });
const filter = (label) => page.click(`.chip:has-text("${label}")`);
const validateBtn = () => page.click('.actions button:text-is("Validate")');
const logins = async (q, scope = "All") => {
  await page.click('.tabs button:has-text("All logins")');
  await page.click(`.toolbar .chip:text-is("${scope}")`);
  await page.fill(".toolbar .search", q);
};
const pick = (name) => page.check(`.page tr:has(td:text-is("${name}")) input[type=checkbox]`);

await page.goto(url);
await page.addStyleTag({ content: ".tag.demo { display: none !important; }" });
await page.waitForSelector(".row");
await filter("All");
await shot("01-overview");

await row("amazon.fr"); await top(); await shot("02-exact-duplicates");
await row("github.com"); await top(); await shot("03-subdomains-totp");
await row("dropbox.com"); await top(); await shot("04-notes-fields");

await row("steampowered.com"); await top(); await shot("05-different-passwords");
await page.click('.seg button:has-text("Merge")');
await page.check('tr:has-text("Steam help") input[type=radio]');
await page.waitForTimeout(400); await top(); await shot("06-different-passwords-resolved");
await validateBtn();

await row("live.com"); await top(); await shot("07-different-totp");
await row("google.com"); await top(); await shot("08-passkey");
await row("assur-demo.fr"); await top(); await shot("09-attachments");

await row("reddit.com");
await page.click('.seg button:has-text("Leave untouched")');
await page.waitForTimeout(300); await top(); await shot("10-leave-untouched");
await validateBtn();

await row("netflix.com");
await page.locator('.card tr:has(div:text-is("netflix.com")) button[title^="Take out"]').click();
await page.waitForTimeout(400);
await logins("netflix"); await shot("11-taken-out");

await logins("twitch"); await shot("12-different-usernames");

await logins("ebay"); await pick("eBay"); await pick("eBay US"); await shot("13-manual-group-select");
await page.click('button:has-text("Group selected")');
await page.waitForSelector(".detail h2"); await top(); await shot("14-manual-group");
await validateBtn();

await logins("github.io"); await shot("15-private-suffix");
await logins("", "Not in a group"); await shot("16-never-suggested");

await logins("wiki"); await pick("my wiki account!!");
await page.click('button:has-text("Rename after domain")');
await page.waitForTimeout(500);
await page.click('.tabs button:has-text("Review")'); await filter("Validated");
await row("wikipedia.org"); await top(); await shot("17-rename");

await page.click('.tabs button:has-text("Review")'); await filter("All");
for (const name of ["amazon.fr", "github.com", "dropbox.com", "spotify.com", "linkedin.com"]) {
  await row(name); await validateBtn(); await page.waitForTimeout(250);
}
fs.writeFileSync(`${runDir}/touch`, "sp-2");
await page.waitForTimeout(800);
await page.click('button:has-text("Apply validated")');
await page.waitForSelector(".modal"); await shot("18-apply-dialog");
await page.uncheck(".modal input[type=checkbox]");
await page.click('.modal button:text-is("Apply")');
await page.waitForSelector("text=Finished", { timeout: 20000 });
await shot("19-apply-finished");
const [report] = await Promise.all([page.context().waitForEvent("page"), page.click('button:has-text("Open the report")')]);
await report.setViewportSize({ width: 1100, height: 1400 });
await report.waitForLoadState();
await report.screenshot({ path: `${out}/20-report.png`, fullPage: true }); console.log("shot report");
await report.close();

await filter("To review");
await row("spotify.com"); await top(); await shot("21-stale");
await row("linkedin.com"); await top(); await shot("22-failed");
await filter("Applied"); await row("amazon.fr"); await shot("23-applied");
await page.click('.tabs button:has-text("History")'); await shot("24-history");
await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
