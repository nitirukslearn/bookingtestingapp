/**
 * src/domain.ts — แกน domain ล้วน (pure) ของระบบนัดหมายร้านเสริมสวย Bloom
 *
 * กฎเหล็ก: ไฟล์นี้ต้อง PURE เสมอ
 *   - ห้ามเรียก fs / http
 *   - ห้ามเรียก Date.now() / Math.random() ในฟังก์ชัน domain
 *   - id / createdAt / now ถูก inject เข้ามาจากชั้น server เพื่อให้ test เป็น deterministic
 *
 * อภิธานศัพท์ (CONTEXT.md): นัดหมาย (Appointment) / ช่าง (Stylist) / บริการ (Service) / ลูกค้า (customer)
 */

export type Status = "confirmed" | "cancelled";

export type Service = {
  id: string;
  name: string;
  durationMin: number;
  price: number;
};

export type Stylist = {
  id: string;
  name: string;
  specialty: string;
};

export type Appointment = {
  id: string;
  stylistId: string;
  serviceIds: string[];
  start: string; // ISO-8601 local "YYYY-MM-DDTHH:mm"
  end: string; // COMPUTED — ไม่รับจาก client เด็ดขาด
  customerName: string;
  customerPhone: string;
  note?: string;
  status: Status;
  createdAt: string;
};

/** เปิด 10:00–20:00, ช่องเวลาเริ่มทุก 30 นาที */
export const OPEN_HOUR = 10;
export const CLOSE_HOUR = 20;
export const SLOT_STEP_MIN = 30;

/* ============================================================
   ตัวช่วยเวลา (local ISO "YYYY-MM-DDTHH:mm")
   ============================================================ */

/**
 * แปลง local ISO -> นาทีรวมแบบ absolute (เทียบกัน/ข้ามวันได้)
 * ใช้ Date เป็นเครื่องคิดเลขปฏิทินเท่านั้น (ไม่อ่านเวลาปัจจุบัน → ยัง pure)
 * ให้สอดคล้องกับ addMinutes ที่ใช้ Date เช่นกัน เพื่อให้การเทียบ overlaps แม่นยำ
 */
export function isoToMinutes(iso: string): number {
  const [datePart, timePart] = iso.split("T");
  const [y, m, d] = datePart.split("-").map(Number);
  const [hh, mm] = (timePart ?? "00:00").split(":").map(Number);
  const dt = new Date(y, m - 1, d, hh, mm, 0, 0);
  return Math.round(dt.getTime() / 60000);
}

/** บวกนาทีเข้ากับ local ISO แล้วคืน local ISO ใหม่ (คำนวณ end) */
export function addMinutes(iso: string, mins: number): string {
  const [datePart, timePart] = iso.split("T");
  const [y, m, d] = datePart.split("-").map(Number);
  const [hh, mm] = (timePart ?? "00:00").split(":").map(Number);
  // ใช้ Date เป็นเครื่องคิดเลขปฏิทินเท่านั้น (ไม่ได้อ่านเวลาปัจจุบัน → ยัง pure)
  const base = new Date(y, m - 1, d, hh, mm, 0, 0);
  const out = new Date(base.getTime() + mins * 60000);
  const yy = out.getFullYear();
  const MM = String(out.getMonth() + 1).padStart(2, "0");
  const dd = String(out.getDate()).padStart(2, "0");
  const HH = String(out.getHours()).padStart(2, "0");
  const mi = String(out.getMinutes()).padStart(2, "0");
  return `${yy}-${MM}-${dd}T${HH}:${mi}`;
}

/** นาทีในวัน (ตั้งแต่ 00:00) ของส่วนเวลาใน ISO */
function minutesOfDay(iso: string): number {
  const timePart = iso.split("T")[1] ?? "00:00";
  const [hh, mm] = timePart.split(":").map(Number);
  return hh * 60 + mm;
}

/** ผลรวมระยะเวลาบริการ (นาที) */
export function totalDuration(serviceIds: string[], services: Service[]): number {
  return serviceIds.reduce((sum, id) => {
    const s = services.find((x) => x.id === id);
    return sum + (s ? s.durationMin : 0);
  }, 0);
}

/** ผลรวมราคา */
export function totalPrice(serviceIds: string[], services: Service[]): number {
  return serviceIds.reduce((sum, id) => {
    const s = services.find((x) => x.id === id);
    return sum + (s ? s.price : 0);
  }, 0);
}

/* ============================================================
   ฟังก์ชัน domain (test seam) — ตั้งชื่อตรงตาม spec
   ============================================================ */

/**
 * computeEnd — เวลาจบ = เวลาเริ่ม + ผลรวมระยะเวลาบริการ (#1, #2, #5)
 * เป็นค่าคำนวณเสมอ ไม่รับจากผู้ใช้
 */
export function computeEnd(start: string, serviceIds: string[], services: Service[]): string {
  return addMinutes(start, totalDuration(serviceIds, services));
}

/**
 * overlaps — กฎทับเวลา: aStart < bEnd && aEnd > bStart (#1, #3)
 * นัดที่ชนขอบพอดี (เช่น 16:00 ต่อ 16:00) ไม่ถือว่าทับ
 */
export function overlaps(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  const aS = isoToMinutes(aStart);
  const aE = isoToMinutes(aEnd);
  const bS = isoToMinutes(bStart);
  const bE = isoToMinutes(bEnd);
  return aS < bE && aE > bS;
}

