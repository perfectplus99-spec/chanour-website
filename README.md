# chanour-website
เว็บไซต์แบรนด์ชานัว (Chanour)

## หน้าเช็คสาขาว่าง (`/check-branch`)

- โค้ดหน้าเว็บ: `check-branch/` (ตั้งค่าที่ `check-branch/config.js`, กฎตัดสินที่ `check-branch/logic.js`)
- รายชื่อจังหวัด อำเภอ เขต ทั้งประเทศ (77 จังหวัด 928 อำเภอ/เขต) พร้อมขอบเขตอำเภอ: `check-branch/data/`
  ที่มา: OCHA / Royal Thai Survey Department ผ่านแพ็กเกจ thai-geolocate (MIT) ปรับให้เบาลงด้วย mapshaper
- ไฟล์ตัวอย่างชีต: `check-branch/data/branches-sample.csv`
- คู่มือแอดมิน: [`docs/คู่มือแอดมิน-เช็คสาขาว่าง.md`](docs/คู่มือแอดมิน-เช็คสาขาว่าง.md)
- ทดสอบ: `node --test tests/*.test.mjs` และ `node tests/e2e.cjs` (ต้องมี Playwright)

## ระบบเช็คเลขพัสดุ SCN โรงงานสกรีนแก้ว (`/scn/parcel`)

- หน้าเว็บ: `scn/parcel/` (ตั้งค่าที่ `scn/parcel/config.js`) · โค้ดในกูเกิลชีต: `scn/apps-script/Code.gs`
- คู่มือติดตั้งและวิธีกรอกข้อมูล: [`scn/README.md`](scn/README.md)
- ไม่อยู่ในเมนู และไม่ให้เครื่องมือค้นหาเก็บ (noindex + robots.txt)
- หน้าพนักงานบันทึกเลขพัสดุ: `scn/staff/` (ต้องใส่รหัสผ่าน ตั้งรหัสในชีต ไม่อยู่ในโค้ด)
- ทดสอบ: `node --test tests/*.test.mjs`, `node tests/scn-parcel.e2e.cjs` และ `node tests/scn-staff.e2e.cjs`
