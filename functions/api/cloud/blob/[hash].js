// ☁ Ovoz fayli: PUT /api/cloud/blob/<sha256> (Bearer, tana — fayl baytlari) · GET /api/cloud/blob/<sha256> (Bearer)
// Fayl SHA-256 bo'yicha saqlanadi: bir xil fayl ikkinchi marta yuklanmaydi va joy egallamaydi.
import { cguard, cj, copt, authUser, HASH_RE, sha256hex, err, MAX_FILE, CORS } from "../../_cloud.js";
export const onRequestOptions = copt;
export const onRequestPut = cguard(async ({ request, env, params }) => {
  const u = await authUser(request, env), h = String(params.hash || ""), db = env.DB;
  if (!HASH_RE.test(h)) throw err("Fayl belgisi xato");
  const len = Number(request.headers.get("Content-Length") || 0);
  if (len > MAX_FILE) throw err("Fayl juda katta (95 MB dan oshmasin)", 413);
  if (await db.prepare("SELECT 1 FROM so_cb WHERE uid = ? AND hash = ?").bind(u.uid, h).first()) return cj({ ok: true, had: true });
  const data = await request.arrayBuffer();
  if (data.byteLength > MAX_FILE) throw err("Fayl juda katta (95 MB dan oshmasin)", 413);
  if (u.used + data.byteLength > u.quota) throw err(`Bulut joyi tugadi (${Math.round(u.quota / 1048576)} MB). Keraksiz loyihalarni o'chiring va «Joyni tozalash» ni bosing.`, 507, "quota");
  if ((await sha256hex(data)) !== h) throw err("Fayl yuklanayotganda buzildi — qayta urinib ko'ring", 422);
  await env.BULUT.put("b/" + u.uid + "/" + h, data);
  const now = Date.now();
  const r = await db.prepare("INSERT OR IGNORE INTO so_cb (uid, hash, size, created) VALUES (?, ?, ?, ?)").bind(u.uid, h, data.byteLength, now).run();
  if (r.meta && r.meta.changes) await db.prepare("UPDATE so_cu SET used = used + ? WHERE uid = ?").bind(data.byteLength, u.uid).run();
  return cj({ ok: true });
});
export const onRequestGet = cguard(async ({ request, env, params }) => {
  const u = await authUser(request, env), h = String(params.hash || "");
  if (!HASH_RE.test(h)) throw err("Fayl belgisi xato");
  const o = await env.BULUT.get("b/" + u.uid + "/" + h);
  if (!o) throw err("Fayl bulutda topilmadi", 404, "nofile");
  return new Response(o.body, { headers: { ...CORS, "Content-Type": "application/octet-stream", "Content-Length": String(o.size), "Cache-Control": "private, max-age=31536000, immutable" } });
});
