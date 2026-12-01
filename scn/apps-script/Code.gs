/**
 * SCN โรงงานสกรีนแก้ว: ระบบเช็คเลขพัสดุ (ฝั่งกูเกิลชีต)
 *
 * ชีตเก็บข้อมูลพัสดุ แถวละ ๑ กล่อง/๑ ออเดอร์
 *   A วันที่ส่ง | B เลขที่ออเดอร์ | C ชื่อลูกค้า/ร้าน | D เบอร์โทร | E รายการสินค้า
 *   F จำนวน | G ขนส่ง | H เลขพัสดุ | I หมายเหตุถึงลูกค้า
 *
 * หน้าเว็บส่งคำค้น (เบอร์โทร / เลขที่ออเดอร์ / เลขพัสดุ) มาที่ doGet แล้วได้ผลเป็น JSON
 * ชีตไม่ต้องเผยแพร่ทางเว็บ ลูกค้าเห็นเฉพาะแถวที่ตรงกับคำค้นแบบตรงตัวเท่านั้น
 * ชื่อลูกค้าถูกปิดบางส่วน และไม่ส่งเบอร์โทรเต็มออกไป
 *
 * หน้าพนักงาน (scn/staff/) ส่งข้อมูลมาที่ doPost พร้อมรหัสผ่าน เพื่อดูรายการเต็มและบันทึก/แก้ไขแถว
 * รหัสผ่านเก็บใน Script Properties ของชีต (ไม่อยู่ในโค้ด) ตั้งที่เมนู SCN › ตั้งรหัสผ่านพนักงาน
 *
 * ติดตั้ง: ดูคู่มือ scn/README.md
 */

var SHEET_NAME = 'พัสดุ';   // ชื่อแท็บที่เก็บข้อมูล (ถ้าไม่เจอ จะใช้แท็บแรก)
var FIRST_ROW = 2;          // แถวแรกที่เป็นข้อมูล (แถว 1 คือหัวคอลัมน์)
var MAX_RESULTS = 20;       // แสดงผลมากสุดกี่รายการ (ล่าสุดก่อน)
var MAX_FAILS = 10;         // ใส่รหัสผิดเกินนี้ ล็อกการเข้าระบบพนักงาน
var LOCK_SECONDS = 900;     // ล็อกนาน 15 นาที
var STAFF_LIST_LIMIT = 300; // หน้าพนักงานแสดงรายการล่าสุดกี่แถว
var HEADERS = ['วันที่ส่ง', 'เลขที่ออเดอร์', 'ชื่อลูกค้า/ร้าน', 'เบอร์โทร', 'รายการสินค้า',
               'จำนวน', 'ขนส่ง', 'เลขพัสดุ', 'หมายเหตุถึงลูกค้า'];

/** หน้าเว็บเรียก: .../exec?q=0812345678 */
function doGet(e) {
  var p = (e && e.parameter) || {};
  var out;
  try {
    out = searchRows(readRows_(), p.q);
  } catch (err) {
    out = { ok: false, error: 'server', message: 'ระบบขัดข้องชั่วคราว ลองใหม่อีกครั้ง' };
  }
  return ContentService.createTextOutput(JSON.stringify(out))
    .setMimeType(ContentService.MimeType.JSON);
}

