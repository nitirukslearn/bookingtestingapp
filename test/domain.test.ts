/**
 * test/domain.test.ts — node:test ครอบคลุม acceptance criteria ของ Phase 1 (#1–#5)
 * deterministic ทั้งหมด: ส่ง id/now คงที่, ไม่พึ่ง wall clock
 */
import test from "node:test";
import assert from "node:assert/strict";

import {
  computeEnd,
  overlaps,
  isStylistFree,
  availableSlots,
  findFreeStylist,
  createAppointment,
  cancelAppointment,
  type Appointment,
  type Service,
  type Stylist,
} from "../src/domain.ts";

const SERVICES: Service[] = [
  { id: "wash", name: "สระผม", durationMin: 20, price: 150 },
  { id: "cut", name: "ตัดผม", durationMin: 30, price: 300 },
  { id: "color", name: "ทำสีผม", durationMin: 90, price: 1200 },
  { id: "perm", name: "ดัดผม", durationMin: 120, price: 1500 },
  { id: "treat", name: "ทรีตเมนต์", durationMin: 40, price: 600 },
  { id: "blow", name: "ไดร์ผม/จัดทรง", durationMin: 25, price: 250 },
];

const STYLISTS: Stylist[] = [
  { id: "aey", name: "ช่างเอ๋", specialty: "ทำสี" },
  { id: "nong", name: "ช่างน้อง", specialty: "ตัดสั้น" },
  { id: "mac", name: "ช่างแมค", specialty: "ดัด" },
];

function appt(over: Partial<Appointment> & { stylistId: string; start: string; end: string }): Appointment {
  return {
    id: over.id ?? "x",
    serviceIds: over.serviceIds ?? ["cut"],
    customerName: over.customerName ?? "ลูกค้า",
    customerPhone: over.customerPhone ?? "0800000000",
    status: over.status ?? "confirmed",
    createdAt: over.createdAt ?? "2026-06-01T00:00",
    note: over.note,
    stylistId: over.stylistId,
    start: over.start,
    end: over.end,
  };
}

/* ---------- #1, #2: computeEnd ---------- */
test("#1/#2 computeEnd: สระ20 + ตัด30 + ทำสี90 เริ่ม 13:00 → 15:20 (140 นาที)", () => {
  const end = computeEnd("2026-06-10T13:00", ["wash", "cut", "color"], SERVICES);
  assert.equal(end, "2026-06-10T15:20");
});

test("#1 computeEnd: บริการเดียว ตัด30 เริ่ม 10:00 → 10:30", () => {
  assert.equal(computeEnd("2026-06-10T10:00", ["cut"], SERVICES), "2026-06-10T10:30");
});

/* ---------- #1, #3: overlaps ---------- */
test("#1/#3 overlaps: ช่วงที่ทับกัน → true", () => {
  // 13:00–14:00 vs 13:30–14:30
  assert.equal(
    overlaps("2026-06-10T13:00", "2026-06-10T14:00", "2026-06-10T13:30", "2026-06-10T14:30"),
    true,
  );
});

test("#1/#3 overlaps: ชนขอบพอดี 16:00 ต่อ 16:00 → false", () => {
  // a จบ 16:00, b เริ่ม 16:00
  assert.equal(
    overlaps("2026-06-10T15:00", "2026-06-10T16:00", "2026-06-10T16:00", "2026-06-10T17:00"),
    false,
  );
});

test("#1/#3 overlaps: ช่วงแยกกันสนิท → false", () => {
  assert.equal(
    overlaps("2026-06-10T10:00", "2026-06-10T11:00", "2026-06-10T14:00", "2026-06-10T15:00"),
    false,
  );
});

/* ---------- #3: isStylistFree / createAppointment ---------- */
test("#3 isStylistFree: ช่างคนเดิมช่วงทับ → ไม่ว่าง", () => {
  const existing = [appt({ id: "a1", stylistId: "aey", start: "2026-06-10T13:00", end: "2026-06-10T14:00" })];
  assert.equal(isStylistFree(existing, "aey", "2026-06-10T13:30", "2026-06-10T14:30"), false);
});

test("#3 isStylistFree: ช่างคนละคนเวลาเดียวกัน → ว่าง", () => {
  const existing = [appt({ id: "a1", stylistId: "aey", start: "2026-06-10T13:00", end: "2026-06-10T14:00" })];
  assert.equal(isStylistFree(existing, "nong", "2026-06-10T13:00", "2026-06-10T14:00"), true);
});

test("#3 isStylistFree: ชนขอบพอดีช่างคนเดิม → ว่าง", () => {
  const existing = [appt({ id: "a1", stylistId: "aey", start: "2026-06-10T13:00", end: "2026-06-10T14:00" })];
  assert.equal(isStylistFree(existing, "aey", "2026-06-10T14:00", "2026-06-10T15:00"), true);
});

