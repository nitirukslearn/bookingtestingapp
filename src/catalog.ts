/**
 * src/catalog.ts — seed ช่าง (Stylist) + บริการ (Service)
 * ตรงตามข้อมูลใน prototype.html
 */
import type { Service, Stylist } from "./domain.ts";

export const SERVICES: Service[] = [
  { id: "wash", name: "สระผม", durationMin: 20, price: 150 },
  { id: "cut", name: "ตัดผม", durationMin: 30, price: 300 },
  { id: "color", name: "ทำสีผม", durationMin: 90, price: 1200 },
  { id: "perm", name: "ดัดผม", durationMin: 120, price: 1500 },
  { id: "treat", name: "ทรีตเมนต์", durationMin: 40, price: 600 },
  { id: "blow", name: "ไดร์ผม/จัดทรง", durationMin: 25, price: 250 },
];

export const STYLISTS: Stylist[] = [
  { id: "aey", name: "ช่างเอ๋", specialty: "ถนัดทำสี / บาลายาจ" },
  { id: "nong", name: "ช่างน้อง", specialty: "ถนัดตัดทรงสั้น" },
  { id: "mac", name: "ช่างแมค", specialty: "ถนัดดัด / ทรีตเมนต์" },
];

/** ไอคอนสำหรับ UI (แยกจาก domain เพื่อให้ type domain สะอาด) */
export const SERVICE_ICONS: Record<string, string> = {
  wash: "🧴",
  cut: "✂️",
  color: "🎨",
  perm: "🌀",
  treat: "💧",
  blow: "💨",
};

export const STYLIST_ICONS: Record<string, string> = {
  aey: "👩‍🦰",
  nong: "🧑‍🎤",
  mac: "👨‍🦱",
};
