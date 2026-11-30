// ทดสอบตรรกะของ docs/apps-script/เลขพัสดุชาโทรี่.gs (ส่วนที่ไม่ต้องใช้ Google)
// Run: node --test tests/*.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const src = readFileSync(new URL("../docs/apps-script/เลขพัสดุชาโทรี่.gs", import.meta.url), "utf8");
const dir = mkdtempSync(join(tmpdir(), "gs-parcel-"));
writeFileSync(join(dir, "script.cjs"), src);
const gs = createRequire(import.meta.url)(join(dir, "script.cjs"));

const HEAD_B = ["แบรนด์", "กุญแจสาขา", "ชื่อสาขา"];
const branchesSheet = () => [HEAD_B, ...gs.DEFAULT_BRANCHES, ["chanour", "S1", "CN-3104-01 · นางรอง บุรีรัมย์"]];
const d = (s) => new Date(s);

function fakeDb({ rows = [gs.HEAD_ROWS], password = "secret1", now = d("2026-11-30T03:00:00Z") } = {}) {
  const db = {
    rows,
    failCount: 0,
    readRows: () => db.rows,
    readBranches: branchesSheet,
    appendRows: (r) => { db.rows = db.rows.concat(r); },
    deleteRound: (id) => { const n = db.rows.length; db.rows = db.rows.filter((r, i) => i === 0 || r[0] !== id); return n - db.rows.length; },
    password: () => password,
    now: () => now,
    fails: { get: () => db.failCount, add: () => { db.failCount++; }, clear: () => { db.failCount = 0; } },
  };
  return db;
}

test("parseNumbers: splits lines/spaces/commas, uppercases, dedupes, drops junk", () => {
  assert.deepEqual(gs.parseNumbers("66851001185054\n 66851001185054 , th0915ekx18t2d;  ab\n\n2312611008305"),
    ["66851001185054", "TH0915EKX18T2D", "2312611008305"]);
  assert.deepEqual(gs.parseNumbers(["x-12 34", null, "abcd"]), ["X-1234", "ABCD"]);
  assert.deepEqual(gs.parseNumbers(""), []);
});

test("newRoundId looks like the Chanour sheet's ids", () => {
  const id = gs.newRoundId(Date.UTC(2026, 10, 18, 7, 0), 0.5);
  assert.match(id, /^R[0-9A-Z]{9,12}$/);
  assert.notEqual(gs.newRoundId(1, 0.1), gs.newRoundId(1, 0.9));
});

test("default branches: 34 unique keys, chatory + torii only", () => {
  const list = gs.branchesFromValues(branchesSheet());
  assert.equal(list.length, 34);
  assert.equal(new Set(list.map((b) => b.key)).size, 34);
  assert.ok(list.every((b) => ["chatory", "torii"].includes(b.brand)));
  assert.ok(!list.some((b) => b.key === "S1"), "chanour rows are ignored");
});

test("rounds: groups by round id, newest first, ignores other brands", () => {
  const rows = [gs.HEAD_ROWS,
    ["R1", d("2026-11-18T03:00:00Z"), "chatory", "CTR0001", "CTR0001 · สาขานางรอง บุรีรัมย์", "best", "66851001185054", 2, "หมวก 1 ใบ"],
    ["R1", d("2026-11-18T03:00:00Z"), "chatory", "CTR0001", "CTR0001 · สาขานางรอง บุรีรัมย์", "best", 66851000185078, 2, "หมวก 1 ใบ"],
    ["R2", "20/11/2026 10:30", "chatory", "CTR0001", "CTR0001 · สาขานางรอง บุรีรัมย์", "NIM", "2312611008305", 1, ""],
    ["RX", d("2026-11-21T03:00:00Z"), "chanour", "S2", "CN-8009-01", "best", "111111111", 1, ""],
    ["R3", d("2026-11-19T03:00:00Z"), "torii", "TR0001", "TR0001 · สาขาปะคำ บุรีรัมย์", "flash", "TH12345", 1, ""],
  ];
  const all = gs.roundsFromValues(rows);
  assert.deepEqual(all.map((r) => r.round), ["R2", "R3", "R1"]);
  const r1 = all.find((r) => r.round === "R1");
  assert.deepEqual(r1.numbers, ["66851001185054", "66851000185078"]);
  assert.equal(r1.boxes, 2);
  assert.equal(all[0].carrier, "nim");
  assert.equal(all[0].at, Date.UTC(2026, 10, 20, 3, 30)); // 10:30 เวลาไทย
  assert.deepEqual(gs.roundsFromValues(rows, { key: "ctr0001" }).map((r) => r.round), ["R2", "R1"]);
  assert.deepEqual(gs.findNumber(rows, " th12345 ").map((r) => r.round), ["R3"]);
  assert.deepEqual(gs.findNumber(rows, "111111111"), [], "other brand not searchable");
});

