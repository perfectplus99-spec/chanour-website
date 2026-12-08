/**
 * ระบบหลังบ้านของหน้าโหวตเครื่องมือดีเด่น (chanourth.com/vote/)
 * เก็บโหวตลงกูเกิลชีตที่สคริปต์นี้ผูกอยู่ และตรวจรหัสผู้บริหารที่ฝั่งกูเกิล (รหัสไม่อยู่ในหน้าเว็บ)
 * วิธีติดตั้งดูที่ docs/คู่มือตั้งค่าหน้าโหวต.md
 */

// รหัสเข้าห้องผู้บริหาร: แก้ตรงนี้ก่อนกด Deploy (อย่าใช้รหัสที่เขียนไว้ในไฟล์บน GitHub)
const EXEC_CODE = "ใส่รหัสผู้บริหารที่นี่";

const VOTE_PTS_NOTE = "พนักงาน 1 โหวต = 1 คะแนน, มงกุฎผู้บริหาร = 3 คะแนน";
const MAX_FAILS = 8;           // ใส่รหัสผิดได้กี่ครั้ง ก่อนล็อก
const LOCK_SECONDS = 600;      // ล็อกนานเท่าไร (วินาที)

const TABS = {
  votes: ["เดือน", "รหัสโหวต", "ชื่อผู้โหวต", "รหัสผู้โหวต", "เลือก", "ชื่อคนที่เลือก", "เวลา"],
  exec: ["เดือน", "มงกุฎ (รหัส)", "เวลา"],
  config: ["เดือน", "ผู้นำเสนอ", "ประกาศผลแล้ว"],
};
const NAMES = {p01:"แพม",p02:"พี่แต",p03:"เดย์",p04:"แพรว",p05:"เต้ย",p06:"โส",p07:"หม่อนไหม",p08:"แนท",p09:"แต๋ม",p10:"แตง",p11:"เฟิร์น",p12:"ด้า"};
const ALL_IDS = Object.keys(NAMES);

function doGet() {
  return out_({ ok: true, service: "vote", note: VOTE_PTS_NOTE });
}

function doPost(e) {
  let req;
  try { req = JSON.parse((e && e.postData && e.postData.contents) || "{}"); } catch (err) { return out_({ ok: false, error: "bad_json" }); }
  const month = String(req.month || "");
  if (!/^\d{4}-\d{2}$/.test(month)) return out_({ ok: false, error: "bad_month" });
  const action = String(req.action || "");
  try {
    if (action === "state") return out_(state_(month, req.code));
    if (action === "login") return out_(checkCode_(req.code) ? { ok: true } : codeError_());
    const lock = LockService.getScriptLock();
    lock.waitLock(15000);
    try {
      if (action === "vote") return out_(vote_(month, req));
      if (!checkCode_(req.code)) return out_(codeError_());
      if (action === "exec") return out_(saveExec_(month, req.pick));
      if (action === "config") return out_(saveConfig_(month, req.presenters, req.revealed));
      if (action === "del") return out_(delVote_(month, String(req.id || "")));
    } finally { lock.releaseLock(); }
    return out_({ ok: false, error: "bad_action" });
  } catch (err) {
    return out_({ ok: false, error: "server", detail: String(err && err.message || err) });
  }
}

// ---------- actions ----------
function state_(month, code) {
  const isExec = !!code && checkCode_(code);
  const cfg = getConfig_(month);
  const rows = rowsFor_("votes", month);
  const voters = rows.map(r => ({ id: String(r[1]), voter: String(r[2]), at: Number(r[6]) || 0 }));
  const res = { ok: true, month: month, voters: voters, config: cfg, exec: isExec, results: null };
  if (isExec || (cfg && cfg.revealed)) {
    const counts = {};
    rows.forEach(r => { const p = String(r[4]); if (NAMES[p]) counts[p] = (counts[p] || 0) + 1; });
    const ex = rowsFor_("exec", month)[0];
    res.results = { counts: counts, exec: ex && NAMES[String(ex[1])] ? String(ex[1]) : null };
  }
  return res;
}