/**
 * isStylistFree — ช่างคนนี้ว่างตลอด [start, end) ไหม? (#3)
 * นับเฉพาะนัด confirmed; นัด cancelled ถูกข้าม (#6-ready)
 */
export function isStylistFree(
  appointments: Appointment[],
  stylistId: string,
  start: string,
  end: string,
): boolean {
  return !appointments.some(
    (a) =>
      a.stylistId === stylistId &&
      a.status === "confirmed" &&
      overlaps(start, end, a.start, a.end),
  );
}

/**
 * availableSlots — คืนเวลาเริ่มที่จองได้ของช่างคนนั้นในวันนั้น (#4)
 * - เคารพเวลาทำการ 10:00–20:00
 * - ช่องเวลาเริ่มทุก 30 นาที
 * - ตัดช่องที่ window [start, start+duration) ทับนัด confirmed ของช่าง
 * - ตัดช่องที่จบเลยเวลาปิดร้าน
 */
export function availableSlots(
  appointments: Appointment[],
  stylistId: string,
  dateISO: string,
  totalDurationMin: number,
  opts?: { openHour?: number; closeHour?: number; stepMin?: number },
): string[] {
  const openHour = opts?.openHour ?? OPEN_HOUR;
  const closeHour = opts?.closeHour ?? CLOSE_HOUR;
  const stepMin = opts?.stepMin ?? SLOT_STEP_MIN;
  const closeMin = closeHour * 60;

  const out: string[] = [];
  for (let t = openHour * 60; t < closeMin; t += stepMin) {
    const hh = String(Math.floor(t / 60)).padStart(2, "0");
    const mm = String(t % 60).padStart(2, "0");
    const start = `${dateISO}T${hh}:${mm}`;
    const end = addMinutes(start, totalDurationMin);

    // ต้องจบภายในเวลาปิดร้าน — ใช้เวลาในวันของ end เพื่อกันล้นข้ามวัน
    const endMinOfDay = minutesOfDay(end);
    const fitsHours = end.split("T")[0] === dateISO && endMinOfDay <= closeMin;
    if (!fitsHours) continue;

    if (isStylistFree(appointments, stylistId, start, end)) {
      out.push(start);
    }
  }
  return out;
}

/**
 * findFreeStylist — คืน "ช่างคนแรก" ที่ว่างตลอดช่วง [start, end) (#9-ready)
 * คืน null ถ้าไม่มีช่างว่างเลย
 */
export function findFreeStylist(
  appointments: Appointment[],
  stylists: Stylist[],
  start: string,
  end: string,
): Stylist | null {
  return stylists.find((st) => isStylistFree(appointments, st.id, start, end)) ?? null;
}

export type CreateInput = {
  id: string; // inject จาก server (deterministic ใน test)
  now: string; // createdAt — inject จาก server
  stylistId: string;
  serviceIds: string[];
  start: string;
  customerName: string;
  customerPhone: string;
  note?: string;
};

export type CreateResult =
  | { ok: true; appointment: Appointment }
  | { ok: false; reason: string };

/**
 * createAppointment — สร้างนัด (#1, #3, #5)
 * - คำนวณ end เสมอ (ไม่รับจาก input)
 * - บังคับ isStylistFree → ถ้าทับ ปฏิเสธพร้อมเหตุผลภาษาไทย
 * - status = "confirmed"
 * - id / createdAt มาจาก input (server inject) เพื่อ test deterministic
 */
export function createAppointment(
  appointments: Appointment[],
  input: CreateInput,
  services: Service[],
): CreateResult {
  const name = (input.customerName ?? "").trim();
  const phone = (input.customerPhone ?? "").trim();

  if (!input.stylistId) return { ok: false, reason: "ยังไม่ได้เลือกช่าง" };
  if (!input.serviceIds || input.serviceIds.length === 0)
    return { ok: false, reason: "ยังไม่ได้เลือกบริการ" };
  if (!input.start) return { ok: false, reason: "ยังไม่ได้เลือกเวลา" };
  if (!name) return { ok: false, reason: "กรุณากรอกชื่อลูกค้า" };
  if (!phone) return { ok: false, reason: "กรุณากรอกเบอร์โทรศัพท์" };

  // ทุก serviceId ต้องมีจริงในแคตตาล็อก
  const unknown = input.serviceIds.find((id) => !services.some((s) => s.id === id));
  if (unknown) return { ok: false, reason: `ไม่พบบริการรหัส ${unknown}` };

  const end = computeEnd(input.start, input.serviceIds, services);

  if (!isStylistFree(appointments, input.stylistId, input.start, end)) {
    return {
      ok: false,
      reason: "ช่างไม่ว่างในช่วงเวลานี้ (มีนัดทับ) กรุณาเลือกเวลาอื่น",
    };
  }

  const appointment: Appointment = {
    id: input.id,
    stylistId: input.stylistId,
    serviceIds: [...input.serviceIds],
    start: input.start,
    end,
    customerName: name,
    customerPhone: phone,
    note: input.note && input.note.trim() ? input.note.trim() : undefined,
    status: "confirmed",
    createdAt: input.now,
  };

  return { ok: true, appointment };
}

/**
 * cancelAppointment — soft-delete: เปลี่ยน status เป็น "cancelled" (#6)
 * mutate array ที่ส่งเข้ามา; คืน true ถ้าเจอและยกเลิกได้
 */
export function cancelAppointment(appointments: Appointment[], id: string): boolean {
  const a = appointments.find((x) => x.id === id);
  if (!a) return false;
  a.status = "cancelled";
  return true;
}
