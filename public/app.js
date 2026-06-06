"use strict";
/* ============================================================
   Bloom — ฝั่งลูกค้า (vanilla JS) คุยกับ JSON API จริง
   flow 4 ขั้น: บริการ → ช่าง → วัน/เวลา → ยืนยัน → สำเร็จ
   ============================================================ */

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

const DAYS_TH = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];
const MON_TH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

const fmtMoney = (n) => "฿" + Number(n).toLocaleString("th-TH");
function fmtDur(m) {
  if (m < 60) return `${m} นาที`;
  const h = Math.floor(m / 60), mm = m % 60;
  return mm ? `${h} ชม. ${mm} น.` : `${h} ชม.`;
}
function ymd(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function isoTime(iso) { return iso.split("T")[1]; }
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/* ---------- state ---------- */
let CATALOG = { services: [], stylists: [] };
const flow = {
  step: 1,
  services: [],     // serviceIds
  stylist: null,    // stylistId
  date: null,       // YYYY-MM-DD
  dateLabel: null,
  startISO: null,   // YYYY-MM-DDTHH:mm
  time: null,       // HH:mm
};

const svc = (id) => CATALOG.services.find((x) => x.id === id);
const totalPrice = () => flow.services.reduce((s, id) => s + (svc(id)?.price ?? 0), 0);
const totalDur = () => flow.services.reduce((s, id) => s + (svc(id)?.durationMin ?? 0), 0);

/* ---------- API ---------- */
async function api(path, opts) {
  const res = await fetch(path, opts);
  let body = null;
  try { body = await res.json(); } catch { /* ignore */ }
  return { ok: res.ok, status: res.status, body };
}

/* ============================================================
   RENDER
   ============================================================ */
function renderServices() {
  $("#serviceList").innerHTML = CATALOG.services.map((s) => {
    const sel = flow.services.includes(s.id);
    return `<div class="card ${sel ? "sel" : ""}" data-svc="${s.id}">
      <div class="ico">${s.icon || "✂️"}</div>
      <div class="body"><div class="n">${esc(s.name)}</div>
        <div class="meta">⏱ ${fmtDur(s.durationMin)}</div></div>
      <div class="price">${fmtMoney(s.price)}</div>
      <div class="check"><span>✓</span></div>
    </div>`;
  }).join("");
}

function renderStylists() {
  $("#stylistList").innerHTML = CATALOG.stylists.map((s) => {
    const sel = flow.stylist === s.id;
    return `<div class="card ${sel ? "sel" : ""}" data-stylist="${s.id}">
      <div class="ico">${s.icon || "👤"}</div>
      <div class="body"><div class="n">${esc(s.name)}</div>
        <div class="meta">${esc(s.specialty || "")}</div></div>
      <div class="check"><span>✓</span></div>
    </div>`;
  }).join("");
}

function renderDates() {
  const base = new Date(); base.setHours(0, 0, 0, 0);
  let html = "";
  for (let i = 0; i < 14; i++) {
    const d = new Date(base); d.setDate(base.getDate() + i);
    const key = ymd(d);
    const sel = flow.date === key;
    const dow = DAYS_TH[d.getDay()];
    const label = `${dow} ${d.getDate()} ${MON_TH[d.getMonth()]}`;
    html += `<div class="pill ${sel ? "sel" : ""}" data-date="${key}" data-label="${esc(label)}">
      <div class="d">${dow}${i === 0 ? " (วันนี้)" : ""}</div>
      <div class="n">${d.getDate()}</div>
      <div class="m">${MON_TH[d.getMonth()]}</div>
    </div>`;
  }
  $("#dateList").innerHTML = html;
}

async function renderSlots() {
  const box = $("#slotList");
  if (!flow.date || !flow.stylist || !flow.services.length) {
    box.innerHTML = `<div class="empty-note">เลือกบริการ ช่าง และวันก่อน</div>`;
    return;
  }
  box.innerHTML = `<div class="empty-note">กำลังโหลดช่วงเวลาที่ว่าง…</div>`;
  const q = new URLSearchParams({ stylistId: flow.stylist, date: flow.date, durationMin: String(totalDur()) });
  const { ok, body } = await api(`/api/availability?${q.toString()}`);
  if (!ok || !body || !Array.isArray(body.slots)) {
    box.innerHTML = `<div class="empty-note">โหลดช่วงเวลาไม่สำเร็จ ลองใหม่อีกครั้ง</div>`;
    return;
  }
  if (body.slots.length === 0) {
    box.innerHTML = `<div class="empty-note">ไม่มีช่วงเวลาว่างในวันนี้สำหรับบริการที่เลือก ลองเลือกวันอื่นหรือช่างคนอื่น</div>`;
    return;
  }
  box.innerHTML = body.slots.map((startISO) => {
    const label = isoTime(startISO);
    const sel = flow.startISO === startISO;
    return `<div class="slot ${sel ? "sel" : ""}" data-slot="${startISO}" data-label="${label}">${label}</div>`;
  }).join("");
}

function computeEndLabel() {
  if (!flow.startISO) return null;
  const [h, m] = isoTime(flow.startISO).split(":").map(Number);
  const total = h * 60 + m + totalDur();
  return `${String(Math.floor(total / 60) % 24).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function renderSummary(el) {
  const st = CATALOG.stylists.find((x) => x.id === flow.stylist) || { name: "-" };
  const svcRows = flow.services.map((id) => {
    const s = svc(id);
    return `<div class="row"><span class="k">${esc(s.name)}</span><span class="v">${fmtMoney(s.price)}</span></div>`;
  }).join("");
  const endHM = computeEndLabel();
  const timeStr = flow.time ? `${flow.time}${endHM ? " – " + endHM + " น." : ""}` : "-";
  el.innerHTML = `
    ${svcRows}
    <div class="div"></div>
    <div class="row"><span class="k">ช่าง</span><span class="v">${esc(st.name)}</span></div>
    <div class="row"><span class="k">วันที่</span><span class="v">${esc(flow.dateLabel || "-")}</span></div>
    <div class="row"><span class="k">เวลา</span><span class="v">${esc(timeStr)}</span></div>
    <div class="row"><span class="k">ระยะเวลารวม</span><span class="v">${fmtDur(totalDur())}</span></div>
    <div class="div"></div>
    <div class="row total"><span class="k">ยอดรวม</span><span class="v">${fmtMoney(totalPrice())}</span></div>`;
}

/* ============================================================
   INTERACTION
   ============================================================ */
function onToggleService(id) {
  const i = flow.services.indexOf(id);
  if (i >= 0) flow.services.splice(i, 1); else flow.services.push(id);
  // เปลี่ยนบริการ → ระยะเวลารวมเปลี่ยน → ช่องเวลาเดิมอาจไม่ว่าง
  flow.time = null; flow.startISO = null;
  renderServices(); updateFoot();
}
function onPickStylist(id) {
  flow.stylist = id; flow.time = null; flow.startISO = null;
  renderStylists(); updateFoot();
}
function onPickDate(key, label) {
  flow.date = key; flow.dateLabel = label; flow.time = null; flow.startISO = null;
  renderDates(); renderSlots(); updateFoot();
}
function onPickSlot(startISO, label) {
  flow.startISO = startISO; flow.time = label; renderSlots(); updateFoot();
}

// event delegation
document.addEventListener("click", (e) => {
  const svcEl = e.target.closest("[data-svc]");
  if (svcEl) return onToggleService(svcEl.dataset.svc);
  const stEl = e.target.closest("[data-stylist]");
  if (stEl) return onPickStylist(stEl.dataset.stylist);
  const dEl = e.target.closest("[data-date]");
  if (dEl) return onPickDate(dEl.dataset.date, dEl.dataset.label);
  const slEl = e.target.closest("[data-slot]");
  if (slEl) return onPickSlot(slEl.dataset.slot, slEl.dataset.label);
});

/* ---------- footbar + navigation ---------- */
function canProceed() {
  if (flow.step === 1) return flow.services.length > 0;
  if (flow.step === 2) return !!flow.stylist;
  if (flow.step === 3) return !!flow.date && !!flow.startISO;
  if (flow.step === 4) return $("#custName").value.trim() && $("#custPhone").value.trim();
  return true;
}
function updateFoot() {
  const labels = {
    1: flow.services.length ? `${flow.services.length} บริการ` : "ยังไม่ได้เลือกบริการ",
    2: "เลือกช่างที่ต้องการ",
    3: "เลือกวันและเวลา",
    4: "พร้อมยืนยัน",
  };
  $("#footLabel").textContent = labels[flow.step] || "";
  $("#footTotal").innerHTML = `${fmtMoney(totalPrice())} <small>${flow.services.length ? "• " + fmtDur(totalDur()) : ""}</small>`;
  $("#nextBtn").disabled = !canProceed();
  $("#nextBtn").textContent = flow.step === 4 ? "ยืนยันนัดหมาย" : "ถัดไป";
  $("#backBtn").style.display = flow.step > 1 && flow.step < 5 ? "block" : "none";
  $$(".seg").forEach((seg) => seg.classList.toggle("on", Number(seg.dataset.seg) <= Math.min(flow.step, 4)));
  const stepLabels = { 1: "เลือกบริการ", 2: "เลือกช่าง", 3: "เลือกวัน/เวลา", 4: "ยืนยัน" };
  if (flow.step < 5) $("#stepLabel").textContent = `ขั้นที่ ${flow.step} จาก 4 • ${stepLabels[flow.step]}`;
}
function showStep(step) {
  flow.step = step;
  $$(".screen").forEach((s) => s.classList.remove("active"));
  $("#s" + step).classList.add("active");
  $("main").scrollTop = 0;
  $("#rejectBox").innerHTML = "";
  if (step === 3) { renderDates(); renderSlots(); }
  if (step === 4) renderSummary($("#summary"));
  $("#footbar").style.display = step === 5 ? "none" : "flex";
  updateFoot();
}

async function attemptConfirm() {
  $("#nextBtn").disabled = true;
  const payload = {
    stylistId: flow.stylist,
    serviceIds: flow.services,
    start: flow.startISO,
    customerName: $("#custName").value,
    customerPhone: $("#custPhone").value,
    note: $("#custNote").value || undefined,
  };
  const { ok, status, body } = await api("/api/appointments", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!ok) {
    // 409 = ทับเวลา, 400 = ข้อมูลไม่ครบ
    const reason = (body && body.reason) || "เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง";
    $("#rejectBox").innerHTML = `<div class="reject">⛔ ${esc(reason)}</div>`;
    if (status === 409) {
      // ช่องเวลานี้เพิ่งถูกจอง → ให้กลับไปเลือกเวลาใหม่
      flow.time = null; flow.startISO = null;
    }
    updateFoot();
    return;
  }

  const appt = body.appointment;
  renderSummary($("#summaryDone"));
  $("#bookingCode").innerHTML = `รหัสนัดหมาย: <b>${esc(appt.id)}</b>`;
  showStep(5);
}

function resetFlow() {
  flow.step = 1; flow.services = []; flow.stylist = null;
  flow.date = null; flow.dateLabel = null; flow.time = null; flow.startISO = null;
  $("#custName").value = ""; $("#custPhone").value = ""; $("#custNote").value = "";
  renderServices(); renderStylists();
  showStep(1);
}

$("#nextBtn").onclick = () => {
  if (!canProceed()) return;
  if (flow.step < 4) showStep(flow.step + 1);
  else attemptConfirm();
};
$("#backBtn").onclick = () => { if (flow.step > 1) showStep(flow.step - 1); };
$("#newBookingBtn").onclick = () => resetFlow();
["custName", "custPhone"].forEach((id) => $("#" + id).addEventListener("input", updateFoot));

/* ============================================================
   INIT
   ============================================================ */
(async function init() {
  const { ok, body } = await api("/api/catalog");
  if (ok && body) CATALOG = body;
  renderServices();
  renderStylists();
  updateFoot();
})();
