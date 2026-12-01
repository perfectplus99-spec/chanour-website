// หน้าพนักงาน: เข้าระบบด้วยรหัสผ่าน แล้วเพิ่ม/แก้ออเดอร์และเลขพัสดุลงกูเกิลชีตผ่าน Apps Script (doPost)
import CONFIG from "../parcel/config.js";
import { findCarrier, thaiDate, sinceText } from "../parcel/logic.js";

const $ = s => document.querySelector(s);
const params = new URLSearchParams(location.search);
const DEMO = !CONFIG.API_URL && params.has("demo");
const KEY = "scn-staff-pw";
const store = {
  get: () => { try { return sessionStorage.getItem(KEY) || ""; } catch { return ""; } },
  set: v => { try { v ? sessionStorage.setItem(KEY, v) : sessionStorage.removeItem(KEY); } catch {} },
};

let password = store.get();
let orders = [];
let tab = "wait";
let editing = null;      // order ที่กำลังแก้ (null = เพิ่มใหม่)
let lastSaved = null;

const loginForm = $("#login"), pwInput = $("#pw"), loginBtn = $("#login-go"), loginMsg = $("#login-msg");
const app = $("#app"), list = $("#list"), appMsg = $("#app-msg");
const editor = $("#editor"), entry = $("#entry"), edMsg = $("#ed-msg"), saveBtn = $("#save");
const carrierSel = $("#e-carrier"), carrierOther = $("#e-carrier-other"), trackingInput = $("#e-tracking");

document.querySelectorAll("[data-brand]").forEach(el => (el.textContent = CONFIG.BRAND_NAME));
carrierSel.innerHTML = `<option value="">— ยังไม่ได้ส่ง —</option>` +
  CONFIG.CARRIERS.map(c => `<option value="${esc(c.label)}">${esc(c.label)}</option>`).join("") +
  `<option value="__other">อื่นๆ (พิมพ์เอง)</option>`;

if (DEMO) $("#demo-note").hidden = false;
if (!CONFIG.API_URL && !DEMO) {
  say(loginMsg, "ยังไม่ได้เชื่อมหน้านี้กับชีต (ใส่ API_URL ใน scn/parcel/config.js)", "warn");
  loginBtn.disabled = true;
} else if (password) {
  enter();
}

// ---------- API ----------
async function api(action, data = {}) {
  if (DEMO) return demoApi({ action, password, ...data });
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 30000);
  try {
    const r = await fetch(CONFIG.API_URL, {
      method: "POST", redirect: "follow", signal: ctrl.signal,
      headers: { "Content-Type": "text/plain;charset=utf-8" },   // ไม่ต้องขอสิทธิ์ CORS ล่วงหน้า
      body: JSON.stringify({ action, password, ...data }),
    });
    if (!r.ok) throw new Error(r.status);
    return await r.json();
  } catch {
    return { ok: false, error: "network", message: "เชื่อมต่อระบบไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่" };
  } finally { clearTimeout(t); }
}

const AUTH_ERRORS = ["wrong", "locked", "unset"];

// ---------- login ----------
loginForm.addEventListener("submit", e => {
  e.preventDefault();
  if (!pwInput.value.trim()) { say(loginMsg, "กรุณาใส่รหัสผ่าน", "warn"); pwInput.focus(); return; }
  password = pwInput.value.trim();
  enter();
});

async function enter() {
  busy(loginBtn, true); say(loginMsg, "");
  const res = await api("list");
  busy(loginBtn, false);
  if (!res.ok) {
    password = ""; store.set("");
    say(loginMsg, res.message || "เข้าสู่ระบบไม่สำเร็จ", "error");
    pwInput.select();
    return;
  }
  store.set(password);
  pwInput.value = "";
  loginForm.hidden = true; app.hidden = false; $("#logout").hidden = false;
  orders = res.orders || [];
  render();
}

$("#logout").addEventListener("click", () => logout());
function logout(message) {
  password = ""; store.set(""); orders = [];
  app.hidden = true; $("#logout").hidden = true; loginForm.hidden = false;
  say(loginMsg, message || "", message ? "error" : "");
  pwInput.focus();
}

// ---------- list ----------
async function reload() {
  busy($("#reload"), true);
  const res = await api("list");
  busy($("#reload"), false);
  if (!res.ok) return AUTH_ERRORS.includes(res.error) ? logout(res.message) : say(appMsg, res.message, "error");
  say(appMsg, "");
  orders = res.orders || [];
  render();
}
$("#reload").addEventListener("click", reload);
$("#filter").addEventListener("input", render);
document.querySelectorAll(".tabs button").forEach(b => b.addEventListener("click", () => {
  tab = b.dataset.tab;
  document.querySelectorAll(".tabs button").forEach(x => x.setAttribute("aria-selected", String(x === b)));
  render();
}));