test("#3 createAppointment: ช่างคนเดิมทับเวลา → ถูกปฏิเสธ พร้อมเหตุผลภาษาไทย", () => {
  const existing = [appt({ id: "a1", stylistId: "aey", serviceIds: ["color"], start: "2026-06-10T13:00", end: "2026-06-10T14:30" })];
  const res = createAppointment(
    existing,
    {
      id: "new1",
      now: "2026-06-09T09:00",
      stylistId: "aey",
      serviceIds: ["cut"], // 30 นาที → 13:30–14:00 ทับ
      start: "2026-06-10T13:30",
      customerName: "คุณเอ",
      customerPhone: "0811111111",
    },
    SERVICES,
  );
  assert.equal(res.ok, false);
  if (!res.ok) assert.match(res.reason, /ไม่ว่าง|ทับ/);
});

test("#3 createAppointment: ช่างคนละคนเวลาเดียวกัน → สำเร็จ", () => {
  const existing = [appt({ id: "a1", stylistId: "aey", serviceIds: ["color"], start: "2026-06-10T13:00", end: "2026-06-10T14:30" })];
  const res = createAppointment(
    existing,
    {
      id: "new2",
      now: "2026-06-09T09:00",
      stylistId: "nong",
      serviceIds: ["cut"],
      start: "2026-06-10T13:00",
      customerName: "คุณบี",
      customerPhone: "0822222222",
    },
    SERVICES,
  );
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.appointment.status, "confirmed");
    assert.equal(res.appointment.end, "2026-06-10T13:30");
    assert.equal(res.appointment.id, "new2");
    assert.equal(res.appointment.createdAt, "2026-06-09T09:00");
  }
});

test("#3 createAppointment: ชนขอบพอดีช่างคนเดิม → สำเร็จ", () => {
  const existing = [appt({ id: "a1", stylistId: "aey", serviceIds: ["color"], start: "2026-06-10T13:00", end: "2026-06-10T14:30" })];
  const res = createAppointment(
    existing,
    {
      id: "new3",
      now: "2026-06-09T09:00",
      stylistId: "aey",
      serviceIds: ["cut"], // 14:30–15:00 ต่อพอดี
      start: "2026-06-10T14:30",
      customerName: "คุณซี",
      customerPhone: "0833333333",
    },
    SERVICES,
  );
  assert.equal(res.ok, true);
});

test("#3 createAppointment: end ถูกคำนวณเสมอ ไม่สนค่า end จาก client", () => {
  const res = createAppointment(
    [],
    {
      id: "n",
      now: "2026-06-09T09:00",
      stylistId: "aey",
      serviceIds: ["wash", "cut", "color"],
      start: "2026-06-10T13:00",
      customerName: "คุณดี",
      customerPhone: "0844444444",
      // ไม่มี field end ใน input เลย — โดเมนคำนวณเอง
    } as never,
    SERVICES,
  );
  assert.equal(res.ok, true);
  if (res.ok) assert.equal(res.appointment.end, "2026-06-10T15:20");
});

/* ---------- #6-ready: นัดที่ยกเลิกไม่ block ---------- */
test("#6 cancelled appt ไม่ block การจองทับ", () => {
  const existing = [
    appt({ id: "a1", stylistId: "aey", status: "cancelled", start: "2026-06-10T13:00", end: "2026-06-10T14:30" }),
  ];
  assert.equal(isStylistFree(existing, "aey", "2026-06-10T13:30", "2026-06-10T14:00"), true);
  const res = createAppointment(
    existing,
    {
      id: "new",
      now: "2026-06-09T09:00",
      stylistId: "aey",
      serviceIds: ["cut"],
      start: "2026-06-10T13:30",
      customerName: "คุณอี",
      customerPhone: "0855555555",
    },
    SERVICES,
  );
  assert.equal(res.ok, true);
});

test("#6 cancelAppointment: soft-delete เปลี่ยน status เป็น cancelled แต่ข้อมูลยังอยู่", () => {
  const list = [appt({ id: "a1", stylistId: "aey", start: "2026-06-10T13:00", end: "2026-06-10T14:00" })];
  assert.equal(cancelAppointment(list, "a1"), true);
  assert.equal(list.length, 1);
  assert.equal(list[0].status, "cancelled");
  assert.equal(cancelAppointment(list, "ไม่มีจริง"), false);
});

