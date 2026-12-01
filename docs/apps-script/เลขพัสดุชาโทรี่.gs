/**
 * ระบบเลขพัสดุ ชาโทรี่ (CHATORY · TORii)
 * หลังบ้านของหน้า https://chatorythailand.com/parcel/
 *
 * ใช้กับ Google Sheet ที่มี 2 แผ่น (สร้างให้อัตโนมัติด้วยเมนู "ตั้งค่าครั้งแรก"):
 *   รายการส่ง : รหัสรอบ | วันเวลาที่บันทึก | แบรนด์ | กุญแจสาขา | ชื่อสาขา | บริษัทขนส่ง | เลขพัสดุ | จำนวนกล่องทั้งรอบ | หมายเหตุ
 *   รหัสสาขา  : แบรนด์ | กุญแจสาขา | ชื่อสาขา
 * (หัวตารางเหมือนชีต "ระบบเลขพัสดุ ชานัว" ทุกช่อง)
 *
 * รหัสแอดมินเก็บใน Script Properties ชื่อ ADMIN_PASSWORD (ไม่อยู่ในโค้ดนี้)
 * วิธีติดตั้ง: docs/คู่มือแอดมิน-เลขพัสดุชาโทรี่.md
 */

var CFG = {
  SHEET_ID: '',                        // ใส่เมื่อใช้เป็นโปรเจกต์แยก (ไม่ได้ผูกกับชีต) ว่างไว้ = ใช้ชีตที่ผูกอยู่
  INITIAL_PASSWORD: '',                // รหัสแอดมินตอนรัน setup ครั้งแรก (ห้ามใส่ในไฟล์บน GitHub) ว่าง = ถามในชีต หรือสุ่มให้
  BRANDS: ['chatory', 'torii'],        // แถวที่แบรนด์อื่น (เช่น chanour) จะถูกข้าม ใช้ชีตร่วมกันได้
  SHEET_ROWS: 'รายการส่ง',
  SHEET_BRANCHES: 'รหัสสาขา',
  TZ: 'Asia/Bangkok',
  RECENT_ROUNDS: 40,                   // จำนวนรอบล่าสุดที่แอดมินเห็นในหน้าเว็บ
  MAX_NUMBERS: 60,                     // เลขพัสดุสูงสุดต่อการบันทึก 1 ครั้ง
  MAX_FAILS: 8,                        // ใส่รหัสแอดมินผิดเกินนี้ ใน 15 นาที จะถูกพักชั่วคราว
};

var HEAD_ROWS = ['รหัสรอบ', 'วันเวลาที่บันทึก', 'แบรนด์', 'กุญแจสาขา', 'ชื่อสาขา', 'บริษัทขนส่ง', 'เลขพัสดุ', 'จำนวนกล่องทั้งรอบ', 'หมายเหตุ'];
var HEAD_BRANCHES = ['แบรนด์', 'กุญแจสาขา', 'ชื่อสาขา'];