/** หน้าพนักงานเรียก (POST): {action: 'login'|'list'|'save', password, ...} */
function doPost(e) {
  var req = {};
  try { req = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { req = {}; }
  var out, lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    out = handleStaff(req, sheetStore_(), authStore_());
  } catch (err) {
    out = { ok: false, error: 'server', message: 'ระบบขัดข้องชั่วคราว ลองใหม่อีกครั้ง' };
  } finally {
    try { lock.releaseLock(); } catch (err2) {}
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/** เมนู: ตั้ง/เปลี่ยนรหัสผ่านพนักงาน */
function setStaffPassword() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('ตั้งรหัสผ่านพนักงาน', 'รหัสผ่านใหม่ (อย่างน้อย 6 ตัว) พนักงานใช้รหัสนี้เข้าหน้าบันทึกเลขพัสดุ', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var pw = String(r.getResponseText() || '').trim();
  if (pw.length < 6) return ui.alert('รหัสผ่านต้องยาวอย่างน้อย 6 ตัว');
  PropertiesService.getScriptProperties().setProperty('STAFF_PASSWORD', pw);
  CacheService.getScriptCache().remove('staffFails');
  ui.alert('ตั้งรหัสผ่านเรียบร้อย');
}

/** รันครั้งเดียวหลังวางโค้ด: สร้างแท็บ หัวคอลัมน์ และตั้งคอลัมน์เบอร์โทร/เลขพัสดุเป็นข้อความ (ไม่ให้เลข 0 หน้าหาย) */
function setup() {
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.getSheets()[0];
    if (sh.getLastRow() > 0 && String(sh.getRange(1, 1).getValue()) !== HEADERS[0]) sh = ss.insertSheet(SHEET_NAME);
    else sh.setName(SHEET_NAME);
  }
  sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold').setBackground('#EEF1F5');
  sh.setFrozenRows(1);
  sh.getRange('A2:A').setNumberFormat('d/m/yyyy');
  sh.getRange('B2:B').setNumberFormat('@');
  sh.getRange('D2:D').setNumberFormat('@');
  sh.getRange('H2:H').setNumberFormat('@');
  sh.setColumnWidths(1, HEADERS.length, 140);
  sh.setColumnWidth(5, 260);
  sh.setColumnWidth(9, 240);
  ss.setSpreadsheetTimeZone('Asia/Bangkok');
  ss.toast('ตั้งค่าเสร็จแล้ว กรอกข้อมูลพัสดุได้เลย', 'SCN', 5);
}

/** เมนูบนชีต */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('SCN')
    .addItem('ทดลองค้นหา…', 'promptSearch')
    .addItem('ตั้งรหัสผ่านพนักงาน…', 'setStaffPassword')
    .addItem('ตั้งค่าหัวคอลัมน์ใหม่', 'setup')
    .addToUi();
}

/** เมนู: ลองค้นแบบเดียวกับที่ลูกค้าเห็น */
function promptSearch() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('ทดลองค้นหา', 'พิมพ์เบอร์โทร เลขที่ออเดอร์ หรือเลขพัสดุ', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var res = searchRows(readRows_(), r.getResponseText());
  if (!res.ok) return ui.alert(res.message);
  if (!res.results.length) return ui.alert('ไม่พบข้อมูล');
  ui.alert('พบ ' + res.results.length + ' รายการ\n\n' + res.results.map(function (x) {
    return x.date + '  ' + (x.order || '-') + '  ' + x.name + '\n' + (x.carrier || '-') + '  ' + (x.tracking || '(ยังไม่มีเลขพัสดุ)');
  }).join('\n\n'));
}

function dataSheet_() {
  var ss = SpreadsheetApp.getActive();
  return ss.getSheetByName(SHEET_NAME) || ss.getSheets()[0];
}

function readRows_() {
  var sh = dataSheet_();
  var last = sh.getLastRow();
  if (last < FIRST_ROW) return [];
  return sh.getRange(FIRST_ROW, 1, last - FIRST_ROW + 1, HEADERS.length).getValues();
}

/** ที่เก็บข้อมูลจริง (ชีต) สำหรับ handleStaff */
function sheetStore_() {
  var sh = dataSheet_();
  function write(r, values) {
    [2, 4, 8].forEach(function (c) { sh.getRange(r, c).setNumberFormat('@'); });  // ออเดอร์ เบอร์ เลขพัสดุ = ข้อความ
    sh.getRange(r, 1).setNumberFormat('d/m/yyyy');
    sh.getRange(r, 1, 1, HEADERS.length).setValues([values]);
  }
  return {
    rows: readRows_,
    append: function (values) { var r = Math.max(sh.getLastRow(), FIRST_ROW - 1) + 1; write(r, values); return r - FIRST_ROW; },
    update: function (index, values) { write(FIRST_ROW + index, values); }
  };
}

/** รหัสผ่าน + ตัวนับการใส่รหัสผิด */
function authStore_() {
  var props = PropertiesService.getScriptProperties(), cache = CacheService.getScriptCache();
  return {
    password: function () { return props.getProperty('STAFF_PASSWORD') || ''; },
    fails: function () { return +(cache.get('staffFails') || 0); },
    setFails: function (n) { if (n) cache.put('staffFails', String(n), LOCK_SECONDS); else cache.remove('staffFails'); }
  };
}