/* ---------- #4: availableSlots ---------- */
test("#4 availableSlots: นัด confirmed ตัดช่องเริ่มที่ทับของช่างคนนั้น", () => {
  // ช่างเอ๋ มีนัด 13:00–14:00; บริการใหม่ 30 นาที
  const existing = [appt({ id: "a1", stylistId: "aey", start: "2026-06-10T13:00", end: "2026-06-10T14:00" })];
  const slots = availableSlots(existing, "aey", "2026-06-10", 30);
  // ช่องที่ window 30 นาทีทับ 13:00–14:00 คือ 13:00 (13:00–13:30) และ 13:30 (13:30–14:00) ต้องหายไป
  assert.ok(!slots.includes("2026-06-10T13:00"));
  assert.ok(!slots.includes("2026-06-10T13:30"));
  // 12:30–13:00 ชนขอบพอดี (ไม่ทับ) → จองได้
  assert.ok(slots.includes("2026-06-10T12:30"));
  // 14:00 ต่อพอดี → จองได้
  assert.ok(slots.includes("2026-06-10T14:00"));
  // 12:00–12:30 ไม่ทับ → จองได้
  assert.ok(slots.includes("2026-06-10T12:00"));
});

test("#4 availableSlots: ช่างคนละคนยังมีช่องเวลาเดิมครบ", () => {
  const existing = [appt({ id: "a1", stylistId: "aey", start: "2026-06-10T13:00", end: "2026-06-10T14:00" })];
  const slots = availableSlots(existing, "nong", "2026-06-10", 30);
  assert.ok(slots.includes("2026-06-10T13:00"));
  assert.ok(slots.includes("2026-06-10T13:30"));
});

test("#4 availableSlots: ช่องเวลาห้ามทำให้ window เลยเวลาปิด 20:00", () => {
  const slots = availableSlots([], "aey", "2026-06-10", 90); // 90 นาที
  // เริ่ม 18:30 → จบ 20:00 พอดี (ได้), เริ่ม 19:00 → จบ 20:30 (เกิน, ตัดทิ้ง)
  assert.ok(slots.includes("2026-06-10T18:30"));
  assert.ok(!slots.includes("2026-06-10T19:00"));
  assert.ok(!slots.includes("2026-06-10T19:30"));
  // ช่องสุดท้ายที่ได้ ต้องไม่เกิน 18:30
  const last = slots[slots.length - 1];
  assert.equal(last, "2026-06-10T18:30");
});

test("#4 availableSlots: เริ่มต้นที่ 10:00 และเดินทีละ 30 นาที", () => {
  const slots = availableSlots([], "aey", "2026-06-10", 30);
  assert.equal(slots[0], "2026-06-10T10:00");
  assert.equal(slots[1], "2026-06-10T10:30");
  assert.equal(slots[2], "2026-06-10T11:00");
});

/* ---------- #9-ready: findFreeStylist ---------- */
test("#9 findFreeStylist: คืนช่างคนแรกที่ว่าง", () => {
  const existing = [appt({ id: "a1", stylistId: "aey", start: "2026-06-10T13:00", end: "2026-06-10T14:00" })];
  const free = findFreeStylist(existing, STYLISTS, "2026-06-10T13:00", "2026-06-10T14:00");
  assert.ok(free);
  assert.equal(free?.id, "nong"); // aey ไม่ว่าง → คนถัดไป
});

test("#9 findFreeStylist: ทุกช่างไม่ว่าง → null", () => {
  const existing = STYLISTS.map((s, i) =>
    appt({ id: "a" + i, stylistId: s.id, start: "2026-06-10T13:00", end: "2026-06-10T14:00" }),
  );
  const free = findFreeStylist(existing, STYLISTS, "2026-06-10T13:00", "2026-06-10T14:00");
  assert.equal(free, null);
});

/* ---------- #5: ยืนยัน + ข้อมูลลูกค้า ---------- */
test("#5 createAppointment: หมายเหตุไม่บังคับ — ไม่ใส่ note ก็สำเร็จ", () => {
  const res = createAppointment(
    [],
    {
      id: "n5",
      now: "2026-06-09T09:00",
      stylistId: "aey",
      serviceIds: ["cut"],
      start: "2026-06-10T10:00",
      customerName: "คุณมายด์",
      customerPhone: "0866666666",
    },
    SERVICES,
  );
  assert.equal(res.ok, true);
  if (res.ok) assert.equal(res.appointment.note, undefined);
});

test("#5 createAppointment: ขาดชื่อ/เบอร์ → ปฏิเสธพร้อมเหตุผล", () => {
  const noName = createAppointment(
    [],
    { id: "x", now: "t", stylistId: "aey", serviceIds: ["cut"], start: "2026-06-10T10:00", customerName: "  ", customerPhone: "0800000000" },
    SERVICES,
  );
  assert.equal(noName.ok, false);
  const noPhone = createAppointment(
    [],
    { id: "x", now: "t", stylistId: "aey", serviceIds: ["cut"], start: "2026-06-10T10:00", customerName: "คุณเอ", customerPhone: "" },
    SERVICES,
  );
  assert.equal(noPhone.ok, false);
});