// สาขาเริ่มต้น (จาก chatory-site/branches.json) ใส่ให้ตอนตั้งค่าครั้งแรกเท่านั้น หลังจากนั้นแก้ในชีตได้เลย
var DEFAULT_BRANCHES = [
  ['chatory', 'CTR0001', 'CTR0001 · สาขานางรอง บุรีรัมย์'],
  ['chatory', 'CTR0002', 'CTR0002 · สาขาโรงพยาบาลนางรอง บุรีรัมย์'],
  ['chatory', 'CTR0003', 'CTR0003 · สาขามมส (มหาสารคาม) มหาสารคาม'],
  ['chatory', 'CTR0004', 'CTR0004 · สาขาม.รังสิต ปทุมธานี'],
  ['chatory', 'CTR0005', 'CTR0005 · สาขาตลาดนายใหญ่ กรุงเทพมหานคร'],
  ['chatory', 'CTR0006', 'CTR0006 · สาขาด่านขุนทด นครราชสีมา'],
  ['chatory', 'CTR0007', 'CTR0007 · สาขาอำเภอเมือง อุดรธานี'],
  ['chatory', 'CTR0008', 'CTR0008 · สาขาเมืองบุรีรัมย์ บุรีรัมย์'],
  ['chatory', 'CTR0009', 'CTR0009 · สาขาม.บูรพา ชลบุรี'],
  ['chatory', 'CTR0010', 'CTR0010 · สาขาอำเภอเมือง ขอนแก่น'],
  ['chatory', 'CTR0011', 'CTR0011 · สาขาตลาดฟู้ดวิลล่า กรุงเทพมหานคร'],
  ['chatory', 'CTR0012', 'CTR0012 · สาขาพนมไพร ร้อยเอ็ด'],
  ['chatory', 'CTR0013', 'CTR0013 · สาขาโกสุมพิสัย มหาสารคาม'],
  ['chatory', 'CTR0014', 'CTR0014 · สาขามหาสารคาม ในเมือง'],
  ['chatory', 'CTR0015', 'CTR0015 · สาขาบางมูลนาก พิจิตร'],
  ['chatory', 'CTR0016', 'CTR0016 · สาขาเมือง จันทบุรี'],
  ['chatory', 'CTR0017', 'CTR0017 · สาขาเกาะขวาง เมืองจันทบุรี'],
  ['torii', 'TR0001', 'TR0001 · สาขาปะคำ บุรีรัมย์'],
  ['torii', 'TR0002', 'TR0002 · สาขาสูงเม่น แพร่'],
  ['torii', 'TR0003', 'TR0003 · สาขาเซกา บึงกาฬ'],
  ['torii', 'TR0004', 'TR0004 · สาขาอำเภอเมือง กาฬสินธุ์'],
  ['torii', 'TR0005', 'TR0005 · สาขาอำเภอเมือง ราชบุรี'],
  ['torii', 'TR0006', 'TR0006 · สาขาเทอร์มินอลโคราช นครราชสีมา'],
  ['torii', 'TR0007', 'TR0007 · สาขาโรงพยาบาลมหาสารคาม มหาสารคาม'],
  ['torii', 'TR0008', 'TR0008 · สาขารถไฟฟ้าเตาปูน กรุงเทพมหานคร'],
  ['torii', 'TR0009', 'TR0009 · สาขาเมือง อุบลราชธานี'],
  ['torii', 'TR0010', 'TR0010 · สาขาคอนสาร ชัยภูมิ'],
  ['torii', 'TR0011', 'TR0011 · สาขาโรงพยาบาลปากช่องนานา นครราชสีมา'],
  ['torii', 'TR0012', 'TR0012 · สาขาตลาดจัมโบ้ ปทุมธานี'],
  ['torii', 'TR0013', 'TR0013 · สาขาปัตตานี ปัตตานี'],
  ['torii', 'TR0014', 'TR0014 · สาขาเมือง ชัยภูมิ'],
  ['torii', 'TR0015', 'TR0015 · สาขาเมือง บุรีรัมย์'],
  ['torii', 'TRmini0016', 'TRmini0016 · สาขาโนนสูง นครราชสีมา'],
  ['torii', 'TR0017', 'TR0017 · สาขาปากช่อง นครราชสีมา'],
];

/* ============================================================
 * ส่วนตรรกะ (ไม่แตะ Google ทดสอบได้ด้วย node: tests/parcel-apps-script.test.mjs)
 * ============================================================ */

function str_(v) { return v == null ? '' : String(v).trim(); }
function keyOf_(v) { return str_(v).toUpperCase(); }

/** แยกเลขพัสดุจากข้อความที่วาง (ขึ้นบรรทัดใหม่ เว้นวรรค หรือจุลภาค) ตัดซ้ำ ตัดอักขระแปลก */
function parseNumbers(input) {
  var parts = Array.isArray(input) ? input : String(input == null ? '' : input).split(/[\s,;]+/);
  var seen = {}, out = [];
  parts.forEach(function (p) {
    var n = String(p == null ? '' : p).toUpperCase().replace(/[^A-Z0-9-]/g, '');
    if (n.length < 4 || n.length > 40 || seen[n]) return;
    seen[n] = true;
    out.push(n);
  });
  return out;
}

/** รหัสรอบ แบบเดียวกับชีตชานัว เช่น RMWLK6TH1W4 */
function newRoundId(nowMs, rand) {
  var r = rand == null ? Math.random() : rand;
  var tail = Math.floor(r * 1296).toString(36).toUpperCase();
  while (tail.length < 2) tail = '0' + tail;
  return 'R' + Math.floor(nowMs).toString(36).toUpperCase() + tail;
}

