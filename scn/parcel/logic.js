// กฎของหน้าเช็คเลขพัสดุ SCN ที่ไม่ขึ้นกับหน้าเว็บ (ทดสอบด้วย node --test ได้)

const squash = s => String(s ?? "").toLowerCase().replace(/[\s\-_.()]/g, "");

/** หาขนส่งจากข้อความในคอลัมน์ "ขนส่ง" ก่อน ถ้าว่าง/ไม่รู้จัก เดาจากรูปแบบเลขพัสดุ */
export function findCarrier(text, tracking, carriers = []) {
  const t = squash(text);
  if (t) {
    // ชื่อยาวก่อน เพื่อไม่ให้ "SCG" ชนกับ "SCG Express" ฯลฯ ผิดตัว
    const names = carriers.flatMap(c => [c.label, ...(c.names || [])].map(n => [squash(n), c]))
      .filter(([n]) => n).sort((a, b) => b[0].length - a[0].length);
    const exact = names.find(([n]) => n === t);
    if (exact) return exact[1];
    const part = names.find(([n]) => n.length >= 2 && t.includes(n));
    if (part) return part[1];
  }
  const code = String(tracking ?? "").toUpperCase().replace(/[\s\-]/g, "");
  if (code) {
    const byPattern = carriers.find(c => c.pattern && new RegExp(c.pattern).test(code));
    if (byPattern) return byPattern;
  }
  return text ? { key: "other", label: String(text).trim(), url: "" } : null;
}

/** ลิงก์ติดตามพัสดุ หรือ "" ถ้าไม่มี */
export function trackUrl(carrier, tracking, fallback = "") {
  const n = String(tracking ?? "").trim().replace(/\s+/g, "");
  if (!n) return "";
  if (carrier && carrier.url === null) return "";
  const tpl = (carrier && carrier.url) || fallback;
  return tpl ? tpl.replaceAll("{n}", encodeURIComponent(n)) : "";
}

const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

/** '2026-11-28' → '28 พ.ย. 2569' (ข้อความแบบอื่นคืนค่าเดิม) */
export function thaiDate(iso) {
  const m = String(iso ?? "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return String(iso ?? "");
  return `${+m[3]} ${TH_MONTHS[+m[2] - 1]} ${+m[1] + 543}`;
}

/** จำนวนวันจากวันที่ส่งถึงวันนี้ (ใช้บอก "ส่งเมื่อ 2 วันก่อน") หรือ null */
export function daysSince(iso, today = new Date()) {
  const m = String(iso ?? "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const a = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const b = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((b - a) / 86400000);
}

export function sinceText(iso, today) {
  const d = daysSince(iso, today);
  if (d == null || d < 0) return "";
  if (d === 0) return "วันนี้";
  if (d === 1) return "เมื่อวาน";
  return `${d} วันก่อน`;
}

/** ตรวจคำค้นเบื้องต้นก่อนส่งไปชีต: คืนข้อความเตือน หรือ "" ถ้าส่งได้ */
export function precheck(q) {
  const s = String(q ?? "").trim();
  if (!s) return "กรอกเบอร์โทร เลขที่ออเดอร์ หรือเลขพัสดุ";
  const digits = s.replace(/[\s\-+().]/g, "");
  if (/^\d+$/.test(digits) && digits.length < 9) return "เบอร์โทรไม่ครบ กรุณากรอกให้ครบ ๑๐ หลัก";
  if (s.replace(/[\s\-_.\/#]/g, "").length < 4) return "คำค้นสั้นเกินไป";
  return "";
}
