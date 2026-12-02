// ☁ POST /api/cloud/save (Bearer) {id?, name, baseRev, force, head}
// head — loyiha tuzilishi: {show, assets:[{id, kind, title, group, name, hash, size}]}; ovoz fayllari oldin /blob orqali yuklanadi.
// Ziddiyat himoyasi: bulutdagi versiya (rev) siz ochgan versiyadan yangi bo'lsa (boshqa kompyuterda saqlangan) — 409, ustidan yozilmaydi.
import { cguard, cj, copt, authUser, HASH_RE, PID_RE, err, KEEP_VERSIONS, VERSION_EVERY, block } from "../_cloud.js";
import { readJson } from "../_db.js";
export const onRequestOptions = copt;
const cut = (s, n) => String(s == null ? "" : s).trim().slice(0, n);
export const onRequestPost = cguard(async ({ request, env }) => {
  const u = await authUser(request, env), db = env.DB, R = env.BULUT;
  const b = await readJson(request, 6000000), head = b.head;
  if (!head || typeof head.show !== "object" || !Array.isArray(head.show.cues) || !Array.isArray(head.assets)) throw err("Loyiha ma'lumoti buzilgan");
  const assets = head.assets.slice(0, 3000).map((a) => ({ id: cut(a.id, 80), kind: a.kind === "override" ? "override" : "user", title: cut(a.title, 200), group: a.group ? cut(a.group, 80) : null, name: cut(a.name, 200), hash: String(a.hash || ""), size: Math.max(0, Number(a.size) || 0) }));
  if (assets.some((a) => !a.id || !HASH_RE.test(a.hash))) throw err("Ovoz fayli belgisi xato");
  // hamma fayllar bulutda bormi
  const hs = [...new Set(assets.map((a) => a.hash))], have = new Set();
  for (let i = 0; i < hs.length; i += 90) {
    const part = hs.slice(i, i + 90);
    ((await db.prepare(`SELECT hash FROM so_cb WHERE uid = ? AND hash IN (${part.map(() => "?").join(",")})`).bind(u.uid, ...part).all()).results || []).forEach((r) => have.add(r.hash));
  }
  const missing = hs.filter((h) => !have.has(h));
  if (missing.length) return cj({ error: "missing", msg: "Ba'zi ovoz fayllari hali yuklanmagan", missing }, 409);

  const now = Date.now(), name = cut(b.name, 120) || cut(head.show.title, 120) || "Loyiha";
  let id = String(b.id || ""), row = null;
  if (id) {
    if (!PID_RE.test(id)) throw err("Loyiha belgisi xato");
    row = await db.prepare("SELECT * FROM so_cp WHERE id = ? AND uid = ?").bind(id, u.uid).first();
    if (row && row.deleted) row = null, id = "";
  }
  if (row && !b.force && Number(b.baseRev) !== row.rev) {
    return cj({ error: "conflict", msg: "Bulutda yangiroq versiya bor (boshqa qurilmada saqlangan)", rev: row.rev, updated: row.updated, dev: row.dev, name: row.name }, 409);
  }
  if (!row) id = "P" + now.toString(36).toUpperCase() + block(4);
  const rev = (row ? row.rev : 0) + 1;
  const doc = JSON.stringify({ app: "Sahna Ovozi", format: "sahna-cloud", version: 1, saved: new Date(now).toISOString(), name, rev, dev: u.dev, show: head.show, assets });
  const size = assets.reduce((s, a) => s + a.size, 0) + doc.length;
  const cues = head.show.cues.length, sounds = assets.length, types = head.show.cues.slice(0, 24).map((c) => cut(c && c.type, 10)).join(",");
  const title = cut([head.show.title, head.show.act].filter(Boolean).join(" · "), 200);
  await R.put(`p/${u.uid}/${id}/cur.json`, doc, { httpMetadata: { contentType: "application/json" } });
  let vlast = row ? row.vlast || 0 : 0;
  if (!row || now - vlast >= VERSION_EVERY || b.snapshot) {
    await R.put(`p/${u.uid}/${id}/v/${String(rev).padStart(8, "0")}.json`, doc, { httpMetadata: { contentType: "application/json" }, customMetadata: { dev: u.dev || "", at: String(now) } });
    vlast = now;
    const L = await R.list({ prefix: `p/${u.uid}/${id}/v/` });
    const keys = L.objects.map((o) => o.key).sort();
    if (keys.length > KEEP_VERSIONS) await R.delete(keys.slice(0, keys.length - KEEP_VERSIONS));
  }
  if (row) await db.prepare("UPDATE so_cp SET name = ?, title = ?, rev = ?, size = ?, cues = ?, sounds = ?, types = ?, updated = ?, dev = ?, vlast = ? WHERE id = ?").bind(name, title, rev, size, cues, sounds, types, now, u.dev, vlast, id).run();
  else await db.prepare("INSERT INTO so_cp (id, uid, name, title, rev, size, cues, sounds, types, updated, dev, vlast) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(id, u.uid, name, title, rev, size, cues, sounds, types, now, u.dev, vlast).run();
  return cj({ ok: true, id, rev, updated: now, name });
});
