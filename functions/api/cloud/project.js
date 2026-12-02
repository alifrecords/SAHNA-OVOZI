// ☁ Bitta bulut loyihasi (Bearer):
// GET    /api/cloud/project?id=P…            → joriy holat (loyiha.json)
// GET    /api/cloud/project?id=P…&rev=12     → shu versiya
// GET    /api/cloud/project?id=P…&versions=1 → versiyalar ro'yxati
// POST   /api/cloud/project {id, name}       → nomini o'zgartirish
// DELETE /api/cloud/project?id=P…            → o'chirish (ovoz fayllari «Joyni tozalash» da bo'shatiladi)
import { cguard, cj, copt, authUser, PID_RE, err, CORS } from "../_cloud.js";
import { readJson } from "../_db.js";
export const onRequestOptions = copt;
async function own(env, u, id) {
  if (!PID_RE.test(id || "")) throw err("Loyiha belgisi xato");
  const row = await env.DB.prepare("SELECT * FROM so_cp WHERE id = ? AND uid = ? AND deleted = 0").bind(id, u.uid).first();
  if (!row) throw err("Loyiha bulutda topilmadi (o'chirilgan bo'lishi mumkin)", 404, "noproj");
  return row;
}
export const onRequestGet = cguard(async ({ request, env }) => {
  const u = await authUser(request, env), q = new URL(request.url).searchParams, row = await own(env, u, q.get("id"));
  const pre = `p/${u.uid}/${row.id}/`;
  if (q.get("versions")) {
    const L = await env.BULUT.list({ prefix: pre + "v/", include: ["customMetadata"] });
    const list = L.objects.map((o) => ({ rev: parseInt(o.key.split("/").pop(), 10), at: Number(o.customMetadata && o.customMetadata.at) || o.uploaded.getTime(), dev: (o.customMetadata && o.customMetadata.dev) || "", size: o.size }))
      .sort((a, b) => b.rev - a.rev);
    return cj({ versions: list, rev: row.rev });
  }
  const rev = q.get("rev");
  const o = await env.BULUT.get(rev ? pre + "v/" + String(parseInt(rev, 10)).padStart(8, "0") + ".json" : pre + "cur.json");
  if (!o) throw err("Loyiha fayli topilmadi", 404, "noproj");
  return new Response(o.body, { headers: { ...CORS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Rev": String(row.rev) } });
});
export const onRequestPost = cguard(async ({ request, env }) => {
  const u = await authUser(request, env), b = await readJson(request, 2000), row = await own(env, u, b.id);
  const name = String(b.name || "").trim().slice(0, 120);
  if (!name) throw err("Nom bo'sh");
  await env.DB.prepare("UPDATE so_cp SET name = ? WHERE id = ?").bind(name, row.id).run();
  return cj({ ok: true });
});
export const onRequestDelete = cguard(async ({ request, env }) => {
  const u = await authUser(request, env), row = await own(env, u, new URL(request.url).searchParams.get("id"));
  const pre = `p/${u.uid}/${row.id}/`;
  let cur;
  do { const L = await env.BULUT.list({ prefix: pre, cursor: cur }); if (L.objects.length) await env.BULUT.delete(L.objects.map((o) => o.key)); cur = L.truncated ? L.cursor : null; } while (cur);
  await env.DB.prepare("UPDATE so_cp SET deleted = 1, updated = ? WHERE id = ?").bind(Date.now(), row.id).run();
  return cj({ ok: true });
});
