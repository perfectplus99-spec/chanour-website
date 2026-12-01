// End-to-end check of /scn/parcel in a real browser (Chromium via Playwright).
// Run: node tests/scn-parcel.e2e.cjs   (serves the repo locally; the Apps Script web app is mocked
// with the real search code from scn/apps-script/Code.gs)
const { chromium } = require("playwright");
const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const API = "https://script.test/macros/s/X/exec";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gs-"));
fs.copyFileSync(path.join(ROOT, "scn/apps-script/Code.gs"), path.join(tmp, "code.cjs"));
const { searchRows } = require(path.join(tmp, "code.cjs"));
const SHOTS = process.env.SHOTS || "";

const today = new Date();
const daysAgo = n => { const d = new Date(today); d.setDate(d.getDate() - n); return d; };
const ROWS = [
  [daysAgo(2), "SCN-0098", "ร้านกาแฟบ้านสวน", "0812345678", "แก้วเบียร์สกรีนโลโก้ 1 สี", "120 ใบ", "Flash", "TH01234567890A", ""],
  [daysAgo(0), "SCN-0105", "ร้านกาแฟบ้านสวน", "081-234-5678", "แก้วใส 16 oz สกรีน 2 สี", "300 ใบ", "", "", "กำลังอบสี คาดว่าส่งได้พรุ่งนี้"],
  [daysAgo(1), "SCN-0101", "สมชาย ใจดี", "0899999999", "แก้วมักสกรีนรอบใบ", "1,000 ใบ", "รถโรงงานส่งเอง", "", "ส่งถึงหน้าร้านช่วงบ่าย"],
  [daysAgo(9), "SCN-0071", "<img src=x onerror=alert(1)>", "0877777777", "<b>xss</b>", "1", "ไปรษณีย์ไทย", "EF123456789TH", ""],
];

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css" };
function serve() {
  return new Promise(res => {
    const srv = http.createServer((req, rsp) => {
      let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
      if (p.endsWith("/")) p += "index.html";
      const f = path.join(ROOT, p);
      if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { rsp.writeHead(404); return rsp.end(); }
      rsp.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" });
      fs.createReadStream(f).pipe(rsp);
    }).listen(0, () => res(srv));
  });
}

let failures = 0;
const ok = (cond, name) => { console.log((cond ? "PASS " : "FAIL ") + name); if (!cond) failures++; };

