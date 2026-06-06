/**
 * src/store.ts — โหลด/บันทึกนัดหมายเป็น JSON ที่ data/bookings.json
 * - load: คืน [] ถ้าไฟล์ไม่มี
 * - save: เขียน JSON อ่านง่าย (pretty) และสร้างโฟลเดอร์ให้อัตโนมัติ
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Appointment } from "./domain.ts";

const here = dirname(fileURLToPath(import.meta.url));
export const DATA_FILE = resolve(here, "..", "data", "bookings.json");

export async function loadAppointments(file: string = DATA_FILE): Promise<Appointment[]> {
  try {
    const raw = await readFile(file, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Appointment[]) : [];
  } catch (err: unknown) {
    if (err && typeof err === "object" && (err as { code?: string }).code === "ENOENT") {
      return [];
    }
    throw err;
  }
}

export async function saveAppointments(
  appointments: Appointment[],
  file: string = DATA_FILE,
): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(appointments, null, 2) + "\n", "utf8");
}
