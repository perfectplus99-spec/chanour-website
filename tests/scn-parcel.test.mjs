// Tests for the SCN parcel lookup: the sheet's Apps Script search and the page's carrier/date rules.
// Run: node --test tests/*.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import CONFIG from "../scn/parcel/config.js";
import { findCarrier, trackUrl, thaiDate, sinceText, precheck } from "../scn/parcel/logic.js";

const src = readFileSync(new URL("../scn/apps-script/Code.gs", import.meta.url), "utf8");
const dir = mkdtempSync(join(tmpdir(), "gs-"));
writeFileSync(join(dir, "code.cjs"), src);
const gs = createRequire(import.meta.url)(join(dir, "code.cjs"));

//        A date                    B order      C name            D phone          E items        F qty   G carrier        H tracking         I note
const ROWS = [
  [new Date(2026, 10, 20),  "SCN-0001", "สมชาย ใจดี",     "081-234-5678",  "แก้วเบียร์",  "120", "Flash",        "TH01234567890A", ""],
  [new Date(2026, 10, 28),  "SCN-0002", "สมชาย ใจดี",     812345678,       "แก้วช็อต",   "50",  "",             "",               "รอสีแห้ง"],
  ["1/11/2569",             "SCN-0003", "ร้านกาแฟบ้านสวน", "+66 89 999 9999", "แก้วมัก",   "1000","ไปรษณีย์ไทย", "EF123456789TH",  ""],
  ["",                      "",         "",               "",              "",           "",    "",             "",               ""],
  [new Date(2026, 10, 25),  "SCN-0004", "ลูกค้า",          "0855555555",    "แก้วใส",     "10",  "J&T",          "820012345678",   ""],
];

test("phone normalisation", () => {
  assert.equal(gs.normalizePhone("081-234-5678"), "0812345678");
  assert.equal(gs.normalizePhone(812345678), "0812345678");          // sheet dropped the leading 0
  assert.equal(gs.normalizePhone("+66 81 234 5678"), "0812345678");
  assert.equal(gs.normalizePhone("021234567"), "021234567");          // landline
  assert.equal(gs.normalizePhone("12345"), "");
});

test("query classification", () => {
  assert.equal(gs.classifyQuery("").type, "empty");
  assert.deepEqual(gs.classifyQuery("081 234 5678").type, "phone");
  assert.equal(gs.classifyQuery("08123").type, "invalid");
  assert.equal(gs.classifyQuery("ab").type, "invalid");
  assert.deepEqual(gs.classifyQuery("scn-0001"), { type: "code", value: "SCN0001" });
});

test("search by phone returns every order of that phone, newest first, without the phone itself", () => {
  const r = gs.searchRows(ROWS, "0812345678");
  assert.equal(r.ok, true);
  assert.deepEqual(r.results.map(x => x.order), ["SCN-0002", "SCN-0001"]);
  assert.equal(r.results[0].status, "preparing");
  assert.equal(r.results[1].status, "shipped");
  assert.equal(r.results[0].date, "2026-11-28");
  assert.equal(r.results[0].phoneLast4, "5678");
  assert.equal(r.results[0].name, "สมชาย ใ***");
  assert.ok(!JSON.stringify(r).includes("0812345678"), "full phone must not leak");
  assert.ok(!JSON.stringify(r).includes("ใจดี"), "full name must not leak");
});

test("search by order number or tracking number (any case, dashes optional)", () => {
  assert.deepEqual(gs.searchRows(ROWS, "scn0003").results.map(x => x.order), ["SCN-0003"]);
  assert.deepEqual(gs.searchRows(ROWS, "ef 123456789 th").results.map(x => x.order), ["SCN-0003"]);
  assert.equal(gs.searchRows(ROWS, "SCN-0003").results[0].date, "2026-11-01"); // Buddhist-year text date
  assert.deepEqual(gs.searchRows(ROWS, "820012345678").results.map(x => x.order), ["SCN-0004"]); // all-digit tracking
});

test("no partial matches and no results for unknown", () => {
  assert.equal(gs.searchRows(ROWS, "SCN-000").total, 0);
  assert.equal(gs.searchRows(ROWS, "0800000000").total, 0);
  assert.equal(gs.searchRows(ROWS, "").ok, false);
});

test("name masking keeps Thai vowels/tone marks intact", () => {
  assert.equal(gs.maskName("ร้านกาแฟบ้านสวน"), "ร้านกาแฟ***");
  assert.equal(gs.maskName("น้ำ"), "น้***");
  assert.equal(gs.maskName("บริษัท ดีดี จำกัด"), "บริษัท ดี***");
  assert.equal(gs.maskName(""), "");
});

test("carrier detection from the sheet text or the tracking number", () => {
  const C = CONFIG.CARRIERS;
  assert.equal(findCarrier("flash", "", C).key, "flash");
  assert.equal(findCarrier("ไปรษณีย์ไทย EMS", "", C).key, "thpost");
  assert.equal(findCarrier("", "EF123456789TH", C).key, "thpost");
  assert.equal(findCarrier("", "TH01234567890A", C).key, "flash");
  assert.equal(findCarrier("", "SPXTH0123456789", C).key, "spx");
  assert.equal(findCarrier("รถโรงงานส่งเอง", "", C).key, "self");
  assert.equal(findCarrier("ขนส่งท้องถิ่น", "X1", C).key, "other");
  assert.equal(findCarrier("", "", C), null);
});

