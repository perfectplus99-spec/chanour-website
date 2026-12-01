// End-to-end check of /scn/staff (staff entry page) in Chromium.
// Run: node tests/scn-staff.e2e.cjs   — the Apps Script web app is mocked with the real
// handleStaff/searchRows from scn/apps-script/Code.gs over an in-memory sheet.
const { chromium } = require("playwright");
const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const API = "https://script.test/macros/s/X/exec";
const PASSWORD = "test-pass";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gs-"));
fs.copyFileSync(path.join(ROOT, "scn/apps-script/Code.gs"), path.join(tmp, "code.cjs"));
const gs = require(path.join(tmp, "code.cjs"));
const SHOTS = process.env.SHOTS || "";

const d = n => { const x = new Date(); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - n); return x; };
const rows = [
  [d(2), "SCN-0098", "ร้านกาแฟบ้านสวน", "081-234-5678", "แก้วเบียร์สกรีน 1 สี", "120 ใบ", "Flash", "TH01234567890A", ""],
  [d(1), "SCN-0101", "สมชาย ใจดี", "089-999-9999", "แก้วมักสกรีนรอบใบ", "1,000 ใบ", "ส่งเอง", "", ""],
  [d(0), "SCN-0105", "ร้านชานมหวานใจ", "086-555-1212", "แก้วใส 16 oz สกรีน 2 สี", "300 ใบ", "", "", "กำลังอบสี"],
];
let fails = 0;
const auth = { password: () => PASSWORD, fails: () => fails, setFails: n => (fails = n) };
const store = { rows: () => rows, append: v => { rows.push(v); return rows.length - 1; }, update: (i, v) => { rows[i] = v; } };

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
const serve = () => new Promise(res => {
  const srv = http.createServer((req, rsp) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p.endsWith("/")) p += "index.html";
    const f = path.join(ROOT, p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { rsp.writeHead(404); return rsp.end(); }
    rsp.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" });
    fs.createReadStream(f).pipe(rsp);
  }).listen(0, () => res(srv));
});

let failures = 0;
const ok = (cond, name) => { console.log((cond ? "PASS " : "FAIL ") + name); if (!cond) failures++; };

(async () => {
  const srv = await serve();
  const base = `http://localhost:${srv.address().port}`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: true, hasTouch: true, locale: "th-TH", permissions: ["clipboard-read", "clipboard-write"] });
  const page = await ctx.newPage();
  page.on("pageerror", e => ok(false, "page error: " + e.message));
  await page.route("**/fonts.googleapis.com/**", r => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await page.route("**/scn/parcel/config.js", r => r.fulfill({ status: 200, contentType: "text/javascript",
    body: fs.readFileSync(path.join(ROOT, "scn/parcel/config.js"), "utf8").replace('API_URL: ""', `API_URL: "${API}"`) }));
  let posts = 0;
  await page.route(API + "*", r => {
    const req = r.request();
    if (req.method() !== "POST") return r.abort();
    posts++;
    if (posts === 1) ok(/^text\/plain/.test(req.headers()["content-type"] || ""), "POST is a simple request (no CORS preflight)");
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(gs.handleStaff(JSON.parse(req.postData()), store, auth)) });
  });

  await page.goto(base + "/scn/staff/");
  ok(await page.isVisible("#login") && !(await page.isVisible("#app")), "starts at the login screen");

  // wrong password
  await page.fill("#pw", "nope");
  await page.click("#login-go");
  await page.waitForFunction(() => /ไม่ถูกต้อง/.test(document.querySelector("#login-msg").textContent));
  ok(!(await page.isVisible("#app")), "wrong password stays out");

  // right password
  await page.fill("#pw", PASSWORD);
  await page.press("#pw", "Enter");
  await page.waitForSelector("#app:not([hidden]) .parcel");
  ok((await page.$$("#list .parcel")).length === 1, "'waiting' tab shows only the order without tracking (self-delivery excluded)");
  ok(/\(1\)/.test(await page.innerText("#n-wait")) && /\(3\)/.test(await page.innerText("#n-all")), "tab counts");
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "scn-staff-list.png"), fullPage: true });

  // add a new order
  await page.click("#add");
  await page.waitForSelector("#editor[open]");
  ok(/^\d{4}-\d{2}-\d{2}$/.test(await page.inputValue("#e-date")), "date defaults to today");
  await page.click("#save");
  ok(/ชื่อลูกค้า/.test(await page.innerText("#ed-msg")), "name is required");
  await page.fill("#e-name", "คาเฟ่ริมทุ่ง");
  await page.fill("#e-phone", "0927778888");
  await page.fill("#e-items", "แก้วกาแฟร้อนสกรีน 1 สี");
  await page.fill("#e-qty", "500 ใบ");
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "scn-staff-add.png") });
  await page.click("#save");
  await page.waitForSelector("#editor", { state: "hidden" });
  await page.waitForFunction(() => /SCN-0106/.test(document.querySelector("#list").textContent));
  ok(rows.length === 4 && rows[3][1] === "SCN-0106" && rows[3][3] === "092-777-8888", "new row written with next order number");
  ok(/บันทึก SCN-0106/.test(await page.innerText("#toast")), "toast confirms save");

  // add tracking to SCN-0105 without choosing a carrier → guessed as Flash
  await page.fill("#filter", "หวานใจ");
  await page.click("#list .parcel >> text=ใส่เลขพัสดุ");
  await page.waitForSelector("#editor[open]");
  ok((await page.inputValue("#e-name")) === "ร้านชานมหวานใจ", "editor prefilled from the row");
  await page.fill("#e-tracking", "th 0999 8887 776b");
  await page.click("#save");
  await page.waitForSelector("#editor", { state: "hidden" });
  await page.waitForFunction(() => !/ใส่เลขพัสดุ/.test(document.querySelector("#list").textContent));
  const r105 = rows.find(r => r[1] === "SCN-0105");
  ok(r105[7] === "TH09998887776B" && r105[6] === "Flash Express", "tracking saved and carrier guessed");
  const cust = gs.searchRows(rows, "086-555-1212");
  ok(cust.results[0].status === "shipped" && cust.results[0].tracking === "TH09998887776B", "customer page now sees it as shipped");

  // copy the customer message
  await page.click("#toast-copy");
  const msg = await page.evaluate(() => navigator.clipboard.readText());
  ok(/SCN-0105/.test(msg) && /TH09998887776B/.test(msg) && /\/scn\/parcel\/\?q=SCN-0105/.test(msg), "copied customer message has number + link");

  // password changed in the sheet → next call logs out
  const realPw = auth.password;
  auth.password = () => "changed-pass";
  await page.click("#reload");
  await page.waitForSelector("#login:not([hidden])");
  ok(/ไม่ถูกต้อง/.test(await page.innerText("#login-msg")), "stale password returns to login");
  auth.password = realPw;

  const overflow = await page.evaluate(() => window.innerWidth !== 390 || document.documentElement.scrollWidth > 390);
  ok(!overflow, "no horizontal scroll at phone width");

  await browser.close();
  srv.close();
  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
})();
