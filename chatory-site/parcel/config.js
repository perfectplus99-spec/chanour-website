// ตั้งค่าหน้าเช็คเลขพัสดุ ชาโทรี่ (/parcel/)
window.PARCEL_CONFIG = {
  // ลิงก์เว็บแอปของ Apps Script (Deploy → Web app → URL ที่ลงท้าย /exec)
  // เว้นว่างไว้ = หน้าเว็บทำงานแบบ "ตัวอย่าง" ด้วยข้อมูลสมมติ ไม่บันทึกจริง
  API_URL: "https://script.google.com/macros/s/AKfycbwDguRdINsWak-DVfbDujL2OTZsT-srAhc7-aYgKBNiNJ5yAxJHKs6U-FOLyw6b-tvG/exec",

  // แสดงเลขพัสดุย้อนหลังกี่วัน (ข้อมูลเก่ายังอยู่ในชีตครบ ไม่ถูกลบ)
  SHOW_DAYS: 7,

  LINE_URL: "https://lin.ee/ZTb6A8g",
  LINE_ID: "@chatory168",
  PAGE_URL: "https://chatorythailand.com/parcel/",

  // บริษัทขนส่ง: รหัส (เก็บในชีตช่อง "บริษัทขนส่ง") → ชื่อ สี และหน้าติดตามพัสดุ
  // {n} = เลขพัสดุ  ถ้าไม่มี {n} ระบบจะคัดลอกเลขให้ แล้วเปิดหน้าติดตามของขนส่งให้วางเลขเอง
  CARRIERS: {
    best:     { name: "BEST Express",     color: "#D7141A", url: "https://www.best-inc.co.th/track?bills={n}" },
    flash:    { name: "Flash Express",    color: "#C9A200", url: "https://www.flashexpress.co.th/fle/tracking?se={n}" },
    jt:       { name: "J&T Express",      color: "#C8102E", url: "https://www.jtexpress.co.th/service/track" },
    kex:      { name: "KEX (Kerry)",      color: "#F26722", url: "https://th.kex-express.com/th/track/?track={n}" },
    nim:      { name: "Nim Express",      color: "#1B4F9C", url: "https://www.nimexpress.com/" },
    thaipost: { name: "ไปรษณีย์ไทย",       color: "#C8102E", url: "https://track.thailandpost.co.th/?trackNumber={n}" },
    spx:      { name: "SPX Express",      color: "#EE4D2D", url: "https://spx.co.th/" },
    dhl:      { name: "DHL eCommerce",    color: "#B88A00", url: "https://www.dhl.com/th-th/home/tracking.html?tracking-id={n}&submit=1" },
    self:     { name: "รถส่งของบริษัท",     color: "#3F59B0", url: "" },
    other:    { name: "ขนส่งอื่น",          color: "#7A6D66", url: "" }
  }
};