function render() {
  const q = $("#filter").value.trim().toLowerCase();
  const qDigits = q.replace(/\D/g, "");
  const waiting = orders.filter(o => !o.tracking && !noTracking(o));
  $("#n-wait").textContent = `(${waiting.length})`;
  $("#n-all").textContent = `(${orders.length})`;
  let shown = tab === "wait" ? waiting : orders;
  if (q) shown = shown.filter(o =>
    [o.order, o.name, o.tracking, o.items, o.carrier].some(v => String(v).toLowerCase().includes(q)) ||
    (qDigits.length >= 3 && o.phone.replace(/\D/g, "").includes(qDigits)));
  if (!shown.length) {
    list.innerHTML = `<p class="empty-list">${q ? "ไม่พบรายการที่ค้นหา" : tab === "wait" ? "ไม่มีออเดอร์ที่รอเลขพัสดุ" : "ยังไม่มีออเดอร์"}</p>`;
    return;
  }
  list.innerHTML = shown.map(card).join("");
}

// ส่งเอง/รับเอง ไม่ต้องมีเลขพัสดุ
function noTracking(o) {
  const c = o.carrier && findCarrier(o.carrier, "", CONFIG.CARRIERS);
  return !!(c && c.url === null);
}

function card(o) {
  const c = findCarrier(o.carrier, o.tracking, CONFIG.CARRIERS);
  const done = !!o.tracking || noTracking(o);
  const since = sinceText(o.date);
  const track = o.tracking
    ? `<div class="track">
         <div class="carrier">${ICON.truck}<span>${esc(c ? c.label : "ขนส่ง")}</span></div>
         <div class="tn"><code>${esc(o.tracking)}</code></div>
         <div class="actions"><button class="btn btn-primary btn-sm" type="button" data-copy="${o.index}">คัดลอกข้อความส่งลูกค้า</button></div>
       </div>`
    : done
      ? `<div class="track"><div class="carrier">${ICON.truck}<span>${esc(c.label)}</span></div><p class="muted">ไม่ต้องมีเลขพัสดุ</p></div>`
      : `<div class="track pending"><span>ยังไม่มีเลขพัสดุ</span><button class="btn btn-primary btn-sm" type="button" data-track="${o.index}">ใส่เลขพัสดุ</button></div>`;
  return `
    <article class="parcel">
      <header class="p-head">
        <span class="chip ${done ? "chip-ok" : "chip-wait"}">${done ? "จัดส่งแล้ว" : "รอจัดส่ง"}</span>
        <span class="date">${esc(thaiDate(o.date))}${since ? ` · ${since}` : ""}</span>
        <button class="btn btn-ghost btn-sm edit" type="button" data-edit="${o.index}">แก้ไข</button>
      </header>
      <div class="p-meta">
        ${o.order ? `<span>ออเดอร์ <b>${esc(o.order)}</b></span>` : ""}
        <span><b>${esc(o.name)}</b></span>
        ${o.phone ? `<a href="tel:${esc(o.phone.replace(/\D/g, ""))}">${esc(o.phone)}</a>` : ""}
      </div>
      ${o.items ? `<p class="p-items">${esc(o.items)}${o.qty ? ` <span class="qty">× ${esc(o.qty)}</span>` : ""}</p>` : ""}
      ${track}
      ${o.note ? `<p class="note">${ICON.info}<span>${esc(o.note)}</span></p>` : ""}
    </article>`;
}

list.addEventListener("click", e => {
  const b = e.target.closest("button");
  if (!b) return;
  const find = i => orders.find(o => o.index === +i);
  if (b.dataset.edit) openEditor(find(b.dataset.edit));
  else if (b.dataset.track) openEditor(find(b.dataset.track), true);
  else if (b.dataset.copy) copy(customerMessage(find(b.dataset.copy)), b);
});

// ---------- editor ----------
$("#add").addEventListener("click", () => openEditor(null));
editor.querySelectorAll("[data-close]").forEach(b => b.addEventListener("click", () => editor.close()));
carrierSel.addEventListener("change", () => { carrierOther.hidden = carrierSel.value !== "__other"; if (!carrierOther.hidden) carrierOther.focus(); });

