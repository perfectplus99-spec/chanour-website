import CONFIG from "./config.js";
import { findCarrier, trackUrl, thaiDate, sinceText, precheck } from "./logic.js";

const $ = s => document.querySelector(s);
const form = $("#search"), input = $("#q"), btn = $("#go"), msg = $("#msg"), out = $("#results");
const params = new URLSearchParams(location.search);
const DEMO = !CONFIG.API_URL && params.has("demo");
const STORE = "scn-parcel-q";
const ICON = icons();

// ---------- brand / contact from config ----------
document.querySelectorAll("[data-brand]").forEach(el => (el.textContent = CONFIG.BRAND_NAME));
document.querySelectorAll("[data-tagline]").forEach(el => (el.textContent = CONFIG.BRAND_TAGLINE));
const contactLinks = [];
if (CONFIG.LINE_URL) contactLinks.push(`<a class="btn btn-line" href="${esc(CONFIG.LINE_URL)}" target="_blank" rel="noopener">${ICON.line}ทักแชต LINE</a>`);
if (CONFIG.PHONE) contactLinks.push(`<a class="btn btn-ghost" href="tel:${esc(CONFIG.PHONE.replace(/[^\d+]/g, ""))}">${ICON.phone}โทร ${esc(CONFIG.PHONE)}</a>`);
const contactHtml = contactLinks.join("");
if (contactHtml) { $("#contact-btns").innerHTML = contactHtml; $("#contact").hidden = false; }

if (!CONFIG.API_URL && !DEMO) {
  showMsg("ระบบยังไม่ได้เชื่อมกับข้อมูลพัสดุ กรุณาติดต่อโรงงาน", "warn");
  btn.disabled = true;
}
if (DEMO) $("#demo-note").hidden = false;

// ---------- search ----------
let seq = 0;
form.addEventListener("submit", e => { e.preventDefault(); search(input.value); });

const initial = params.get("q");
if (initial) { input.value = initial; search(initial); }
else { try { input.value = localStorage.getItem(STORE) || ""; } catch {} }

async function search(raw) {
  const q = String(raw || "").trim();
  const warn = precheck(q);
  if (warn) { showMsg(warn, "warn"); input.focus(); return; }
  if (btn.disabled && !DEMO) return;
  const my = ++seq;
  showMsg("");
  btn.disabled = true; btn.classList.add("loading");
  out.innerHTML = `<div class="skeleton" aria-label="กำลังค้นหา"><span></span><span></span><span></span></div>`;
  try { localStorage.setItem(STORE, q); } catch {}
  const url = new URL(location.href); url.searchParams.set("q", q);
  history.replaceState(null, "", url);

  let data;
  try { data = DEMO ? await demoSearch(q) : await callApi(q); }
  catch { data = { ok: false, message: "เชื่อมต่อระบบไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่อีกครั้ง" }; }
  if (my !== seq) return;
  btn.disabled = false; btn.classList.remove("loading");

  if (!data || !data.ok) { out.innerHTML = ""; showMsg((data && data.message) || "ระบบขัดข้องชั่วคราว ลองใหม่อีกครั้ง", "error"); return; }
  render(data, q);
}

async function callApi(q) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 25000);
  try {
    const r = await fetch(`${CONFIG.API_URL}?q=${encodeURIComponent(q)}`, { signal: ctrl.signal, redirect: "follow" });
    if (!r.ok) throw new Error(r.status);
    return await r.json();
  } finally { clearTimeout(timer); }
}

// ---------- render ----------
function render(data, q) {
  const list = data.results || [];
  if (!list.length) {
    out.innerHTML = `
      <div class="empty">
        ${ICON.box}
        <h2>ไม่พบข้อมูลพัสดุ</h2>
        <p>ไม่พบรายการของ “<b>${esc(q)}</b>”<br>ลองตรวจเบอร์โทรหรือเลขที่ออเดอร์อีกครั้ง หรือออเดอร์อาจยังไม่ได้บันทึกในระบบ</p>
        ${contactHtml ? `<div class="row-btns">${contactHtml}</div>` : ""}
      </div>`;
    return;
  }
  const more = data.total > list.length ? ` (แสดง ${list.length} รายการล่าสุด)` : "";
  out.innerHTML = `<p class="count">พบ <b>${data.total}</b> รายการ${more}</p>` + list.map(card).join("");
}