function toMs_(v) {
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'number') return v;
  var s = str_(v), m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (m) {
    var y = +m[3]; if (y > 2400) y -= 543;
    return Date.UTC(y, +m[2] - 1, +m[1], (+m[4] || 0) - 7, +m[5] || 0); // เวลาไทย
  }
  var t = Date.parse(s);
  return isNaN(t) ? 0 : t;
}

/** แถวของแผ่น "รหัสสาขา" → รายชื่อสาขาของแบรนด์ที่ใช้ */
function branchesFromValues(values, brands) {
  brands = brands || CFG.BRANDS;
  var out = [], seen = {};
  (values || []).slice(1).forEach(function (r) {
    var brand = str_(r[0]).toLowerCase(), key = str_(r[1]), name = str_(r[2]);
    if (!key || brands.indexOf(brand) < 0 || seen[keyOf_(key)]) return;
    seen[keyOf_(key)] = true;
    out.push({ brand: brand, key: key, name: name || key });
  });
  return out;
}

/** แถวของแผ่น "รายการส่ง" → รอบการส่ง (รวมเลขพัสดุของรอบเดียวกัน) ใหม่สุดก่อน */
function roundsFromValues(values, opts) {
  opts = opts || {};
  var brands = opts.brands || CFG.BRANDS, want = opts.key ? keyOf_(opts.key) : '';
  var byId = {}, list = [];
  (values || []).slice(1).forEach(function (r, i) {
    var brand = str_(r[2]).toLowerCase(), key = str_(r[3]), num = str_(r[6]);
    if (brands.indexOf(brand) < 0 || !num) return;
    if (want && keyOf_(key) !== want) return;
    var id = str_(r[0]) || ('row' + (i + 2));
    var g = byId[id];
    if (!g) {
      g = byId[id] = {
        round: id, at: toMs_(r[1]), brand: brand, key: key, name: str_(r[4]) || key,
        carrier: str_(r[5]).toLowerCase(), boxes: Number(r[7]) || 0, note: str_(r[8]), numbers: [], order: i,
      };
      list.push(g);
    }
    if (g.numbers.indexOf(num) < 0) g.numbers.push(num);
  });
  list.forEach(function (g) { g.boxes = Math.max(g.boxes, g.numbers.length); });
  list.sort(function (a, b) { return (b.at - a.at) || (b.order - a.order); });
  list.forEach(function (g) { delete g.order; });
  return opts.limit ? list.slice(0, opts.limit) : list;
}

/** หารอบที่มีเลขพัสดุนี้ */
function findNumber(values, number, brands) {
  var n = parseNumbers(number)[0];
  if (!n) return [];
  return roundsFromValues(values, { brands: brands }).filter(function (g) {
    return g.numbers.some(function (x) { return x.toUpperCase() === n; });
  });
}

/** แถวที่จะเพิ่มลงแผ่น "รายการส่ง" สำหรับการบันทึก 1 รอบ */
function rowsForRound(branch, carrier, numbers, note, at, roundId) {
  return numbers.map(function (n) {
    return [roundId, at, branch.brand, branch.key, branch.name, carrier, n, numbers.length, note];
  });
}

