// End-to-end ของหน้า chatory-site/parcel/ โดยให้ "Apps Script" เป็นโค้ดจริง (docs/apps-script/เลขพัสดุชาโทรี่.gs)
// ทำงานในเครื่อง ผ่านการดักคำขอของเบราว์เซอร์ ไม่ต้องใช้ Google
// Run: node tests/parcel-e2e.cjs   (ต้องมี Playwright)
const { chromium } = require("playwright");
const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");
const assert = require("assert/strict");

const ROOT = path.join(__dirname, "..", "chatory-site");
const SHOTS = process.env.SHOTS || "";
const API = "https://script.google.com/macros/s/TEST/exec";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gs-parcel-"));
fs.copyFileSync(path.join(__dirname, "..", "docs", "apps-script", "เลขพัสดุชาโทรี่.gs"), path.join(tmp, "script.cjs"));
const gs = require(path.join(tmp, "script.cjs"));

const db = {
  rows: [gs.HEAD_ROWS,
    ["ROLD1", new Date(Date.now() - 5 * 864e5), "chatory", "CTR0001", "CTR0001 · สาขานางรอง บุรีรัมย์", "flash", "TH0915EKX18T2D", 1, "ผงชาไทย 10 ถุง"],
    ["ROLD8", new Date(Date.now() - 8 * 864e5), "chatory", "CTR0001", "CTR0001 · สาขานางรอง บุรีรัมย์", "nim", "2312611099999", 1, "เก่ากว่า 7 วัน ต้องไม่แสดง"]],
  readRows: () => db.rows,
  readBranches: () => [["แบรนด์", "กุญแจสาขา", "ชื่อสาขา"], ...gs.DEFAULT_BRANCHES],
  appendRows: (r) => { db.rows = db.rows.concat(r); },
  deleteRound: (id) => { const n = db.rows.length; db.rows = db.rows.filter((r, i) => i === 0 || r[0] !== id); return n - db.rows.length; },
  password: () => "chatory99",
  now: () => new Date(),
  fails: { n: 0, get() { return this.n; }, add() { this.n++; }, clear() { this.n = 0; } },
};

const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg" };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p.endsWith("/")) p += "index.html";
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end("nf"); }
  res.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream" });
  fs.createReadStream(f).pipe(res);
});

// ใช้ config.js จริง แต่เปลี่ยน API_URL (ว่าง = โหมดตัวอย่าง)
async function withConfig(page, apiUrl) {
  await page.route("**/parcel/config.js*", async (route) => {
    const body = fs.readFileSync(path.join(ROOT, "parcel", "config.js"), "utf8").replace(/API_URL: "[^"]*"/, `API_URL: "${apiUrl}"`);
    route.fulfill({ status: 200, contentType: "text/javascript", body });
  });
}