function vote_(month, req) {
  const id = String(req.id || "");
  const voter = safe_(String(req.voter || "").trim()).slice(0, 40);
  const voterId = req.voterId ? String(req.voterId) : "";
  const pick = String(req.pick || "");
  if (id.indexOf(month + "__") !== 0 || !/^[\w-]{1,40}$/.test(id.slice(month.length + 2))) return { ok: false, error: "bad_id" };
  if (!voter) return { ok: false, error: "bad_voter" };
  if (voterId && !NAMES[voterId]) return { ok: false, error: "bad_voter" };
  const pres = presenters_(month);
  if (!NAMES[pick] || pres.indexOf(pick) < 0 || pick === voterId) return { ok: false, error: "bad_pick" };
  const row = [month, id, voter, voterId, pick, NAMES[pick], Date.now()];
  const sh = tab_("votes");
  const at = findRow_(sh, 1, id);
  if (at) sh.getRange(at, 1, 1, row.length).setValues([row]); else sh.appendRow(row);
  return { ok: true };
}

function saveExec_(month, pick) {
  pick = String(pick || "");
  if (pick && (!NAMES[pick] || presenters_(month).indexOf(pick) < 0)) return { ok: false, error: "bad_pick" };
  upsertMonth_("exec", month, [month, pick, Date.now()]);
  return { ok: true };
}

function saveConfig_(month, list, revealed) {
  const pres = (Array.isArray(list) ? list : []).map(String).filter(id => NAMES[id]);
  upsertMonth_("config", month, [month, pres.join(","), revealed ? "TRUE" : "FALSE"]);
  return { ok: true };
}

function delVote_(month, id) {
  if (id.indexOf(month + "__") !== 0) return { ok: false, error: "bad_id" };
  const sh = tab_("votes");
  const at = findRow_(sh, 1, id);
  if (at) sh.deleteRow(at);
  return { ok: true };
}

// ---------- helpers ----------
function checkCode_(code) {
  const cache = CacheService.getScriptCache();
  const fails = Number(cache.get("fails") || 0);
  if (fails >= MAX_FAILS) return false;
  if (String(code || "") === EXEC_CODE && EXEC_CODE !== "ใส่รหัสผู้บริหารที่นี่") return true;
  cache.put("fails", String(fails + 1), LOCK_SECONDS);
  return false;
}
function codeError_() {
  const fails = Number(CacheService.getScriptCache().get("fails") || 0);
  return { ok: false, error: fails >= MAX_FAILS ? "locked" : "bad_code" };
}
function getConfig_(month) {
  const r = rowsFor_("config", month)[0];
  if (!r) return null;
  return { presenters: String(r[1] || "").split(",").filter(id => NAMES[id]), revealed: r[2] === true || String(r[2]).toUpperCase() === "TRUE" };
}
function presenters_(month) {
  const c = getConfig_(month);
  return c ? c.presenters : ALL_IDS.slice();
}
function tab_(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange("A:A").setNumberFormat("@"); // กันชีตแปลง 2026-12 เป็นวันที่
    sh.appendRow(TABS[name]);
    sh.setFrozenRows(1);
  }
  return sh;
}
function rowsFor_(name, month) {
  const sh = tab_(name);
  const n = sh.getLastRow();
  if (n < 2) return [];
  return sh.getRange(2, 1, n - 1, TABS[name].length).getValues().filter(r => String(r[0]) === month);
}
function findRow_(sh, colIndex, value) {
  const n = sh.getLastRow();
  if (n < 2) return 0;
  const vals = sh.getRange(2, colIndex + 1, n - 1, 1).getValues();
  for (let i = 0; i < vals.length; i++) if (String(vals[i][0]) === value) return i + 2;
  return 0;
}
function upsertMonth_(name, month, row) {
  const sh = tab_(name);
  const at = findRow_(sh, 0, month);
  if (at) sh.getRange(at, 1, 1, row.length).setValues([row]); else sh.appendRow(row);
}
function safe_(s) { return s.replace(/^[=+\-@\s]+/, ""); } // กันชื่อที่ขึ้นต้นเหมือนสูตรชีต
function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