test("tracking links", () => {
  const C = CONFIG.CARRIERS, F = CONFIG.FALLBACK_TRACK_URL;
  assert.equal(trackUrl(findCarrier("ไปรษณีย์", "", C), "EF123456789TH", F), "https://track.thailandpost.co.th/?trackNumber=EF123456789TH");
  assert.equal(trackUrl(findCarrier("J&T", "", C), "820012345678", F), "https://t.17track.net/th#nums=820012345678");
  assert.equal(trackUrl(findCarrier("ส่งเอง", "", C), "ABC", F), "");
  assert.equal(trackUrl(null, "", F), "");
});

test("dates and pre-checks", () => {
  assert.equal(thaiDate("2026-11-28"), "28 พ.ย. 2569");
  assert.equal(sinceText("2026-11-28", new Date(2026, 10, 30)), "2 วันก่อน");
  assert.equal(sinceText("2026-11-30", new Date(2026, 10, 30)), "วันนี้");
  assert.ok(precheck(""));
  assert.ok(precheck("0812"));
  assert.equal(precheck("0812345678"), "");
  assert.equal(precheck("SCN-0001"), "");
});

// ---------- staff page (doPost) ----------
const fakeAuth = (password = "test-pass") => {
  let fails = 0;
  return { password: () => password, fails: () => fails, setFails: n => (fails = n), get count() { return fails; } };
};
const fakeStore = rows => ({
  rows: () => rows,
  append: v => { rows.push(v); return rows.length - 1; },
  update: (i, v) => { rows[i] = v; },
});
const NOW = new Date(2026, 11, 1, 10, 0);

test("staff password: unset, wrong, lockout after 10 tries, reset on success", () => {
  assert.equal(gs.checkPassword("x", fakeAuth("")), "unset");
  const a = fakeAuth();
  assert.equal(gs.checkPassword("nope", a), "wrong");
  assert.equal(gs.checkPassword("test-pass", a), "ok");
  assert.equal(a.count, 0);
  for (let i = 0; i < 10; i++) gs.checkPassword("nope", a);
  assert.equal(gs.checkPassword("test-pass", a), "locked", "right password still locked out");
  const r = gs.handleStaff({ action: "list", password: "bad" }, fakeStore([]), fakeAuth(), NOW);
  assert.equal(r.ok, false);
  assert.equal(r.error, "wrong");
  assert.ok(!("orders" in r));
});

test("staff list shows full name/phone, newest first, skips blank rows", () => {
  const rows = ROWS.map(r => [...r]);
  const r = gs.handleStaff({ action: "list", password: "test-pass" }, fakeStore(rows), fakeAuth(), NOW);
  assert.equal(r.ok, true);
  assert.equal(r.orders.length, 4);
  assert.equal(r.orders[0].order, "SCN-0002");
  assert.equal(r.orders[0].name, "สมชาย ใจดี");
  assert.equal(r.orders[0].phone, "081-234-5678");
  assert.equal(r.orders.find(o => o.order === "SCN-0003").index, 2);
});

test("staff add: auto order number, today's date, phone tidied, formula text neutralised", () => {
  const rows = ROWS.map(r => [...r]);
  const r = gs.handleStaff({ action: "save", password: "test-pass", entry: { name: "=HYPERLINK(1)", phone: "0812223333", items: "แก้วใส", qty: "100 ใบ" } }, fakeStore(rows), fakeAuth(), NOW);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.order.order, "SCN-0005");
  assert.equal(r.order.date, "2026-12-01");
  assert.equal(r.order.status, "preparing");
  const row = rows[rows.length - 1];
  assert.equal(row[2], "'=HYPERLINK(1)");
  assert.equal(row[3], "081-222-3333");
  // the new order is findable by the customer page
  assert.equal(gs.searchRows(rows, "081-222-3333").results[0].order, "SCN-0005");
});

test("staff edit: add tracking to an existing row; stale row is refused", () => {
  const rows = ROWS.map(r => [...r]);
  const store = fakeStore(rows);
  const entry = { date: "2026-11-28", order: "SCN-0002", name: "สมชาย ใจดี", phone: "0812345678", items: "แก้วช็อต", qty: "50", carrier: "Flash", tracking: "th 0123 4567 890a" };
  const r = gs.handleStaff({ action: "save", password: "test-pass", index: 1, expectOrder: "SCN-0002", entry }, store, fakeAuth(), NOW);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(rows[1][7], "TH01234567890A");
  assert.equal(gs.searchRows(rows, "SCN-0002").results[0].status, "shipped");
  const stale = gs.handleStaff({ action: "save", password: "test-pass", index: 1, expectOrder: "SCN-0099", entry }, store, fakeAuth(), NOW);
  assert.equal(stale.error, "conflict");
});

test("staff validation", () => {
  assert.ok(gs.cleanEntry({ name: "" }, NOW).error);
  assert.ok(gs.cleanEntry({ name: "ก", phone: "123" }, NOW).error);
  assert.ok(gs.cleanEntry({ name: "ก", tracking: "เลข" }, NOW).error);
  assert.ok(gs.cleanEntry({ name: "ก", date: "31/12" }, NOW).error);
  assert.equal(gs.cleanEntry({ name: "ก" }, NOW).values[3], "");
  assert.equal(gs.nextOrderNo([]), "SCN-0001");
  assert.equal(gs.nextOrderNo([[0, "SCN-9999"]]), "SCN-10000");
  assert.equal(gs.prettyPhone("021234567"), "02-123-4567");
});
