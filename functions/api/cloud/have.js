// ☁ POST /api/cloud/have {hashes:[sha256…]} (Bearer) → {missing:[…]} — bulutda hali yo'q ovoz fayllari (faqat shular yuklanadi)
import { cguard, cj, copt, authUser, HASH_RE, err } from "../_cloud.js";
import { readJson } from "../_db.js";
export const onRequestOptions = copt;
export const onRequestPost = cguard(async ({ request, env }) => {
  const u = await authUser(request, env), b = await readJson(request, 200000);
  const hs = [...new Set((Array.isArray(b.hashes) ? b.hashes : []).filter((h) => HASH_RE.test(h)))];
  if (hs.length > 2000) throw err("Juda ko'p fayl");
  const have = new Set();
  for (let i = 0; i < hs.length; i += 90) {
    const part = hs.slice(i, i + 90);
    const rows = (await env.DB.prepare(`SELECT hash FROM so_cb WHERE uid = ? AND hash IN (${part.map(() => "?").join(",")})`).bind(u.uid, ...part).all()).results || [];
    rows.forEach((r) => have.add(r.hash));
  }
  return cj({ missing: hs.filter((h) => !have.has(h)), used: u.used, quota: u.quota });
});
