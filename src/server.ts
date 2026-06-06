/**
 * src/server.ts — node:http server
 * - JSON API ใต้ /api
 * - serve public/ เป็น static (index.html ที่ /)
 * รันด้วย: node src/server.ts  (Node v24 type-stripping, ไม่มี build step)
 *
 * ชั้นนี้เป็นที่เดียวที่ inject id + createdAt (Date.now / random) เข้าสู่ domain
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

import {
  availableSlots,
  createAppointment,
  totalDuration,
  type Appointment,
} from "./domain.ts";
import { SERVICES, STYLISTS, SERVICE_ICONS, STYLIST_ICONS } from "./catalog.ts";
import { loadAppointments, saveAppointments } from "./store.ts";

const here = dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = resolve(here, "..", "public");
const PORT = Number(process.env.PORT ?? 3000);

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".png": "image/png",
  ".jpg": "image/jpeg",
};

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolveBody, reject) => {
    let data = "";
    req.on("data", (chunk) => {
      data += chunk;
      if (data.length > 1_000_000) {
        reject(new Error("payload too large"));
        req.destroy();
      }
    });
    req.on("end", () => resolveBody(data));
    req.on("error", reject);
  });
}

/** เสิร์ฟไฟล์ static อย่างปลอดภัย (กัน path traversal) */
async function serveStatic(res: ServerResponse, urlPath: string): Promise<void> {
  let rel = decodeURIComponent(urlPath.split("?")[0]);
  if (rel === "/" || rel === "") rel = "/index.html";
  const filePath = normalize(join(PUBLIC_DIR, rel));
  if (!filePath.startsWith(PUBLIC_DIR + sep) && filePath !== PUBLIC_DIR) {
    sendJson(res, 403, { error: "forbidden" });
    return;
  }
  try {
    const data = await readFile(filePath);
    const type = MIME[extname(filePath).toLowerCase()] ?? "application/octet-stream";
    res.writeHead(200, { "Content-Type": type, "Content-Length": data.length });
    res.end(data);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("ไม่พบหน้าที่ต้องการ (404)");
  }
}

async function handleApi(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  const path = url.pathname;

  // GET /api/catalog
  if (req.method === "GET" && path === "/api/catalog") {
    const services = SERVICES.map((s) => ({ ...s, icon: SERVICE_ICONS[s.id] ?? "✂️" }));
    const stylists = STYLISTS.map((s) => ({ ...s, icon: STYLIST_ICONS[s.id] ?? "👤" }));
    sendJson(res, 200, { services, stylists });
    return;
  }

  // GET /api/appointments?date=YYYY-MM-DD&stylistId=...
  if (req.method === "GET" && path === "/api/appointments") {
    const date = url.searchParams.get("date");
    const stylistId = url.searchParams.get("stylistId");
    const all = await loadAppointments();
    const filtered = all.filter((a) => {
      if (date && a.start.split("T")[0] !== date) return false;
      if (stylistId && a.stylistId !== stylistId) return false;
      return true;
    });
    sendJson(res, 200, filtered);
    return;
  }

  // GET /api/availability?stylistId=...&date=YYYY-MM-DD&durationMin=NN
  if (req.method === "GET" && path === "/api/availability") {
    const stylistId = url.searchParams.get("stylistId");
    const date = url.searchParams.get("date");
    const durationMin = Number(url.searchParams.get("durationMin"));
    if (!stylistId || !date || !Number.isFinite(durationMin) || durationMin <= 0) {
      sendJson(res, 400, { error: "ต้องระบุ stylistId, date และ durationMin ที่ถูกต้อง" });
      return;
    }
    const all = await loadAppointments();
    const slots = availableSlots(all, stylistId, date, durationMin);
    sendJson(res, 200, { slots });
    return;
  }

  // POST /api/appointments
  if (req.method === "POST" && path === "/api/appointments") {
    let input: Record<string, unknown>;
    try {
      input = JSON.parse((await readBody(req)) || "{}");
    } catch {
      sendJson(res, 400, { reason: "ข้อมูลที่ส่งมาไม่ถูกต้อง (JSON ผิดรูปแบบ)" });
      return;
    }

    const serviceIds = Array.isArray(input.serviceIds)
      ? (input.serviceIds as unknown[]).map(String)
      : [];

    const all = await loadAppointments();
    const result = createAppointment(
      all,
      {
        id: "BLM-" + randomUUID().slice(0, 8).toUpperCase(),
        now: new Date().toISOString(),
        stylistId: String(input.stylistId ?? ""),
        serviceIds,
        start: String(input.start ?? ""),
        customerName: String(input.customerName ?? ""),
        customerPhone: String(input.customerPhone ?? ""),
        note: input.note != null ? String(input.note) : undefined,
      },
      SERVICES,
    );

    if (!result.ok) {
      // ทับเวลา → 409, ข้อมูลกรอกไม่ครบ → 400
      const overlapReason = result.reason.includes("มีนัดทับ");
      sendJson(res, overlapReason ? 409 : 400, { reason: result.reason });
      return;
    }

    const next: Appointment[] = [...all, result.appointment];
    await saveAppointments(next);
    sendJson(res, 201, { appointment: result.appointment });
    return;
  }

  sendJson(res, 404, { error: "ไม่พบ endpoint นี้" });
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
  if (url.pathname.startsWith("/api/")) {
    handleApi(req, res, url).catch((err) => {
      console.error("API error:", err);
      sendJson(res, 500, { error: "เกิดข้อผิดพลาดภายในเซิร์ฟเวอร์" });
    });
    return;
  }
  serveStatic(res, req.url ?? "/").catch(() => {
    res.writeHead(500);
    res.end("server error");
  });
});

// helper ที่ใช้ใน UI ฝั่ง server-side (ไม่จำเป็นต่อ API แต่กันลืม export)
export { totalDuration };

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  server.listen(PORT, () => {
    console.log(`ร้านเสริมสวย Bloom — เปิดที่ http://localhost:${PORT}`);
  });
}

export { server };