function openEditor(o, focusTracking = false) {
  editing = o || null;
  $("#ed-title").textContent = o ? (focusTracking ? `ใส่เลขพัสดุ ${o.order}` : `แก้ไข ${o.order || ""}`) : "เพิ่มออเดอร์ใหม่";
  const f = entry.elements;
  f.date.value = o ? o.date : today();
  f.order.value = o ? o.order : "";
  f.name.value = o ? o.name : "";
  f.phone.value = o ? o.phone : "";
  f.items.value = o ? o.items : "";
  f.qty.value = o ? o.qty : "";
  f.tracking.value = o ? o.tracking : "";
  f.note.value = o ? o.note : "";
  const c = o && o.carrier ? findCarrier(o.carrier, "", CONFIG.CARRIERS) : null;
  if (!o || !o.carrier) { carrierSel.value = ""; carrierOther.value = ""; }
  else if (c && c.key !== "other") { carrierSel.value = c.label; carrierOther.value = ""; }
  else { carrierSel.value = "__other"; carrierOther.value = o.carrier; }
  carrierOther.hidden = carrierSel.value !== "__other";
  say(edMsg, "");
  editor.showModal();
  (focusTracking ? (carrierSel.value ? trackingInput : carrierSel) : f.name).focus();
}

entry.addEventListener("submit", async e => {
  e.preventDefault();
  const f = entry.elements;
  if (!f.name.value.trim()) { say(edMsg, "กรุณากรอกชื่อลูกค้าหรือชื่อร้าน", "warn"); f.name.focus(); return; }
  const tracking = f.tracking.value.trim().toUpperCase().replace(/\s+/g, "");
  let carrier = carrierSel.value === "__other" ? carrierOther.value.trim() : carrierSel.value;
  if (!carrier && tracking) {          // ไม่ได้เลือกขนส่ง → เดาจากรูปแบบเลขพัสดุ
    const guess = findCarrier("", tracking, CONFIG.CARRIERS);
    if (guess) carrier = guess.label;
  }
  const data = {
    entry: { date: f.date.value, order: f.order.value.trim(), name: f.name.value.trim(), phone: f.phone.value.trim(),
             items: f.items.value.trim(), qty: f.qty.value.trim(), carrier, tracking, note: f.note.value.trim() },
    index: editing ? editing.index : "",
    expectOrder: editing ? editing.order : "",
  };
  busy(saveBtn, true); say(edMsg, "");
  const res = await api("save", data);
  busy(saveBtn, false);
  if (!res.ok) {
    if (AUTH_ERRORS.includes(res.error)) { editor.close(); return logout(res.message); }
    return say(edMsg, res.message || "บันทึกไม่สำเร็จ", "error");
  }
  editor.close();
  lastSaved = res.order;
  toast(`บันทึก ${res.order.order} แล้ว`, !!res.order.tracking);
  await reload();
});

// ---------- barcode scan (Android Chrome ฯลฯ ที่รองรับ BarcodeDetector) ----------
const scanner = $("#scanner"), cam = $("#cam");
let stream = null, scanning = false;
if ("BarcodeDetector" in window && navigator.mediaDevices?.getUserMedia) $("#scan").hidden = false;
$("#scan").addEventListener("click", startScan);
scanner.querySelectorAll("[data-close]").forEach(b => b.addEventListener("click", () => scanner.close()));
scanner.addEventListener("close", stopScan);

async function startScan() {
  try {
    const wanted = ["code_128", "code_39", "code_93", "codabar", "ean_13", "itf", "qr_code"];
    const supported = await window.BarcodeDetector.getSupportedFormats();
    const detector = new window.BarcodeDetector({ formats: wanted.filter(f => supported.includes(f)) });
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
    cam.srcObject = stream; await cam.play();
    scanner.showModal(); scanning = true;
    const tick = async () => {
      if (!scanning) return;
      try {
        const codes = await detector.detect(cam);
        const hit = codes.map(c => c.rawValue.trim().toUpperCase().replace(/\s+/g, "")).find(v => /^[A-Z0-9\-]{8,}$/.test(v));
        if (hit) { trackingInput.value = hit; scanner.close(); trackingInput.focus(); return; }
      } catch {}
      setTimeout(tick, 250);
    };
    tick();
  } catch {
    stopScan();
    say(edMsg, "เปิดกล้องไม่ได้ ให้พิมพ์เลขพัสดุเอง หรืออนุญาตให้ใช้กล้องในเบราว์เซอร์", "warn");
  }
}
function stopScan() {
  scanning = false;
  if (stream) stream.getTracks().forEach(t => t.stop());
  stream = null;
}

// ---------- helpers ----------
function customerMessage(o) {
  const c = findCarrier(o.carrier, o.tracking, CONFIG.CARRIERS);
  const base = CONFIG.PUBLIC_PARCEL_URL || new URL("../parcel/", location.href).href;
  return [
    `ออเดอร์ ${o.order} จาก ${CONFIG.BRAND_NAME} จัดส่งแล้ว`,
    o.items && `รายการ: ${o.items}${o.qty ? ` × ${o.qty}` : ""}`,
    c && `ขนส่ง: ${c.label}`,
    o.tracking && `เลขพัสดุ: ${o.tracking}`,
    `เช็คสถานะ: ${base}?q=${encodeURIComponent(o.order || o.tracking)}`,
  ].filter(Boolean).join("\n");
}