// ---------------------------------------------------------------------------
// ส่วนด้านล่างไม่ใช้บริการของกูเกิล (ทดสอบนอกชีตได้)
// ---------------------------------------------------------------------------

/** เบอร์โทรไทย → 0XXXXXXXXX หรือ '' ถ้าไม่ใช่เบอร์ (รับ +66, 66, มีขีด/เว้นวรรค, หรือเลข 0 หน้าหายเพราะชีตแปลงเป็นตัวเลข) */
function normalizePhone(v) {
  var d = String(v == null ? '' : v).replace(/[^\d+]/g, '').replace(/^\+/, '');
  if (/^66\d{8,9}$/.test(d)) d = '0' + d.slice(2);
  if (/^[1-9]\d{7,8}$/.test(d)) d = '0' + d;
  return /^0\d{8,9}$/.test(d) ? d : '';
}

/** เลขออเดอร์/เลขพัสดุ → ตัวพิมพ์ใหญ่ ตัดช่องว่าง ขีด จุด ออก ("scn-0012" = "SCN0012") */
function normalizeCode(v) {
  return String(v == null ? '' : v).toUpperCase().replace(/[\s\-_.\/#]/g, '');
}

/** แยกคำค้นว่าเป็นเบอร์โทร หรือรหัส (ออเดอร์/พัสดุ) */
function classifyQuery(q) {
  var raw = String(q == null ? '' : q).trim();
  if (!raw) return { type: 'empty' };
  var phone = normalizePhone(raw);
  if (phone && /^[\d\s\-+().]+$/.test(raw)) return { type: 'phone', value: phone, code: normalizeCode(raw) };
  var code = normalizeCode(raw);
  if (/^\d+$/.test(code) && code.length < 9) return { type: 'invalid', message: 'เบอร์โทรไม่ครบ กรุณากรอกให้ครบ ๑๐ หลัก' };
  if (code.length < 4) return { type: 'invalid', message: 'คำค้นสั้นเกินไป กรอกเบอร์โทร เลขที่ออเดอร์ หรือเลขพัสดุให้ครบ' };
  return { type: 'code', value: code };
}

var THAI_MARK_ = /[ัิ-ฺ็-๎]/;

/** ตัดข้อความ n ตัวอักษร โดยไม่ตัดกลางสระ/วรรณยุกต์ไทย */
function takeChars_(s, n) {
  var chars = Array.from(s), out = '', count = 0;
  for (var i = 0; i < chars.length; i++) {
    if (!THAI_MARK_.test(chars[i])) { if (count === n) break; count++; }
    out += chars[i];
  }
  return out;
}

/** ปิดชื่อบางส่วน: "สมชาย ใจดี" → "สมชาย ใ***" · "ร้านกาแฟบ้านสวน" → "ร้านกาแ***" */
function maskName(v) {
  var s = String(v == null ? '' : v).trim().replace(/\s+/g, ' ');
  if (!s) return '';
  var parts = s.split(' ');
  if (parts.length > 1) return parts[0] + ' ' + takeChars_(parts[1], 1) + '***';
  var len = Array.from(s).filter(function (c) { return !THAI_MARK_.test(c); }).length;
  if (len <= 2) return takeChars_(s, 1) + '***';
  return takeChars_(s, Math.max(2, Math.ceil(len / 2))) + '***';
}

/** วันที่จากชีต (Date หรือข้อความ) → 'YYYY-MM-DD' (ค.ศ.) หรือข้อความเดิม */
function formatDate(v) {
  if (v instanceof Date && !isNaN(v)) {
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return v.getFullYear() + '-' + p(v.getMonth() + 1) + '-' + p(v.getDate());
  }
  var s = String(v == null ? '' : v).trim();
  var m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);  // 1/11/2569 หรือ 1/11/2026
  if (m) {
    var y = +m[3]; if (y > 2400) y -= 543;
    return y + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  }
  return s;
}

/** ค้นในแถวข้อมูล (array ของ array ตามลำดับคอลัมน์ A–I) */
function searchRows(rows, q) {
  var c = classifyQuery(q);
  if (c.type === 'empty') return { ok: false, error: 'empty', message: 'กรอกเบอร์โทร เลขที่ออเดอร์ หรือเลขพัสดุ' };
  if (c.type === 'invalid') return { ok: false, error: 'invalid', message: c.message };

  var found = [];
  (rows || []).forEach(function (r, i) {
    var order = String(r[1] == null ? '' : r[1]).trim();
    var tracking = String(r[7] == null ? '' : r[7]).trim();
    var code = c.type === 'phone' ? c.code : c.value;   // เลขล้วนอาจเป็นเลขพัสดุก็ได้
    var hit = (c.type === 'phone' && normalizePhone(r[3]) === c.value) ||
      (order && normalizeCode(order) === code) || (tracking && normalizeCode(tracking) === code);
    if (!hit) return;
    if (!order && !tracking && !String(r[2] || '').trim()) return;
    var phone = normalizePhone(r[3]);
    found.push({
      row: i,
      date: formatDate(r[0]),
      order: order,
      name: maskName(r[2]),
      phoneLast4: phone ? phone.slice(-4) : '',
      items: String(r[4] == null ? '' : r[4]).trim(),
      qty: String(r[5] == null ? '' : r[5]).trim(),
      carrier: String(r[6] == null ? '' : r[6]).trim(),
      tracking: tracking,
      note: String(r[8] == null ? '' : r[8]).trim(),
      status: tracking ? 'shipped' : 'preparing'
    });
  });
  // ล่าสุดก่อน (ตามวันที่ ถ้าวันเท่ากันใช้แถวที่อยู่ล่างกว่า)
  found.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : b.row - a.row; });
  return {
    ok: true,
    query: c.type,
    total: found.length,
    results: found.slice(0, MAX_RESULTS).map(function (x) { delete x.row; return x; })
  };
}

