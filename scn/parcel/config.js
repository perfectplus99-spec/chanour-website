// ไฟล์ตั้งค่าหน้า "เช็คเลขพัสดุ SCN" — แก้ค่าในไฟล์นี้ได้เลย ไม่ต้องแตะไฟล์อื่น
// (เครื่องหมาย " ต้องครอบข้อความทุกครั้ง และอย่าลบเครื่องหมาย , ท้ายบรรทัด)

export default {
  // ลิงก์เว็บแอปจาก Apps Script (ทำให้ใช้งานได้ > เว็บแอป) ลงท้ายด้วย /exec
  // ถ้าเว้นว่าง หน้าเว็บจะแจ้งว่าระบบยังไม่พร้อม (ดูตัวอย่างหน้าตาได้ที่ ?demo=1)
  API_URL: "",

  // ชื่อที่แสดงบนหน้าเว็บ (โลโก้อยู่ที่ index.html ส่วน svg.logo และไฟล์ scn/assets/scn-logo.svg)
  BRAND_NAME: "SCN Screening",
  BRAND_TAGLINE: "รับสกรีนแก้วกาแฟ ชานมไข่มุก",

  // ลิงก์หน้าเช็คเลขพัสดุที่พนักงานส่งให้ลูกค้า (ปุ่ม "คัดลอกข้อความส่งลูกค้า" ในหน้าพนักงาน)
  PUBLIC_PARCEL_URL: "https://chanourth.com/scn/parcel/",

  // ช่องทางติดต่อ (เว้นว่างได้ ปุ่มนั้นจะไม่แสดง)
  LINE_URL: "",   // เช่น "https://lin.ee/xxxxxxx"
  PHONE: "",      // เช่น "081-234-5678"

  // รายชื่อขนส่ง
  //   names   = คำที่แอดมินอาจพิมพ์ในคอลัมน์ "ขนส่ง" (ไม่สนตัวพิมพ์เล็กใหญ่/ช่องว่าง)
  //   pattern = รูปแบบเลขพัสดุ ใช้เดาขนส่งเมื่อคอลัมน์ "ขนส่ง" ว่าง
  //   url     = ลิงก์ติดตามพัสดุ ({n} = เลขพัสดุ)
  //             ""   = ใช้ลิงก์สำรอง 17TRACK (รวมทุกขนส่ง)
  //             null = ไม่มีปุ่มติดตาม (เช่น รถโรงงานส่งเอง)
  // ขนส่งที่ไม่มีในรายการ ปุ่ม "ติดตามพัสดุ" จะไปที่ลิงก์สำรอง 17TRACK
  CARRIERS: [
    { key: "thpost", label: "ไปรษณีย์ไทย", names: ["ไปรษณีย์ไทย", "ไปรษณีย์", "ปณ", "EMS", "Thailand Post", "ลงทะเบียน"],
      pattern: "^[A-Z]{2}\\d{9}TH$", url: "https://track.thailandpost.co.th/?trackNumber={n}" },
    { key: "flash", label: "Flash Express", names: ["Flash", "Flash Express", "แฟลช"],
      pattern: "^TH\\d{9,13}[A-Z]?$", url: "https://www.flashexpress.co.th/fle/tracking?se={n}" },
    { key: "kerry", label: "KEX (Kerry Express)", names: ["Kerry", "KEX", "Kerry Express", "เคอรี่"],
      pattern: "^(KER|KEX|KBK|SHP)[A-Z0-9]{6,}$", url: "https://th.kex-express.com/th/track/?track={n}" },
    { key: "jt", label: "J&T Express", names: ["J&T", "JT", "J&T Express", "เจแอนด์ที"], url: "" },
    { key: "spx", label: "Shopee Express", names: ["Shopee", "SPX", "Shopee Express", "ช้อปปี้"], pattern: "^SPXTH\\w+$", url: "" },
    { key: "best", label: "BEST Express", names: ["Best", "BEST Express"], url: "" },
    { key: "ninja", label: "Ninja Van", names: ["Ninja", "Ninja Van", "นินจา"], url: "" },
    { key: "dhl", label: "DHL", names: ["DHL"], url: "" },
    { key: "nim", label: "Nim Express", names: ["Nim", "Nim Express", "นิ่ม"], url: "" },
    { key: "scg", label: "SCG Express", names: ["SCG", "SCG Express"], url: "" },
    // ไม่มีเลขติดตามออนไลน์ → ไม่แสดงปุ่มติดตาม
    { key: "self", label: "รถโรงงานส่งเอง", names: ["ส่งเอง", "รถโรงงาน", "รถบริษัท", "รถ SCN"], url: null },
    { key: "pickup", label: "ลูกค้ารับเองที่โรงงาน", names: ["รับเอง", "รับที่โรงงาน", "มารับเอง"], url: null },
    { key: "lalamove", label: "Lalamove", names: ["Lalamove", "ลาล่ามูฟ"], url: null },
  ],

  // ลิงก์ติดตามสำรองสำหรับขนส่งที่ไม่ได้ใส่ url ไว้
  FALLBACK_TRACK_URL: "https://t.17track.net/th#nums={n}",
};