async function copy(text, btn) {
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; }
  catch {
    const ta = Object.assign(document.createElement("textarea"), { value: text });
    ta.style.cssText = "position:fixed;opacity:0"; document.body.append(ta); ta.select();
    try { ok = document.execCommand("copy"); } catch {}
    ta.remove();
  }
  if (btn) {
    const old = btn.textContent;
    btn.textContent = ok ? "คัดลอกแล้ว วางในแชตได้เลย" : "คัดลอกไม่ได้";
    setTimeout(() => (btn.textContent = old), 2000);
  }
  return ok;
}

let toastTimer;
function toast(text, withCopy) {
  $("#toast-text").textContent = text;
  $("#toast-copy").hidden = !withCopy;
  $("#toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("#toast").hidden = true), 6000);
}
$("#toast-copy").addEventListener("click", e => lastSaved && copy(customerMessage(lastSaved), e.currentTarget));

function today() {
  const d = new Date(), p = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function say(el, text, kind = "") { el.textContent = text || ""; el.className = "msg" + (kind ? " " + kind : ""); }
function busy(btn, on) { btn.disabled = on; btn.classList.toggle("loading", on); }
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// ---------- โหมดตัวอย่าง (?demo=1 ตอนยังไม่ใส่ API_URL) ----------
const demoRows = (() => {
  const iso = n => { const d = new Date(); d.setDate(d.getDate() - n); const p = x => String(x).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
  return [
    { date: iso(9), order: "SCN-0071", name: "ร้านกาแฟบ้านสวน", phone: "081-234-5678", items: "แก้วช็อตสกรีนทอง", qty: "50 ใบ", carrier: "ไปรษณีย์ไทย", tracking: "EF123456789TH", note: "" },
    { date: iso(2), order: "SCN-0098", name: "ร้านกาแฟบ้านสวน", phone: "081-234-5678", items: "แก้วเบียร์สกรีน 1 สี", qty: "120 ใบ", carrier: "Flash Express", tracking: "TH01234567890A", note: "" },
    { date: iso(1), order: "SCN-0101", name: "สมชาย ใจดี", phone: "089-999-9999", items: "แก้วมักสกรีนรอบใบ", qty: "1,000 ใบ", carrier: "รถโรงงานส่งเอง", tracking: "", note: "ส่งถึงหน้าร้านช่วงบ่าย" },
    { date: iso(0), order: "SCN-0105", name: "ร้านชานมหวานใจ", phone: "086-555-1212", items: "แก้วใส 16 oz สกรีนโลโก้ 2 สี", qty: "300 ใบ", carrier: "", tracking: "", note: "กำลังอบสี คาดว่าส่งได้พรุ่งนี้" },
    { date: iso(0), order: "SCN-0106", name: "คาเฟ่ริมทุ่ง", phone: "092-777-8888", items: "แก้วกาแฟร้อนสกรีน 1 สี", qty: "500 ใบ", carrier: "", tracking: "", note: "" },
  ];
})();
async function demoApi(req) {
  await new Promise(r => setTimeout(r, 350));
  if (!req.password) return { ok: false, error: "wrong", message: "รหัสผ่านไม่ถูกต้อง" };
  const view = () => demoRows.map((r, index) => ({ ...r, index, status: r.tracking ? "shipped" : "preparing" }))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.index - a.index));
  if (req.action === "list") return { ok: true, orders: view() };
  if (req.action === "save") {
    const e = { ...req.entry, tracking: (req.entry.tracking || "").toUpperCase() };
    if (!e.date) e.date = today();
    if (req.index === "") {
      if (!e.order) e.order = "SCN-" + String(Math.max(...demoRows.map(r => +r.order.replace(/\D/g, "") || 0)) + 1).padStart(4, "0");
      demoRows.push(e);
      return { ok: true, order: view().find(o => o.index === demoRows.length - 1) };
    }
    demoRows[req.index] = { ...e, order: e.order || demoRows[req.index].order };
    return { ok: true, order: view().find(o => o.index === req.index) };
  }
  return { ok: false, message: "คำสั่งไม่ถูกต้อง" };
}

// ---------- icons ----------
const ICON = (() => {
  const s = d => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  return {
    truck: s('<path d="M3 7h11v9H3z"/><path d="M14 10h4l3 3v3h-7z"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17.5" cy="17.5" r="1.8"/>'),
    info: s('<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/>'),
  };
})();
