# ร้านเสริมสวย Bloom — ระบบนัดหมาย (Phase 1)

เว็บแอปจองนัดหมายร้านเสริมสวย/ตัดผม (Thai hair-salon appointment booking).
ลูกค้าเลือก **บริการ → ช่าง → วัน/เวลา → ยืนยัน** แล้วได้รหัสนัดหมาย โดยกฎกันเวลาทับต่อช่างทำงานจริง

อภิธานศัพท์ตาม `CONTEXT.md`: **นัดหมาย** (appointment) / **ช่าง** (stylist) / **บริการ** (service) / **ลูกค้า** (customer).

## ปรัชญา / ข้อจำกัด

- **TypeScript รันตรงด้วย Node v24** (native type-stripping) — ไม่มี build step, ไม่ transpile. ไฟล์เป็น `.ts` รันด้วย `node src/server.ts`.
- **ไม่มี dependency ภายนอกเลย** ทั้ง runtime และ test — ใช้แต่ Node built-ins (`node:http`, `node:fs`, `node:path`, `node:test`, `node:assert`, `node:crypto`).
- ข้อมูลเก็บเป็น JSON ที่ `data/bookings.json` (สร้างโฟลเดอร์ให้อัตโนมัติ; ถ้าไฟล์ไม่มี โหลดได้ `[]`).

## วิธีรัน

ต้องใช้ **Node v24+**

```bash
npm start          # = node src/server.ts  → http://localhost:3000
```

ตั้งพอร์ตเองได้ด้วย env `PORT` เช่น `PORT=8080 npm start`

## วิธีทดสอบ

```bash
npm test           # = node --test  (ใช้ test runner ในตัวของ Node)
```

ทุก test เป็น deterministic (ส่ง `id`/`now` คงที่เข้า domain ไม่พึ่งนาฬิกาจริง)

## โครงสร้าง

```
src/domain.ts      # โดเมนล้วน (pure) + types — แกนที่ถูกทดสอบหนัก ไม่มี fs/http/Date.now
src/store.ts       # โหลด/บันทึก JSON ที่ data/bookings.json
src/catalog.ts     # seed ช่าง + บริการ
src/server.ts      # node:http: JSON API + เสิร์ฟไฟล์ static จาก public/
public/index.html  # UI 4 ขั้น (ภาษาไทย, ธีม rose/Prompt)
public/app.js      # vanilla JS คุยกับ API
test/domain.test.ts
```

## โมเดลข้อมูล

```ts
type Status = "confirmed" | "cancelled";
type Service = { id; name; durationMin; price };
type Stylist = { id; name; specialty };
type Appointment = {
  id; stylistId; serviceIds[];
  start;          // ISO local "YYYY-MM-DDTHH:mm"
  end;            // คำนวณเสมอ = start + Σ durationMin (ไม่รับจาก client)
  customerName; customerPhone; note?;
  status; createdAt;
};
```

เวลาทำการ 10:00–20:00, ช่องเวลาเริ่มทุก 30 นาที.

### ฟังก์ชันโดเมน (test seam)

- `computeEnd(start, serviceIds, services)` — เวลาจบ = เริ่ม + ผลรวมระยะเวลา
- `overlaps(aStart, aEnd, bStart, bEnd)` — `aStart < bEnd && aEnd > bStart`; ชนขอบ = ไม่ทับ
- `isStylistFree(appointments, stylistId, start, end)` — นับเฉพาะนัด `confirmed`; นัด `cancelled` ถูกข้าม
- `availableSlots(appointments, stylistId, dateISO, totalDurationMin, opts?)` — ช่องเวลาเริ่มที่จองได้
- `findFreeStylist(appointments, stylists, start, end)` — ช่างคนแรกที่ว่างทั้งช่วง หรือ `null`
- `createAppointment(appointments, input, services)` — คำนวณ end, บังคับ `isStylistFree`, `id`/`createdAt` inject จาก server
- `cancelAppointment(appointments, id)` — soft-delete เปลี่ยน status เป็น `cancelled`

## API (JSON, ทุก path ใต้ `/api`)

| Method | Path | คำอธิบาย |
|--------|------|----------|
| GET | `/api/catalog` | `{ services, stylists }` (มี `icon` ต่อรายการสำหรับ UI) |
| GET | `/api/appointments?date=YYYY-MM-DD&stylistId=...` | รายการนัด (กรองได้ทั้งสอง optional) |
| GET | `/api/availability?stylistId=...&date=YYYY-MM-DD&durationMin=NN` | `{ slots: string[] }` |
| POST | `/api/appointments` | body `{ stylistId, serviceIds[], start, customerName, customerPhone, note? }` → `201 { appointment }` / `409 { reason }` ถ้าเวลาทับ / `400 { reason }` ถ้าข้อมูลไม่ครบ |

เซิร์ฟเวอร์คำนวณ `end` เอง (เพิกเฉยค่า end จาก client) และเป็นชั้นเดียวที่สร้าง `id` + `createdAt`.
ทุกอย่างที่ไม่ใช่ `/api/*` เสิร์ฟจาก `public/` (index.html ที่ `/`) พร้อม `; charset=utf-8` ให้ภาษาไทยแสดงถูก