(async () => {
  const srv = await serve();
  const base = `http://localhost:${srv.address().port}`;
  const browser = await chromium.launch();
  let apiCalls = 0;

  async function open(url, { api = true, fail = false } = {}) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: true, hasTouch: true, locale: "th-TH", permissions: ["clipboard-read", "clipboard-write"] });
    const page = await ctx.newPage();
    page.on("pageerror", e => ok(false, "page error: " + e.message));
    page.on("dialog", d => { ok(false, "unexpected dialog (XSS?)"); d.dismiss(); });
    await page.route("**/fonts.googleapis.com/**", r => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
    if (api) {
      await page.route("**/scn/parcel/config.js", async r => {
        const body = fs.readFileSync(path.join(ROOT, "scn/parcel/config.js"), "utf8").replace('API_URL: ""', `API_URL: "${API}"`)
          .replace('LINE_URL: ""', 'LINE_URL: "https://lin.ee/example"').replace('PHONE: ""', 'PHONE: "081-000-0000"');
        r.fulfill({ status: 200, contentType: "text/javascript", body });
      });
    }
    await page.route(API + "*", r => {
      apiCalls++;
      if (fail) return r.abort();
      const q = new URL(r.request().url()).searchParams.get("q");
      r.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(searchRows(ROWS, q)) });
    });
    await page.goto(base + url);
    return { page, ctx };
  }

  // 1. phone search → two orders, newest (preparing) first
  {
    const { page, ctx } = await open("/scn/parcel/");
    await page.fill("#q", "081-234-5678");
    await page.click("#go");
    await page.waitForSelector(".parcel");
    const cards = await page.$$eval(".parcel", els => els.map(e => e.innerText));
    ok(cards.length === 2, "phone finds 2 orders");
    ok(/กำลังเตรียมจัดส่ง/.test(cards[0]) && /SCN-0105/.test(cards[0]), "newest order first, preparing");
    ok(/จัดส่งแล้ว/.test(cards[1]) && /TH01234567890A/.test(cards[1]) && /Flash Express/.test(cards[1]), "shipped card shows carrier + number");
    ok(!(await page.content()).includes("0812345678") || /[?&]q=/.test(page.url()), "phone only in the URL/input, not in results");
    const href = await page.getAttribute(".parcel >> nth=1 >> a.btn", "href");
    ok(href === "https://www.flashexpress.co.th/fle/tracking?se=TH01234567890A", "Flash tracking link");
    await page.click(".parcel >> nth=1 >> button.copy");
    ok((await page.evaluate(() => navigator.clipboard.readText())) === "TH01234567890A", "copy button copies tracking number");
    ok(/q=081-234-5678/.test(decodeURIComponent(page.url())), "query kept in URL for sharing");
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "scn-parcel-results.png"), fullPage: true });
    await ctx.close();
  }

  // 2. ?q= link from the factory opens straight to the result; self-delivery has no track button
  {
    const { page, ctx } = await open("/scn/parcel/?q=scn-0101");
    await page.waitForSelector(".parcel");
    const t = await page.innerText(".parcel");
    ok(/รถโรงงานส่งเอง/.test(t) && /จัดส่งแล้ว/.test(t), "self delivery shown as shipped");
    ok((await page.$$(".parcel a.btn")).length === 0, "no tracking button for self delivery");
    ok(/สมชาย ใ\*\*\*/.test(t) && !/ใจดี/.test(t), "name masked");
    await ctx.close();
  }

  // 3. HTML in the sheet is shown as text
  {
    const { page, ctx } = await open("/scn/parcel/?q=EF123456789TH");
    await page.waitForSelector(".parcel");
    ok((await page.$$(".parcel img, .parcel b:text('xss')")).length === 0, "sheet HTML escaped");
    ok(/track\.thailandpost/.test(await page.getAttribute(".parcel a.btn", "href")), "Thailand Post link");
    await ctx.close();
  }

  // 4. not found + contact buttons; short input warns without calling the API
  {
    const { page, ctx } = await open("/scn/parcel/");
    const before = apiCalls;
    await page.fill("#q", "0812");
    await page.click("#go");
    ok(/ไม่ครบ/.test(await page.innerText("#msg")) && apiCalls === before, "short phone rejected locally");
    await page.fill("#q", "0800000000");
    await page.press("#q", "Enter");
    await page.waitForSelector(".empty");
    ok(/ไม่พบข้อมูล/.test(await page.innerText(".empty")), "not found message");
    ok((await page.$$(".empty a[href^='https://lin.ee']")).length === 1, "LINE button on not found");
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "scn-parcel-empty.png"), fullPage: true });
    await ctx.close();
  }

  // 5. network failure → friendly error
  {
    const { page, ctx } = await open("/scn/parcel/?q=0812345678", { fail: true });
    await page.waitForFunction(() => /เชื่อมต่อระบบไม่สำเร็จ/.test(document.querySelector("#msg").textContent));
    ok(true, "network error message");
    ok(!(await page.isDisabled("#go")), "button usable again after error");
    await ctx.close();
  }

  // 6. not configured → says so; demo mode works without any API
  {
    const { page, ctx } = await open("/scn/parcel/", { api: false });
    ok(/ยังไม่ได้เชื่อม/.test(await page.innerText("#msg")) && await page.isDisabled("#go"), "unconfigured page says not ready");
    await page.goto(base + "/scn/parcel/?demo=1&q=0812345678");
    await page.waitForSelector(".parcel");
    ok((await page.$$(".parcel")).length === 3, "demo mode shows sample results");
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "scn-parcel-demo.png"), fullPage: true });
    const overflow = await page.evaluate(() => window.innerWidth !== 390 || document.documentElement.scrollWidth > 390);
    ok(!overflow, "no horizontal scroll at phone width");
    await ctx.close();
  }

  await browser.close();
  srv.close();
  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
})();