async function withApi(page) {
  await withConfig(page, API);
  await page.route(API + "**", async (route) => {
    const req = route.request();
    const p = req.method() === "POST" ? JSON.parse(req.postData() || "{}") : Object.fromEntries(new URL(req.url()).searchParams);
    const out = gs.handle(p.action, p, db);
    route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(out) });
  });
}

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}/parcel/`;
  const browser = await chromium.launch();
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, permissions: ["clipboard-read", "clipboard-write"] });
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(e.message)));

  // ---------- 1) โหมดตัวอย่าง (ยังไม่ตั้ง API_URL) ----------
  let page = await ctx.newPage();
  await withConfig(page, "");
  await page.goto(base);
  await page.waitForSelector(".bitem");
  assert.ok(await page.isVisible("#demoNote"), "demo banner shown");
  assert.equal(await page.locator(".bitem").count(), 34);
  await page.fill("#q", "ปะคำ");
  assert.equal(await page.locator(".bitem").count(), 1);
  await page.click(".bitem");
  await page.waitForSelector(".round");
  assert.match(await page.textContent("#bName"), /สาขาปะคำ/);
  assert.match(page.url(), /\?b=TR0001/);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "demo-branch.png"), fullPage: true });
  await page.close();

  // ---------- 2) เชื่อม "Apps Script": แอดมินบันทึก → สาขาเห็น ----------
  page = await ctx.newPage();
  await withApi(page);
  await page.goto(base + "#admin");
  assert.ok(!(await page.isVisible("#demoNote")), "no demo banner with API");
  await page.fill("#pw", "wrong");
  await page.click("#loginForm button[type=submit]");
  await page.waitForSelector("#loginErr:not([hidden])");
  assert.match(await page.textContent("#loginErr"), /ไม่ถูกต้อง/);
  await page.fill("#pw", "chatory99");
  await page.click("#loginForm button[type=submit]");
  await page.waitForSelector("#adminArea:not([hidden])");
  await page.waitForSelector("#aBranch option[value=CTR0001]", { state: "attached" });
  await page.waitForSelector(".rec-item");

  // ส่งฟอร์มโดยไม่ใส่สาขา → ขึ้นเตือน
  await page.click("#aSave");
  assert.match(await page.textContent("#aErr"), /เลือกสาขา/);

  await page.selectOption("#aBranch", "CTR0001");
  await page.check("input[name=carrier][value=best]", { force: true });
  await page.fill("#aNumbers", "66851006295154\n66851004295447 66851006295154\n");
  assert.match(await page.textContent("#aCount"), /2 เลข/);
  await page.fill("#aNote", "ส่งไม่ครบ แก้ว 1 ลัง");
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "admin-form.png"), fullPage: true });
  await page.click("#aSave");
  await page.waitForSelector("#aDone:not([hidden])");
  const msg = await page.textContent("#aMsg");
  assert.match(msg, /สาขานางรอง/);
  assert.match(msg, /BEST Express · 2 กล่อง/);
  assert.match(msg, /1\) 66851006295154\n2\) 66851004295447/);
  assert.match(msg, /chatorythailand\.com\/parcel\/\?b=CTR0001/);
  assert.equal(db.rows.length, 5, "2 rows appended to the sheet");
  assert.equal(db.rows[3][7] + db.rows[4][7], 4);
  await page.waitForFunction(() => document.querySelectorAll(".rec-item").length === 2);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "admin-done.png"), fullPage: true });

  await page.selectOption("#linkBranch", "TR0003");
  assert.equal(await page.textContent("#linkOut"), "https://chatorythailand.com/parcel/?b=TR0003");
  await page.close();

  // สาขาเปิดลิงก์ของตัวเอง
  page = await ctx.newPage();
  await withApi(page);
  await page.goto(base + "?b=CTR0001");
  await page.waitForSelector(".round");
  assert.equal(await page.locator(".round").count(), 2, "round older than 7 days is hidden");
  assert.doesNotMatch(await page.textContent("#rounds"), /2312611099999/);
  const first = page.locator(".round").first();
  assert.match(await first.textContent(), /BEST Express/);
  assert.match(await first.textContent(), /2 กล่อง/);
  assert.match(await first.textContent(), /ใหม่/);
  assert.match(await first.textContent(), /ส่งไม่ครบ แก้ว 1 ลัง/);
  const track = first.locator("a[data-track]").first();
  assert.equal(await track.getAttribute("href"), "https://www.best-inc.co.th/track?bills=66851006295154");
  await first.locator("button[data-copy]").first().click();
  await page.waitForSelector(".toast.show");
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), "66851006295154");
  assert.match(await page.textContent("#stats"), /2\s*รอบใน 7 วัน/);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "branch.png"), fullPage: true });

  // จำสาขาไว้: เปิดหน้า /parcel/ เปล่า ๆ ก็กลับมาที่สาขาเดิม
  await page.goto(base);
  await page.waitForSelector(".round");
  assert.match(await page.textContent("#bName"), /สาขานางรอง/);
  await page.click("#change");
  await page.waitForSelector("#pick:not([hidden])");
  assert.doesNotMatch(page.url(), /\?b=/);

  // สาขาที่ยังไม่มีของ
  await page.goto(base + "?b=TR0003");
  await page.waitForSelector("#rounds .empty");
  assert.match(await page.textContent("#rounds"), /ไม่มีพัสดุในช่วง 7 วัน/);

  // กว้างจอเดสก์ท็อป ไม่มีเลื่อนแนวนอนที่มือถือ
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  assert.equal(overflow, false, "no horizontal scroll at phone width");
  await page.close();

  // ---------- 3) แอดมินลบรอบ ----------
  page = await ctx.newPage();
  await withApi(page);
  page.on("dialog", (d) => d.accept());
  await page.goto(base + "#admin");
  await page.fill("#pw", "chatory99"); // แท็บใหม่ = sessionStorage ใหม่ ต้องล็อกอินอีกครั้ง
  await page.click("#loginForm button[type=submit]");
  await page.waitForSelector(".rec-item");
  await page.locator(".rec-item button[data-del]").first().click();
  await page.waitForFunction(() => document.querySelectorAll(".rec-item").length === 1);
  assert.equal(db.rows.length, 3, "newest round deleted, older rows (incl. >7 days) kept in the sheet");
  await page.close();

  assert.deepEqual(errors, [], "no page errors");
  await browser.close();
  server.close();
  console.log("parcel e2e: all checks passed");
})().catch((e) => { console.error(e); process.exit(1); });