// ---------- หน้าพนักงาน ----------

var AUTH_MESSAGES_ = {
  unset: 'ยังไม่ได้ตั้งรหัสผ่านพนักงาน (ในชีต: เมนู SCN › ตั้งรหัสผ่านพนักงาน)',
  wrong: 'รหัสผ่านไม่ถูกต้อง',
  locked: 'ใส่รหัสผิดหลายครั้ง ระบบล็อกไว้ 15 นาที'
};

/** ตรวจรหัสผ่าน: 'ok' | 'unset' | 'wrong' | 'locked' */
function checkPassword(pw, auth) {
  var real = auth.password();
  if (!real) return 'unset';
  var fails = auth.fails();
  if (fails >= MAX_FAILS) return 'locked';
  if (String(pw == null ? '' : pw) !== real) { auth.setFails(fails + 1); return 'wrong'; }
  if (fails) auth.setFails(0);
  return 'ok';
}

/** เบอร์ → รูปแบบอ่านง่าย 081-234-5678 / 02-123-4567 */
function prettyPhone(v) {
  var d = normalizePhone(v);
  if (!d) return '';
  return d.length === 10 ? d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6) : d.slice(0, 2) + '-' + d.slice(2, 5) + '-' + d.slice(5);
}

/** กันข้อความที่ชีตจะตีความเป็นสูตร (= + - @) */
function safeText_(v, max) {
  var s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max || 200);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

/** ตรวจและจัดรูปข้อมูลที่พนักงานกรอก → {values} หรือ {error} */
function cleanEntry(e, now) {
  e = e || {};
  var date;
  var m = String(e.date || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) date = new Date(+m[1], +m[2] - 1, +m[3]);
  else if (!e.date) date = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  else return { error: 'วันที่ไม่ถูกต้อง' };
  var name = safeText_(e.name, 120);
  if (!name) return { error: 'กรุณากรอกชื่อลูกค้าหรือชื่อร้าน' };
  var phoneRaw = String(e.phone || '').trim(), phone = prettyPhone(phoneRaw);
  if (phoneRaw && !phone) return { error: 'เบอร์โทรไม่ถูกต้อง' };
  var order = String(e.order || '').toUpperCase().replace(/\s+/g, '').slice(0, 40);
  if (order && !/^[A-Z0-9][A-Z0-9\-_\/.]*$/.test(order)) return { error: 'เลขที่ออเดอร์ใช้ได้เฉพาะตัวอักษรอังกฤษ ตัวเลข และขีด' };
  var tracking = String(e.tracking || '').toUpperCase().replace(/\s+/g, '').slice(0, 60);
  if (tracking && !/^[A-Z0-9\-]+$/.test(tracking)) return { error: 'เลขพัสดุใช้ได้เฉพาะตัวอักษรอังกฤษและตัวเลข' };
  return { values: [date, order, name, phone, safeText_(e.items, 300), safeText_(e.qty, 60),
                    safeText_(e.carrier, 60), tracking, safeText_(e.note, 300)] };
}

