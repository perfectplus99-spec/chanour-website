# chanour-website
เว็บไซต์แบรนด์ชานัว (Chanour)

## หน้าเช็คสาขาว่าง (`/check-branch`)

- โค้ดหน้าเว็บ: `check-branch/` (ตั้งค่าที่ `check-branch/config.js`, กฎตัดสินที่ `check-branch/logic.js`)
- รายชื่อจังหวัด อำเภอ เขต ทั้งประเทศ (77 จังหวัด 928 อำเภอ/เขต) พร้อมขอบเขตอำเภอ: `check-branch/data/`
  ที่มา: OCHA / Royal Thai Survey Department ผ่านแพ็กเกจ thai-geolocate (MIT) ปรับให้เบาลงด้วย mapshaper
- ไฟล์ตัวอย่างชีต: `check-branch/data/branches-sample.csv`
- คู่มือแอดมิน: [`docs/คู่มือแอดมิน-เช็คสาขาว่าง.md`](docs/คู่มือแอดมิน-เช็คสาขาว่าง.md)
- ทดสอบ: `node --test tests/*.test.mjs` และ `node tests/e2e.cjs` (ต้องมี Playwright)

## หน้าโหวตเครื่องมือดีเด่น (`/vote`)

- โค้ดหน้าเว็บ: `vote/index.html` ตั้งค่าที่ `vote/config.js`
- พนักงานเลือกไอเดียที่ดีที่สุด 1 คน (1 คะแนน) ผู้บริหารมอบมงกุฎ 1 คน (3 คะแนน)
- โหวตจากมือถือแต่ละคนได้เมื่อตั้งค่า Google Apps Script ตาม [`docs/คู่มือตั้งค่าหน้าโหวต.md`](docs/คู่มือตั้งค่าหน้าโหวต.md) (สคริปต์: `docs/apps-script/โหวตเครื่องมือดีเด่น.gs`)
- ถ้ายังไม่ตั้งค่า จะทำงานแบบโหมดเครื่องเดียว
