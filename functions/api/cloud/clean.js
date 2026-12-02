// ☁ POST /api/cloud/clean (Bearer) — «Joyni tozalash»: hech bir loyiha (va uning versiyalari) ishlatmaydigan ovoz fayllarini o'chiradi.
import { cguard, cj, copt, authUser } from "../_cloud.js";
export const onRequestOptions = copt;
export const onRequestPost = cguard(async ({ request, env }) => {
  const u = await authUser(request, env), db = env.DB, R = env.BULUT, used = new Set();
  let cur;
  do {
    const L = await R.list({ prefix: `p/${u.uid}/`, cursor: cur });
    for (const o of L.objects) {
      try { const d = await (await R.get(o.key)).json(); (d.assets || []).forEach((a) => used.add(a.hash)); } catch (_) { return cj({ error: "read", msg: "Loyihani o'qib bo'lmadi — tozalash to'xtatildi (hech narsa o'chirilmadi)" }, 500); }
    }
    cur = L.truncated ? L.cursor : null;
  } while (cur);
  const blobs = (await db.prepare("SELECT hash, size FROM so_cb WHERE uid = ?").bind(u.uid).all()).results || [];
  const drop = blobs.filter((b) => !used.has(b.hash));
  let freed = 0;
  for (let i = 0; i < drop.length; i += 50) {
    const part = drop.slice(i, i + 50);
    await R.delete(part.map((b) => `b/${u.uid}/${b.hash}`));
    await db.prepare(`DELETE FROM so_cb WHERE uid = ? AND hash IN (${part.map(() => "?").join(",")})`).bind(u.uid, ...part.map((b) => b.hash)).run();
    freed += part.reduce((s, b) => s + b.size, 0);
  }
  const tot = await db.prepare("SELECT COALESCE(SUM(size), 0) AS s FROM so_cb WHERE uid = ?").bind(u.uid).first();
  await db.prepare("UPDATE so_cu SET used = ? WHERE uid = ?").bind(tot.s, u.uid).run();
  return cj({ ok: true, removed: drop.length, freed, used: tot.s });
});
