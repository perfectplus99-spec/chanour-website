/* หน้าเช็คเลขพัสดุ ชาโทรี่ — ฝั่งสาขา (/parcel/?b=รหัสสาขา) และฝั่งแอดมิน (/parcel/#admin)
 * ข้อมูลจริงอยู่ใน Google Sheet ผ่าน Apps Script (docs/apps-script/เลขพัสดุชาโทรี่.gs)
 */
(function () {
  "use strict";
  var CFG = window.PARCEL_CONFIG || {};
  var CARRIERS = CFG.CARRIERS || {};
  var qs = new URLSearchParams(location.search);
  var DEMO = !CFG.API_URL || qs.get("demo") === "1";
  var $ = function (id) { return document.getElementById(id); };
  var FACE = { chatory: "../assets/logo-face.webp", torii: "../assets/torii-face.webp" };
  var SHOW_ROUNDS = 10;
  var SHOW_DAYS = Number(CFG.SHOW_DAYS) || 7;   // แสดงเฉพาะรอบที่ส่งภายในกี่วัน (ข้อมูลเก่ายังอยู่ในชีตครบ)

  /** เก็บเฉพาะรอบที่บันทึกภายใน SHOW_DAYS วัน (รอบที่ไม่มีวันที่ยังแสดงไว้ เพื่อไม่ให้ข้อมูลหาย) */
  function recent(rounds) {
    var since = Date.now() - SHOW_DAYS * 864e5;
    return (rounds || []).filter(function (r) { return !r.at || r.at >= since; });
  }

  /* ---------- helpers ---------- */
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return null; } }
  function sess(k, v) { try { if (v === undefined) return sessionStorage.getItem(k); if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch (e) { return null; } }
  function norm(s) { return String(s || "").toLowerCase().replace(/\s+/g, ""); }
  function brandLabel(b) { return b.brand === "torii" ? (/^trmini/i.test(b.key) ? "TORii mini" : "TORii") : "CHATORY"; }
  function title(b) { return String(b.name || b.key).replace(/^\S+\s+·\s+/, ""); }
  function carrier(code) { return CARRIERS[code] || { name: code ? code.toUpperCase() : "ไม่ระบุขนส่ง", color: "#7A6D66", url: "" }; }
  function trackUrl(code, n) { var u = carrier(code).url || ""; return u ? u.replace("{n}", encodeURIComponent(n)) : ""; }

  var TZ = "Asia/Bangkok";
  var fDate = new Intl.DateTimeFormat("th-TH", { weekday: "short", day: "numeric", month: "short", year: "2-digit", timeZone: TZ });
  var fTime = new Intl.DateTimeFormat("th-TH", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TZ });
  var fDay = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: TZ });
  function daysAgo(ms) { return Math.round((Date.parse(fDay.format(new Date())) - Date.parse(fDay.format(new Date(ms)))) / 864e5); }
  function rel(ms) { if (!ms) return "-"; var d = daysAgo(ms); return d <= 0 ? "วันนี้" : d === 1 ? "เมื่อวาน" : d + " วันก่อน"; }
  function when(ms) { return ms ? fDate.format(new Date(ms)) : "ไม่ทราบวันที่"; }
  function clock(ms) { return ms ? fTime.format(new Date(ms)) + " น." : ""; }

  var toastTimer;
  function toast(msg) { var t = $("toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove("show"); }, 2600); }
  function copy(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text).then(function () { return true; }, fallback);
    return Promise.resolve(fallback());
    function fallback() {
      var ta = document.createElement("textarea"); ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select(); var ok = false; try { ok = document.execCommand("copy"); } catch (e) { ok = false; } ta.remove(); return ok;
    }
  }
  function loading(el, text) { el.innerHTML = '<div class="loading"><span class="spin"></span>' + esc(text || "กำลังโหลด…") + "</div>"; }

  var ERR = {
    bad_password: "รหัสแอดมินไม่ถูกต้อง", locked: "ใส่รหัสผิดหลายครั้ง ระบบพักไว้ 15 นาที", no_admin_password: "ยังไม่ได้ตั้งรหัสแอดมินในชีต (เมนู พัสดุชาโทรี่ → ตั้ง / เปลี่ยนรหัสแอดมิน)",
    unknown_branch: "ไม่พบสาขานี้ในชีต \"รหัสสาขา\"", missing_carrier: "เลือกบริษัทขนส่งก่อน", missing_numbers: "ใส่เลขพัสดุอย่างน้อย 1 เลข",
    too_many_numbers: "เลขพัสดุเยอะเกินไปสำหรับ 1 รอบ (สูงสุด 60)", unknown_round: "ไม่พบรอบนี้ อาจถูกลบไปแล้ว", network: "เชื่อมต่อระบบไม่ได้ ลองใหม่อีกครั้ง", server_error: "ระบบขัดข้อง ลองใหม่อีกครั้ง",
  };
  function errText(code) { return ERR[code] || "เกิดข้อผิดพลาด (" + code + ")"; }

  /* ---------- API (Apps Script หรือข้อมูลตัวอย่าง) ---------- */
  function api(action, params, post) {
    params = params || {};
    if (DEMO) return demoApi(action, params);
    var req;
    if (post) {
      // text/plain = ไม่ต้องมี preflight; Apps Script อ่านจาก e.postData.contents
      req = fetch(CFG.API_URL, { method: "POST", body: JSON.stringify(Object.assign({ action: action }, params)) });
    } else {
      var u = new URL(CFG.API_URL); u.searchParams.set("action", action);
      Object.keys(params).forEach(function (k) { u.searchParams.set(k, params[k]); });
      req = fetch(u.toString());
    }
    return req.then(function (r) { if (!r.ok) throw new Error("http " + r.status); return r.json(); })
      .catch(function () { return { ok: false, error: "network" }; });
  }

  var demo = null;
  function demoApi(action, p) {
    return demoData().then(function (d) {
      var wait = new Promise(function (r) { setTimeout(r, 250); });
      return wait.then(function () {
        if (action === "branches") return { ok: true, branches: d.branches };
        if (action === "parcels") {
          var b = d.branches.filter(function (x) { return norm(x.key) === norm(p.b); })[0];
          if (!b) return { ok: false, error: "unknown_branch" };
          return { ok: true, branch: b, rounds: d.rounds.filter(function (r) { return norm(r.key) === norm(b.key); }) };
        }
        if (p.password !== "demo") return { ok: false, error: "bad_password" };
        if (action === "login") return { ok: true };
        if (action === "recent") return { ok: true, rounds: d.rounds.slice(0, 40) };
        if (action === "add") {
          var br = d.branches.filter(function (x) { return x.key === p.key; })[0];
          var nums = String(p.numbers || "").split(/[\s,;]+/).map(function (s) { return s.toUpperCase().replace(/[^A-Z0-9-]/g, ""); }).filter(function (s, i, a) { return s.length >= 4 && a.indexOf(s) === i; });
          if (!br) return { ok: false, error: "unknown_branch" };
          if (!p.carrier) return { ok: false, error: "missing_carrier" };
          if (!nums.length) return { ok: false, error: "missing_numbers" };
          var r = { round: "R" + Date.now().toString(36).toUpperCase(), at: Date.now(), brand: br.brand, key: br.key, name: br.name, carrier: p.carrier, boxes: nums.length, note: p.note || "", numbers: nums };
          d.rounds.unshift(r);
          return { ok: true, round: r };
        }
        if (action === "delete") { var n = d.rounds.length; d.rounds = d.rounds.filter(function (r) { return r.round !== p.round; }); return n > d.rounds.length ? { ok: true, removed: 1 } : { ok: false, error: "unknown_round" }; }
        return { ok: false, error: "unknown_action" };
      });
    });
  }
  function demoData() {
    if (demo) return Promise.resolve(demo);
    return fetch("../branches.json").then(function (r) { return r.json(); }).then(function (j) { return j.branches; }).catch(function () {
      return [{ code: "CTR0001", brand: "chatory", name: "สาขานางรอง", p: "บุรีรัมย์" }, { code: "TR0001", brand: "torii", name: "สาขาปะคำ", p: "บุรีรัมย์" }];
    }).then(function (list) {
      var branches = list.map(function (b) { return { brand: b.brand, key: b.code, name: b.code + " · " + b.name + (b.name.indexOf(b.p) >= 0 ? "" : " " + b.p) }; });
      var day = 864e5, now = Date.now(), rounds = [];
      function add(b, ago, carrierCode, nums, note) { rounds.push({ round: "RDEMO" + rounds.length, at: now - ago, brand: b.brand, key: b.key, name: b.name, carrier: carrierCode, boxes: nums.length, note: note || "", numbers: nums }); }
      branches.forEach(function (b, i) {
        var s = String(66851000300000 + i * 7919);
        if (i % 3 !== 2) add(b, 2 * 36e5 + i * 6e4, "best", [s, String(+s + 41), String(+s + 97)], i % 2 ? "" : "ส่งไม่ครบ แก้ว 22 oz 1 ลัง (จะส่งตามโดยประมาณ 3 ธ.ค. 69)");
        add(b, 3 * day + i * 6e4, "flash", ["TH" + (4120000000 + i * 131) + "A"]);
        add(b, 9 * day, "nim", [String(2312612000000 + i)], "ผงชาไทย 10 ถุง");
      });
      rounds.sort(function (a, b) { return b.at - a.at; });
      demo = { branches: branches, rounds: rounds };
      return demo;
    });
  }

  /* ============================================================
   * ฝั่งสาขา
   * ============================================================ */
  var branches = [], current = null, shown = SHOW_ROUNDS;

  function renderBranchList() {
    var q = norm($("q").value), box = $("branchList");
    var list = branches.filter(function (b) { return !q || norm(b.name + b.key + brandLabel(b)).indexOf(q) >= 0; });
    if (!list.length) { box.innerHTML = '<div class="empty"><b>ไม่พบสาขาที่ค้นหา</b>ลองพิมพ์ชื่ออำเภอหรือจังหวัด หรือทัก LINE ทีมงาน</div>'; return; }
    var html = "";
    [["chatory", "CHATORY", "ชาโทรี่"], ["torii", "TORii", "โทริ · TORii mini"]].forEach(function (g) {
      var items = list.filter(function (b) { return b.brand === g[0]; });
      if (!items.length) return;
      html += '<h3 class="group-h"><img src="' + FACE[g[0]] + '" alt="" width="26" height="26">' + g[1] + " <small>" + g[2] + " · " + items.length + " สาขา</small></h3><ul class=\"blist\">";
      items.forEach(function (b) {
        html += '<li><button class="bitem" type="button" data-key="' + esc(b.key) + '"><span><b>' + esc(title(b)) + "</b><code>" + esc(b.key) + "</code></span>" +
          '<span class="go"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></span></button></li>';
      });
      html += "</ul>";
    });
    box.innerHTML = html;
  }

  function openBranch(key, push) {
    current = { key: key }; shown = SHOW_ROUNDS;
    $("pick").hidden = true; $("result").hidden = false;
    $("bName").textContent = "กำลังโหลด…"; $("stats").innerHTML = "";
    loading($("rounds"), "กำลังดึงเลขพัสดุ…");
    if (push !== false) { var u = new URL(location.href); u.searchParams.set("b", key); history.replaceState(null, "", u); }
    return api("parcels", { b: key }).then(function (res) {
      if (!current || current.key !== key) return;
      if (!res.ok) {
        $("bName").textContent = key;
        $("rounds").innerHTML = '<div class="card empty"><b>' + esc(errText(res.error)) + '</b><button class="btn btn-outline btn-sm" type="button" data-act="pick" style="margin-top:10px">เลือกสาขาอีกครั้ง</button></div>';
        if (res.error === "unknown_branch") store("parcel.branch", null);
        return;
      }
      current = { key: res.branch.key, branch: res.branch, rounds: recent(res.rounds) };
      store("parcel.branch", res.branch.key);
      renderResult();
    });
  }

  function renderResult() {
    var b = current.branch, rounds = current.rounds;
    $("bName").textContent = title(b);
    $("bBrand").textContent = brandLabel(b) + " · " + b.key;
    $("bFace").src = FACE[b.brand] || FACE.chatory;
    document.title = title(b) + " · เช็คเลขพัสดุ ชาโทรี่";
    var boxes = rounds.reduce(function (s, r) { return s + (r.boxes || r.numbers.length); }, 0);
    $("stats").innerHTML = "<div><b>" + rounds.length + "</b><span>รอบใน " + SHOW_DAYS + " วัน</span></div><div><b>" + boxes + "</b><span>กล่องใน " + SHOW_DAYS + " วัน</span></div><div><b>" + (rounds[0] ? rel(rounds[0].at) : "-") + "</b><span>ส่งล่าสุด</span></div>";
    if (!rounds.length) {
      $("rounds").innerHTML = '<div class="card empty"><img src="' + (FACE[b.brand] || FACE.chatory) + '" alt="" width="92" height="92"><b>ไม่มีพัสดุในช่วง ' + SHOW_DAYS + ' วันที่ผ่านมา</b>เมื่อทีมงานส่งของ เลขพัสดุจะขึ้นที่หน้านี้ และแสดงไว้ ' + SHOW_DAYS + ' วัน</div>';
      return;
    }
    var html = rounds.slice(0, shown).map(roundHtml).join("");
    html += '<p class="muted" style="text-align:center;margin-top:14px">แสดงเฉพาะพัสดุที่ส่งภายใน ' + SHOW_DAYS + ' วันล่าสุด</p>';
    if (rounds.length > shown) html += '<div style="text-align:center;margin-top:16px"><button class="btn btn-outline" type="button" data-act="more">ดูรอบก่อนหน้า (' + (rounds.length - shown) + ")</button></div>";
    $("rounds").innerHTML = html;
  }

  function roundHtml(r) {
    var c = carrier(r.carrier), isNew = r.at && daysAgo(r.at) <= 2;
    var nums = r.numbers.map(function (n, i) {
      var url = trackUrl(r.carrier, n);
      return '<li class="num"><span class="idx">' + (i + 1) + "</span><code>" + esc(n) + '</code><span class="acts">' +
        '<button class="btn btn-soft btn-sm" type="button" data-copy="' + esc(n) + '">คัดลอก</button>' +
        (url ? '<a class="btn btn-orange btn-sm" href="' + esc(url) + '" target="_blank" rel="noopener" data-track="' + esc(n) + '">ติดตาม</a>' : "") +
        "</span></li>";
    }).join("");
    return '<article class="round' + (isNew ? " new" : "") + '"><div class="rhead"><div class="rdate">' + esc(when(r.at)) + "<small>" + esc(clock(r.at)) + (r.at ? " · " + rel(r.at) : "") + "</small></div>" +
      '<span class="chip" style="--c:' + esc(c.color) + '"><i></i>' + esc(c.name) + "</span>" + (isNew ? '<span class="badge-new">ใหม่</span>' : "") +
      '<span class="boxes">' + (r.boxes || r.numbers.length) + " กล่อง</span></div>" +
      (r.note ? '<p class="note"><b>หมายเหตุจากทีมงาน</b>' + esc(r.note) + "</p>" : "") +
      '<ul class="nums">' + nums + "</ul>" +
      (r.numbers.length > 1 ? '<div class="rfoot"><button class="btn btn-outline btn-sm" type="button" data-copy="' + esc(r.numbers.join("\n")) + '" data-copy-label="คัดลอกครบ ' + r.numbers.length + ' เลขแล้ว">คัดลอกทุกเลข</button></div>' : "") +
      "</article>";
  }

  function showPicker() {
    current = null; $("result").hidden = true; $("pick").hidden = false;
    document.title = "เช็คเลขพัสดุ · ชาโทรี่";
    var u = new URL(location.href); u.searchParams.delete("b"); history.replaceState(null, "", u);
    store("parcel.branch", null);
    $("q").focus();
  }

  function initBranch() {
    loading($("branchList"), "กำลังโหลดรายชื่อสาขา…");
    var want = qs.get("b") || store("parcel.branch");
    if (want) openBranch(want);
    api("branches").then(function (res) {
      if (!res.ok) { $("branchList").innerHTML = '<div class="empty"><b>' + esc(errText(res.error)) + "</b></div>"; return; }
      branches = res.branches || [];
      renderBranchList();
    });
    $("q").addEventListener("input", renderBranchList);
    $("branchList").addEventListener("click", function (e) { var t = e.target.closest("[data-key]"); if (t) { openBranch(t.getAttribute("data-key")); window.scrollTo(0, 0); } });
    $("change").addEventListener("click", showPicker);
    $("refresh").addEventListener("click", function () { if (current) openBranch(current.key); });
    $("rounds").addEventListener("click", function (e) {
      var t = e.target.closest("[data-act]");
      if (t && t.getAttribute("data-act") === "more") { shown += SHOW_ROUNDS; renderResult(); }
      if (t && t.getAttribute("data-act") === "pick") showPicker();
    });
  }

  // คัดลอก / ติดตาม (ใช้ทั้งหน้า)
  document.addEventListener("click", function (e) {
    var c = e.target.closest("[data-copy]");
    if (c) { copy(c.getAttribute("data-copy")).then(function (ok) { toast(ok === false ? "คัดลอกไม่ได้ กดค้างที่เลขเพื่อคัดลอกเอง" : (c.getAttribute("data-copy-label") || "คัดลอก " + c.getAttribute("data-copy") + " แล้ว")); }); return; }
    var t = e.target.closest("[data-track]");
    if (t) { copy(t.getAttribute("data-track")); toast("คัดลอกเลขให้แล้ว ถ้าหน้าขนส่งไม่ขึ้นผล ให้วางเลขในช่องค้นหา"); }
  });

  /* ============================================================
   * ฝั่งแอดมิน
   * ============================================================ */
  var adminPw = "", adminBranches = [];

  function initAdmin() {
    $("viewBranch").hidden = true; $("viewAdmin").hidden = false;
    $("pageTitle").textContent = "บันทึกเลขพัสดุ (แอดมิน)";
    document.title = "แอดมิน · เลขพัสดุ ชาโทรี่";
    if (DEMO) { $("pw").placeholder = "โหมดตัวอย่าง ใช้รหัส demo"; }
    var saved = sess("parcel.admin");
    if (saved) login(saved, true);
    $("loginForm").addEventListener("submit", function (e) { e.preventDefault(); login($("pw").value, false); });
    $("logout").addEventListener("click", function () { sess("parcel.admin", null); adminPw = ""; $("adminArea").hidden = true; $("login").hidden = false; $("pw").value = ""; });

    var last = store("parcel.carrier");
    $("aCarriers").innerHTML = Object.keys(CARRIERS).map(function (k, i) {
      var checked = last ? last === k : i === 0;
      return '<label><input type="radio" name="carrier" value="' + esc(k) + '"' + (checked ? " checked" : "") + '><span style="--c:' + esc(CARRIERS[k].color) + '"><i></i>' + esc(CARRIERS[k].name) + "</span></label>";
    }).join("");
    $("aNumbers").addEventListener("input", countNumbers);
    $("addForm").addEventListener("submit", function (e) { e.preventDefault(); save(); });
    $("aCopy").addEventListener("click", function () { copy($("aMsg").textContent).then(function () { toast("คัดลอกข้อความแล้ว วางในแชท LINE ของสาขาได้เลย"); }); });
    $("aAgain").addEventListener("click", function () { $("aDone").hidden = true; $("addForm").hidden = false; $("aNumbers").focus(); });
    $("recentRefresh").addEventListener("click", loadRecent);
    $("recent").addEventListener("click", function (e) {
      var d = e.target.closest("[data-del]"); if (!d) return;
      if (!confirm("ลบรอบนี้ทั้งรอบ (" + d.getAttribute("data-info") + ") ออกจากชีต?")) return;
      d.disabled = true;
      api("delete", { password: adminPw, round: d.getAttribute("data-del") }, true).then(function (res) {
        if (!res.ok) { d.disabled = false; toast(errText(res.error)); return; }
        toast("ลบรอบแล้ว"); loadRecent();
      });
    });
    $("linkBranch").addEventListener("change", renderLink);
    $("linkCopy").addEventListener("click", function () { copy($("linkOut").textContent).then(function () { toast("คัดลอกลิงก์แล้ว"); }); });
  }

  function login(pw, silent) {
    var btn = $("loginForm").querySelector("button[type=submit]"); btn.disabled = true; $("loginErr").hidden = true;
    api("login", { password: pw }, true).then(function (res) {
      btn.disabled = false;
      if (!res.ok) { sess("parcel.admin", null); if (!silent) { $("loginErr").textContent = errText(res.error); $("loginErr").hidden = false; } return; }
      adminPw = pw; sess("parcel.admin", pw);
      $("login").hidden = true; $("adminArea").hidden = false;
      loadAdminBranches(); loadRecent();
    });
  }

  function loadAdminBranches() {
    api("branches").then(function (res) {
      adminBranches = res.ok ? res.branches : [];
      var opts = '<option value="">— เลือกสาขา —</option>';
      [["chatory", "CHATORY"], ["torii", "TORii / TORii mini"]].forEach(function (g) {
        var items = adminBranches.filter(function (b) { return b.brand === g[0]; });
        if (!items.length) return;
        opts += '<optgroup label="' + g[1] + '">' + items.map(function (b) { return '<option value="' + esc(b.key) + '">' + esc(b.name) + "</option>"; }).join("") + "</optgroup>";
      });
      $("aBranch").innerHTML = opts;
      $("linkBranch").innerHTML = opts;
      renderLink();
    });
  }

  function branchLink(key) { return (CFG.PAGE_URL || location.origin + location.pathname) + "?b=" + encodeURIComponent(key); }
  function renderLink() { var k = $("linkBranch").value; $("linkOut").textContent = k ? branchLink(k) : "เลือกสาขาก่อน"; $("linkCopy").disabled = !k; }

  function parse(text) { var seen = {}; return String(text || "").split(/[\s,;]+/).map(function (s) { return s.toUpperCase().replace(/[^A-Z0-9-]/g, ""); }).filter(function (s) { if (s.length < 4 || seen[s]) return false; seen[s] = 1; return true; }); }
  function countNumbers() { var n = parse($("aNumbers").value).length; $("aCount").textContent = n ? "· " + n + " เลข (" + n + " กล่อง)" : ""; }

  function save() {
    var key = $("aBranch").value, picked = document.querySelector("input[name=carrier]:checked"), nums = parse($("aNumbers").value), err = $("aErr");
    err.hidden = true;
    var problem = !key ? "เลือกสาขาก่อน" : !picked ? errText("missing_carrier") : !nums.length ? errText("missing_numbers") : "";
    if (problem) { err.textContent = problem; err.hidden = false; return; }
    var btn = $("aSave"); btn.disabled = true; btn.textContent = "กำลังบันทึก…";
    store("parcel.carrier", picked.value);
    api("add", { password: adminPw, key: key, carrier: picked.value, numbers: nums.join("\n"), note: $("aNote").value.trim() }, true).then(function (res) {
      btn.disabled = false; btn.textContent = "บันทึกและแจ้งสาขา";
      if (!res.ok) { err.textContent = errText(res.error); err.hidden = false; return; }
      var r = res.round;
      $("aMsg").textContent = lineMessage(r);
      $("addForm").hidden = true; $("aDone").hidden = false;
      $("aNumbers").value = ""; $("aNote").value = ""; countNumbers();
      toast("บันทึก " + r.numbers.length + " เลขพัสดุแล้ว");
      loadRecent();
    });
  }

  function lineMessage(r) {
    var c = carrier(r.carrier);
    return ["แจ้งเลขพัสดุ ชาโทรี่", "สาขา: " + title(r) + " (" + r.key + ")", "ขนส่ง: " + c.name + " · " + r.numbers.length + " กล่อง"]
      .concat(r.numbers.map(function (n, i) { return (i + 1) + ") " + n; }))
      .concat(r.note ? ["หมายเหตุ: " + r.note] : [])
      .concat(["เช็คเลขพัสดุทั้งหมดของสาขา: " + branchLink(r.key)]).join("\n");
  }

  function loadRecent() {
    loading($("recent"));
    api("recent", { password: adminPw }, true).then(function (res) {
      if (!res.ok) { $("recent").innerHTML = '<p class="msg err">' + esc(errText(res.error)) + "</p>"; return; }
      res.rounds = recent(res.rounds);
      if (!res.rounds.length) { $("recent").innerHTML = '<p class="muted">ไม่มีรายการในช่วง ' + SHOW_DAYS + ' วันที่ผ่านมา</p>'; return; }
      $("recent").innerHTML = res.rounds.map(function (r) {
        var info = title(r) + " · " + r.numbers.length + " กล่อง";
        return '<div class="rec-item"><div class="t"><b>' + esc(title(r)) + " <code>" + esc(r.key) + "</code></b><small>" + esc(when(r.at) + " " + clock(r.at)) + " · " + esc(carrier(r.carrier).name) + " · " + r.numbers.length + " กล่อง</small><small><code>" + esc(r.numbers.join(", ")) + "</code></small></div>" +
          '<button class="btn btn-danger btn-sm" type="button" data-del="' + esc(r.round) + '" data-info="' + esc(info) + '">ลบรอบ</button></div>';
      }).join("");
    });
  }

  /* ---------- start ---------- */
  document.querySelectorAll("[data-line]").forEach(function (a) { if (CFG.LINE_URL) a.href = CFG.LINE_URL; });
  document.querySelectorAll("[data-line-id]").forEach(function (s) { if (CFG.LINE_ID) s.textContent = CFG.LINE_ID; });
  if (DEMO) $("demoNote").hidden = false;
  if (location.hash === "#admin" || qs.has("admin")) initAdmin(); else initBranch();
  window.addEventListener("hashchange", function () { location.reload(); });
})();