function sameText_(a, b) {
  a = String(a); b = String(b);
  var diff = a.length ^ b.length;
  for (var i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

/**
 * ตัวจัดการคำขอทั้งหมด
 * db = { readRows(), readBranches(), appendRows(rows), deleteRound(id), password(), now(), fails: {get(), add(), clear()} }
 */
function handle(action, p, db) {
  p = p || {};
  switch (action) {
    case 'branches':
      return { ok: true, branches: branchesFromValues(db.readBranches()) };

    case 'parcels': {
      var key = str_(p.b || p.key);
      if (!key) return { ok: false, error: 'missing_branch' };
      var branch = branchesFromValues(db.readBranches()).filter(function (b) { return keyOf_(b.key) === keyOf_(key); })[0];
      var rounds = roundsFromValues(db.readRows(), { key: key });
      if (!branch && !rounds.length) return { ok: false, error: 'unknown_branch' };
      return { ok: true, branch: branch || { brand: rounds[0].brand, key: rounds[0].key, name: rounds[0].name }, rounds: rounds };
    }

    case 'find': {
      var hits = findNumber(db.readRows(), p.n);
      return { ok: true, rounds: hits };
    }
  }

  // ---- ส่วนแอดมิน ต้องมีรหัส ----
  var real = str_(db.password());
  if (!real) return { ok: false, error: 'no_admin_password' };
  if (db.fails.get() >= CFG.MAX_FAILS) return { ok: false, error: 'locked' };
  if (!sameText_(str_(p.password), real)) { db.fails.add(); return { ok: false, error: 'bad_password' }; }
  db.fails.clear();

  switch (action) {
    case 'login':
      return { ok: true };

    case 'recent':
      return { ok: true, rounds: roundsFromValues(db.readRows(), { limit: CFG.RECENT_ROUNDS }) };

    case 'add': {
      var branches = branchesFromValues(db.readBranches());
      var b = branches.filter(function (x) { return keyOf_(x.key) === keyOf_(p.key); })[0];
      if (!b) return { ok: false, error: 'unknown_branch' };
      var carrier = str_(p.carrier).toLowerCase().replace(/[^a-z0-9_-]/g, '');
      if (!carrier) return { ok: false, error: 'missing_carrier' };
      var nums = parseNumbers(p.numbers);
      if (!nums.length) return { ok: false, error: 'missing_numbers' };
      if (nums.length > CFG.MAX_NUMBERS) return { ok: false, error: 'too_many_numbers' };
      var note = str_(p.note).slice(0, 1000);
      var now = db.now(), id = newRoundId(now.getTime());
      db.appendRows(rowsForRound(b, carrier, nums, note, now, id));
      return { ok: true, round: { round: id, at: now.getTime(), brand: b.brand, key: b.key, name: b.name, carrier: carrier, boxes: nums.length, note: note, numbers: nums } };
    }

    case 'delete': {
      var id2 = str_(p.round);
      if (!id2) return { ok: false, error: 'missing_round' };
      var removed = db.deleteRound(id2);
      return removed ? { ok: true, removed: removed } : { ok: false, error: 'unknown_round' };
    }
  }
  return { ok: false, error: 'unknown_action' };
}

/* ============================================================
 * ส่วนที่ต่อกับ Google (Sheet, Script Properties, Cache)
 * ============================================================ */

function doGet(e) { return respond_(e && e.parameter && e.parameter.action, (e && e.parameter) || {}); }

function doPost(e) {
  var p = {};
  try { p = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { p = {}; }
  return respond_(p.action, p);
}

function respond_(action, p) {
  var out;
  try {
    if (!action) out = { ok: true, service: 'chatory-parcel' };
    else if (action === 'add' || action === 'delete') {
      var lock = LockService.getScriptLock();
      lock.waitLock(20000);
      try { out = handle(action, p, liveDb_()); } finally { lock.releaseLock(); }
    } else out = handle(action, p, liveDb_());
  } catch (err) {
    console.error(err);
    out = { ok: false, error: 'server_error' };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function book_() {
  var id = PropertiesService.getScriptProperties().getProperty('SHEET_ID') || CFG.SHEET_ID;
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
}

function sheet_(name, head) {
  var ss = book_(), sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#FBE1D6');
    sh.setFrozenRows(1);
  }
  return sh;
}

function liveDb_() {
  var cache = CacheService.getScriptCache();
  return {
    readRows: function () { return sheet_(CFG.SHEET_ROWS, HEAD_ROWS).getDataRange().getValues(); },
    readBranches: function () { return sheet_(CFG.SHEET_BRANCHES, HEAD_BRANCHES).getDataRange().getValues(); },
    appendRows: function (rows) {
      var sh = sheet_(CFG.SHEET_ROWS, HEAD_ROWS), start = sh.getLastRow() + 1;
      var range = sh.getRange(start, 1, rows.length, HEAD_ROWS.length);
      sh.getRange(start, 4, rows.length, 1).setNumberFormat('@');   // กุญแจสาขา
      sh.getRange(start, 7, rows.length, 1).setNumberFormat('@');   // เลขพัสดุ เก็บเป็นข้อความ ไม่ให้กลายเป็น 6.68E+13
      sh.getRange(start, 2, rows.length, 1).setNumberFormat('dd/MM/yyyy HH:mm');
      range.setValues(rows);
    },
    deleteRound: function (id) {
      var sh = sheet_(CFG.SHEET_ROWS, HEAD_ROWS), v = sh.getDataRange().getValues(), n = 0;
      for (var i = v.length - 1; i >= 1; i--) {
        if (str_(v[i][0]) === id && CFG.BRANDS.indexOf(str_(v[i][2]).toLowerCase()) >= 0) { sh.deleteRow(i + 1); n++; }
      }
      return n;
    },
    password: function () { return PropertiesService.getScriptProperties().getProperty('ADMIN_PASSWORD'); },
    now: function () { return new Date(); },
    fails: {
      get: function () { return Number(cache.get('fails') || 0); },
      add: function () { cache.put('fails', String(Number(cache.get('fails') || 0) + 1), 900); },
      clear: function () { cache.remove('fails'); },
    },
  };
}

/* ---------- เมนูในชีต ---------- */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('พัสดุชาโทรี่')
    .addItem('ตั้งค่าครั้งแรก (สร้างแผ่นและรายชื่อสาขา)', 'setup')
    .addItem('ตั้ง / เปลี่ยนรหัสแอดมิน', 'setAdminPassword')
    .addToUi();
}

/** สร้างแผ่น "รายการส่ง" และ "รหัสสาขา" ใส่รายชื่อสาขาเริ่มต้น และตั้งรหัสแอดมินถ้ายังไม่มี */
function setup() {
  var rows = sheet_(CFG.SHEET_ROWS, HEAD_ROWS);
  rows.getRange('D:D').setNumberFormat('@');
  rows.getRange('G:G').setNumberFormat('@');
  rows.getRange('B2:B').setNumberFormat('dd/MM/yyyy HH:mm');
  var br = sheet_(CFG.SHEET_BRANCHES, HEAD_BRANCHES);
  br.getRange('B:B').setNumberFormat('@');
  if (br.getLastRow() < 2) br.getRange(2, 1, DEFAULT_BRANCHES.length, 3).setValues(DEFAULT_BRANCHES);
  var props = PropertiesService.getScriptProperties(), msg = 'ตั้งค่าแผ่นงานเรียบร้อย';
  if (!props.getProperty('ADMIN_PASSWORD')) {
    var ui = null;
    try { ui = SpreadsheetApp.getUi(); } catch (err) { ui = null; } // รันจากหน้าโค้ด จะไม่มีกล่องให้พิมพ์
    var pw = str_(CFG.INITIAL_PASSWORD) || (ui ? askPassword_(ui, 'ตั้งรหัสแอดมิน') : '');
    if (!pw) pw = String(Math.floor(100000 + Math.random() * 900000));
    props.setProperty('ADMIN_PASSWORD', pw);
    msg += '\nรหัสแอดมิน: ' + pw + '\n(เปลี่ยนได้ที่เมนู พัสดุชาโทรี่ → ตั้ง / เปลี่ยนรหัสแอดมิน)';
  }
  console.log(msg);
  try { SpreadsheetApp.getUi().alert(msg); } catch (err) { /* รันจากหน้าโค้ด ดูข้อความใน Log แทน */ }
}

/** ถามรหัสแอดมินในชีต คืนค่า '' ถ้ากดยกเลิกหรือสั้นเกินไป */
function askPassword_(ui, title) {
  var r = ui.prompt(title, 'อย่างน้อย 6 ตัวอักษร ใช้เข้าหน้าบันทึกเลขพัสดุบนเว็บ (chatorythailand.com/parcel/#admin)', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return '';
  var pw = r.getResponseText().trim();
  if (pw.length < 6) { ui.alert('รหัสสั้นเกินไป (อย่างน้อย 6 ตัวอักษร)'); return ''; }
  return pw;
}

function setAdminPassword() {
  var ui = SpreadsheetApp.getUi();
  var pw = askPassword_(ui, 'รหัสแอดมินใหม่');
  if (!pw) return;
  PropertiesService.getScriptProperties().setProperty('ADMIN_PASSWORD', pw);
  ui.alert('เปลี่ยนรหัสแอดมินแล้ว');
}

// สำหรับทดสอบด้วย node เท่านั้น (Apps Script ไม่มี module)
if (typeof module !== 'undefined') {
  module.exports = { CFG: CFG, HEAD_ROWS: HEAD_ROWS, DEFAULT_BRANCHES: DEFAULT_BRANCHES, parseNumbers: parseNumbers, newRoundId: newRoundId, branchesFromValues: branchesFromValues, roundsFromValues: roundsFromValues, findNumber: findNumber, rowsForRound: rowsForRound, handle: handle };
}