function card(p, i) {
  const carrier = findCarrier(p.carrier, p.tracking, CONFIG.CARRIERS);
  const link = trackUrl(carrier, p.tracking, CONFIG.FALLBACK_TRACK_URL);
  const shipped = p.status === "shipped" || (carrier && carrier.url === null && p.carrier);
  const since = sinceText(p.date);
  const meta = [
    p.order && `<span>ออเดอร์ <b>${esc(p.order)}</b></span>`,
    p.name && `<span>${esc(p.name)}</span>`,
    p.phoneLast4 && `<span>โทร •••-•••-${esc(p.phoneLast4)}</span>`,
  ].filter(Boolean).join("");

  let track;
  if (p.tracking) {
    track = `
      <div class="track">
        <div class="carrier">${ICON.truck}<span>${esc(carrier ? carrier.label : "ขนส่ง")}</span></div>
        <div class="tn">
          <code id="tn-${i}">${esc(p.tracking)}</code>
          <button type="button" class="copy" data-copy="${esc(p.tracking)}" aria-label="คัดลอกเลขพัสดุ ${esc(p.tracking)}">${ICON.copy}<span>คัดลอก</span></button>
        </div>
        ${link ? `<a class="btn btn-primary btn-block" href="${esc(link)}" target="_blank" rel="noopener">ติดตามพัสดุ${ICON.ext}</a>` : ""}
      </div>`;
  } else if (shipped) {
    track = `<div class="track"><div class="carrier">${ICON.truck}<span>${esc(carrier.label)}</span></div><p class="muted">ไม่มีเลขพัสดุสำหรับการส่งแบบนี้</p></div>`;
  } else {
    track = `<div class="track pending"><p>ยังไม่มีเลขพัสดุ โรงงานจะอัปเดตเลขพัสดุทันทีที่ส่งของ</p></div>`;
  }

  return `
    <article class="parcel">
      <header class="p-head">
        <span class="chip ${shipped ? "chip-ok" : "chip-wait"}">${shipped ? "จัดส่งแล้ว" : "กำลังเตรียมจัดส่ง"}</span>
        ${p.date ? `<span class="date">${shipped ? "ส่งวันที่" : "บันทึกวันที่"} ${esc(thaiDate(p.date))}${since ? ` · ${since}` : ""}</span>` : ""}
      </header>
      ${meta ? `<div class="p-meta">${meta}</div>` : ""}
      ${p.items ? `<p class="p-items">${esc(p.items)}${p.qty ? ` <span class="qty">× ${esc(p.qty)}</span>` : ""}</p>` : ""}
      ${track}
      ${p.note ? `<p class="note">${ICON.info}<span>${esc(p.note)}</span></p>` : ""}
    </article>`;
}

out.addEventListener("click", async e => {
  const b = e.target.closest("button.copy");
  if (!b) return;
  const text = b.dataset.copy;
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; }
  catch {
    const ta = Object.assign(document.createElement("textarea"), { value: text });
    ta.style.cssText = "position:fixed;opacity:0"; document.body.append(ta); ta.select();
    try { ok = document.execCommand("copy"); } catch {}
    ta.remove();
  }
  const label = b.querySelector("span");
  label.textContent = ok ? "คัดลอกแล้ว" : "คัดลอกไม่ได้";
  b.classList.toggle("done", ok);
  setTimeout(() => { label.textContent = "คัดลอก"; b.classList.remove("done"); }, 1800);
});

function showMsg(text, kind = "") { msg.textContent = text; msg.className = "msg" + (kind ? " " + kind : ""); }

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// ---------- demo (?demo=1 ตอนยังไม่ใส่ API_URL) ----------
async function demoSearch(q) {
  await new Promise(r => setTimeout(r, 500));
  const d = new Date(), iso = n => { const x = new Date(d); x.setDate(x.getDate() - n); return x.toISOString().slice(0, 10); };
  const rows = [
    { phone: "0812345678", date: iso(0), order: "SCN-0105", name: "ร้านกาแฟ***", items: "แก้วใส 16 oz สกรีนโลโก้ 2 สี", qty: "300 ใบ", carrier: "", tracking: "", note: "กำลังอบสี คาดว่าส่งได้ภายในพรุ่งนี้" },
    { phone: "0812345678", date: iso(2), order: "SCN-0098", name: "ร้านกาแฟ***", items: "แก้วเบียร์สกรีน 1 สี", qty: "120 ใบ", carrier: "Flash", tracking: "TH01234567890A", note: "" },
    { phone: "0812345678", date: iso(9), order: "SCN-0071", name: "ร้านกาแฟ***", items: "แก้วช็อตสกรีนทอง", qty: "50 ใบ", carrier: "ไปรษณีย์ไทย", tracking: "EF123456789TH", note: "" },
    { phone: "0899999999", date: iso(1), order: "SCN-0101", name: "สมชาย ใ***", items: "แก้วมักสกรีนรอบใบ", qty: "1,000 ใบ", carrier: "รถโรงงานส่งเอง", tracking: "", note: "ส่งถึงหน้าร้านช่วงบ่าย" },
  ];
  const norm = s => String(s).toUpperCase().replace(/[^0-9A-Z]/g, "");
  const n = norm(q), phone = n.replace(/^66/, "0");
  const hits = rows.filter(r => r.phone === phone || norm(r.order) === n || (r.tracking && norm(r.tracking) === n))
    .map(({ phone, ...r }) => ({ ...r, phoneLast4: phone.slice(-4), status: r.tracking ? "shipped" : "preparing" }));
  return { ok: true, total: hits.length, results: hits };
}

// ---------- icons ----------
function icons() {
  const s = (d, extra = "") => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;
  return {
    truck: s('<path d="M3 7h11v9H3z"/><path d="M14 10h4l3 3v3h-7z"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17.5" cy="17.5" r="1.8"/>'),
    copy: s('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>'),
    ext: s('<path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/>'),
    info: s('<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/>'),
    box: s('<path d="M3 8l9-5 9 5v8l-9 5-9-5z"/><path d="M3 8l9 5 9-5"/><path d="M12 13v8"/>', 'class="big"'),
    phone: s('<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>'),
    line: s('<path d="M12 4C7 4 3 7.2 3 11.2c0 3.5 3.1 6.5 7.4 7.1.3 0 .7.2.8.5l-.2 1.7c0 .4.3.6.6.4 3.4-2 7.4-4.8 8.4-7.3.6-.8 1-1.8 1-2.9C21 7.2 17 4 12 4z"/>'),
  };
}