/** เลขออเดอร์ถัดไป: SCN-0001, SCN-0002, ... */
function nextOrderNo(rows) {
  var max = 0;
  (rows || []).forEach(function (r) {
    var m = String(r[1] || '').toUpperCase().match(/^SCN-?(\d+)$/);
    if (m && +m[1] > max) max = +m[1];
  });
  return 'SCN-' + ('000' + (max + 1)).slice(-Math.max(4, String(max + 1).length));
}

function staffOrder_(r, i) {
  var tracking = String(r[7] == null ? '' : r[7]).trim();
  var str = function (v) { return String(v == null ? '' : v).replace(/^'/, '').trim(); };
  return {
    index: i, date: formatDate(r[0]), order: str(r[1]), name: str(r[2]), phone: prettyPhone(r[3]) || str(r[3]),
    items: str(r[4]), qty: str(r[5]), carrier: str(r[6]), tracking: tracking, note: str(r[8]),
    status: tracking ? 'shipped' : 'preparing'
  };
}

/** รายการเต็มสำหรับพนักงาน ล่าสุดก่อน */
function listOrders(rows) {
  var out = [];
  (rows || []).forEach(function (r, i) {
    if (!String(r[1] || '').trim() && !String(r[2] || '').trim() && !String(r[7] || '').trim()) return;
    out.push(staffOrder_(r, i));
  });
  out.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : b.index - a.index; });
  return out.slice(0, STAFF_LIST_LIMIT);
}

/** คำขอจากหน้าพนักงาน (store = ที่เก็บแถว, auth = รหัสผ่าน) */
function handleStaff(req, store, auth, now) {
  req = req || {};
  now = now || new Date();
  var a = checkPassword(req.password, auth);
  if (a !== 'ok') return { ok: false, error: a, message: AUTH_MESSAGES_[a] };
  if (req.action === 'login') return { ok: true };
  if (req.action === 'list') return { ok: true, orders: listOrders(store.rows()) };
  if (req.action === 'save') {
    var c = cleanEntry(req.entry, now);
    if (c.error) return { ok: false, error: 'invalid', message: c.error };
    var rows = store.rows(), index;
    if (req.index == null || req.index === '') {
      if (!c.values[1]) c.values[1] = nextOrderNo(rows);
      index = store.append(c.values);
    } else {
      index = +req.index;
      if (!(index >= 0 && index < rows.length)) return { ok: false, error: 'conflict', message: 'ไม่พบแถวนี้ในชีตแล้ว กรุณาโหลดรายการใหม่' };
      if (String(rows[index][1] || '').trim().toUpperCase() !== String(req.expectOrder || '').trim().toUpperCase())
        return { ok: false, error: 'conflict', message: 'แถวนี้ถูกแก้ไขในชีตไปแล้ว กรุณาโหลดรายการใหม่' };
      if (!c.values[1]) c.values[1] = String(rows[index][1] || '').trim();
      store.update(index, c.values);
    }
    return { ok: true, order: staffOrder_(c.values, index) };
  }
  return { ok: false, error: 'action', message: 'คำสั่งไม่ถูกต้อง' };
}

// ให้ทดสอบนอกชีตได้ (ใน Apps Script ไม่มี module จึงไม่มีผล)
if (typeof module !== 'undefined') module.exports = {
  normalizePhone: normalizePhone, normalizeCode: normalizeCode, classifyQuery: classifyQuery,
  maskName: maskName, formatDate: formatDate, searchRows: searchRows,
  checkPassword: checkPassword, prettyPhone: prettyPhone, cleanEntry: cleanEntry, nextOrderNo: nextOrderNo,
  listOrders: listOrders, handleStaff: handleStaff
};
