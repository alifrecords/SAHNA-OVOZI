// ☁ GET /api/cloud/me (Bearer) → akkaunt, ulangan qurilmalar, bulutdagi loyihalar ro'yxati
import { cguard, cj, copt, authUser, devicesOf } from "../_cloud.js";
export const onRequestOptions = copt;
export const onRequestGet = cguard(async ({ request, env }) => {
  const u = await authUser(request, env), db = env.DB;
  const projects = ((await db.prepare("SELECT id, name, title, rev, size, cues, sounds, types, updated, dev FROM so_cp WHERE uid = ? AND deleted = 0 ORDER BY updated DESC LIMIT 200").bind(u.uid).all()).results || [])
    .map((p) => ({ ...p, types: p.types ? p.types.split(",") : [] }));
  return cj({ user: { login: u.login, name: u.name, used: u.used, quota: u.quota }, dev: u.dev, devices: await devicesOf(db, u.uid), projects, now: Date.now() });
}, false);
