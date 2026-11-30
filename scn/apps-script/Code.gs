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
 * ติดตั้ง: ดูคู่มือ scn/README.md
 */

var SHEET_NAME = 'พัสดุ';   // ชื่อแท็บที่เก็บข้อมูล (ถ้าไม่เจอ จะใช้แท็บแรก)
var FIRST_ROW = 2;          // แถวแรกที่เป็นข้อมูล (แถว 1 คือหัวคอลัมน์)
var MAX_RESULTS = 20;       // แสดงผลมากสุดกี่รายการ (ล่าสุดก่อน)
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

function readRows_() {
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName(SHEET_NAME) || ss.getSheets()[0];
  var last = sh.getLastRow();
  if (last < FIRST_ROW) return [];
  return sh.getRange(FIRST_ROW, 1, last - FIRST_ROW + 1, HEADERS.length).getValues();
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

// ให้ทดสอบนอกชีตได้ (ใน Apps Script ไม่มี module จึงไม่มีผล)
if (typeof module !== 'undefined') module.exports = {
  normalizePhone: normalizePhone, normalizeCode: normalizeCode, classifyQuery: classifyQuery,
  maskName: maskName, formatDate: formatDate, searchRows: searchRows
};