test("public actions: branches / parcels need no password", () => {
  const db = fakeDb();
  assert.equal(gs.handle("branches", {}, db).branches.length, 34);
  const empty = gs.handle("parcels", { b: "CTR0003" }, db);
  assert.equal(empty.ok, true);
  assert.equal(empty.branch.name, "CTR0003 · สาขามมส (มหาสารคาม) มหาสารคาม");
  assert.deepEqual(empty.rounds, []);
  assert.equal(gs.handle("parcels", { b: "NOPE" }, db).error, "unknown_branch");
  assert.equal(gs.handle("parcels", {}, db).error, "missing_branch");
});

test("admin: password required, wrong attempts counted and locked", () => {
  const db = fakeDb();
  assert.equal(gs.handle("recent", { password: "x" }, db).error, "bad_password");
  assert.equal(gs.handle("login", { password: "secret1" }, db).ok, true);
  assert.equal(db.failCount, 0);
  for (let i = 0; i < gs.CFG.MAX_FAILS; i++) gs.handle("login", { password: "bad" }, db);
  assert.equal(gs.handle("login", { password: "secret1" }, db).error, "locked");
  assert.equal(gs.handle("login", { password: "" }, fakeDb({ password: "" })).error, "no_admin_password");
});

test("admin add → branch sees it → delete removes it", () => {
  const db = fakeDb();
  const res = gs.handle("add", { password: "secret1", key: "TR0002", carrier: "BEST", numbers: "66851006295154\n66851004295447\n66851006295154", note: " ส่งไม่ครบ " }, db);
  assert.equal(res.ok, true);
  assert.equal(res.round.boxes, 2);
  assert.equal(db.rows.length, 3);
  const row = db.rows[1];
  assert.equal(row[0], res.round.round);
  assert.equal(row[2], "torii");
  assert.equal(row[3], "TR0002");
  assert.equal(row[4], "TR0002 · สาขาสูงเม่น แพร่");
  assert.equal(row[5], "best");
  assert.equal(row[6], "66851006295154");
  assert.equal(row[7], 2);
  assert.equal(row[8], "ส่งไม่ครบ");

  const seen = gs.handle("parcels", { b: "tr0002" }, db);
  assert.equal(seen.rounds.length, 1);
  assert.deepEqual(seen.rounds[0].numbers, ["66851006295154", "66851004295447"]);

  assert.equal(gs.handle("recent", { password: "secret1" }, db).rounds.length, 1);
  assert.equal(gs.handle("delete", { password: "secret1", round: res.round.round }, db).removed, 2);
  assert.equal(gs.handle("delete", { password: "secret1", round: res.round.round }, db).error, "unknown_round");
  assert.equal(gs.handle("parcels", { b: "TR0002" }, db).rounds.length, 0);
});

test("admin add validation", () => {
  const db = fakeDb(), pw = "secret1";
  assert.equal(gs.handle("add", { password: pw, key: "S1", carrier: "best", numbers: "12345" }, db).error, "unknown_branch");
  assert.equal(gs.handle("add", { password: pw, key: "CTR0001", carrier: "", numbers: "12345" }, db).error, "missing_carrier");
  assert.equal(gs.handle("add", { password: pw, key: "CTR0001", carrier: "best", numbers: " ,, " }, db).error, "missing_numbers");
  const many = Array.from({ length: 61 }, (_, i) => "N" + (10000 + i)).join("\n");
  assert.equal(gs.handle("add", { password: pw, key: "CTR0001", carrier: "best", numbers: many }, db).error, "too_many_numbers");
  assert.equal(db.rows.length, 1, "nothing written");
});
