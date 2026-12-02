// SAHNA OVOZI — ☁ Bulut: akkaunt (login + parol), loyihalarni bulutda saqlash va boshqa kompyuterda davom ettirish.
// Loyiha tuzilishi (cue'lar, banklar, mikser…) — R2: p/<uid>/<id>/cur.json, versiyalar — p/<uid>/<id>/v/<rev>.json
// Ovoz fayllari — R2: b/<uid>/<sha256> (bir fayl bir marta yuklanadi, hamma loyihalar bo'lishadi). Ro'yxatlar — D1 (so_c* jadvallari).
// Cloudflare: Settings → Bindings → R2 bucket → Variable name: BULUT
import { json, ensureSchema, signLicense, clientIp, DEV_RE, normDev, kvGet } from "./_db.js";
import { codeState, block } from "./_sahna.js";

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Expose-Headers": "X-Rev",
};
export const cj = (data, status = 200) => json(data, status, CORS);
export const copt = () => new Response(null, { status: 204, headers: CORS });
export const MAX_DEVICES = 3;
export const MAX_FILE = 95 * 1048576; // Cloudflare so'rov chegarasi 100 MB
export const KEEP_VERSIONS = 30;
export const VERSION_EVERY = 10 * 60000; // versiya nusxasi ko'pi bilan 10 daqiqada bir marta

let ready = false;
export async function ensureCloud(db) {
  await ensureSchema(db);
  if (ready) return;
  await db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS so_cu (uid INTEGER PRIMARY KEY AUTOINCREMENT, login TEXT NOT NULL UNIQUE, name TEXT, salt TEXT NOT NULL, hash TEXT NOT NULL, created INTEGER, used INTEGER NOT NULL DEFAULT 0, quota INTEGER)"),
    db.prepare("CREATE TABLE IF NOT EXISTS so_cs (tok TEXT PRIMARY KEY, uid INTEGER NOT NULL, dev TEXT, created INTEGER, last INTEGER)"),
    db.prepare("CREATE INDEX IF NOT EXISTS so_cs_uid ON so_cs(uid)"),
    db.prepare("CREATE TABLE IF NOT EXISTS so_cd (dev TEXT PRIMARY KEY, uid INTEGER NOT NULL, platform TEXT, added INTEGER, last INTEGER)"),
    db.prepare("CREATE INDEX IF NOT EXISTS so_cd_uid ON so_cd(uid)"),
    db.prepare("CREATE TABLE IF NOT EXISTS so_cp (id TEXT PRIMARY KEY, uid INTEGER NOT NULL, name TEXT, title TEXT, rev INTEGER NOT NULL DEFAULT 0, size INTEGER DEFAULT 0, cues INTEGER DEFAULT 0, sounds INTEGER DEFAULT 0, types TEXT, updated INTEGER, dev TEXT, vlast INTEGER DEFAULT 0, deleted INTEGER NOT NULL DEFAULT 0)"),
    db.prepare("CREATE INDEX IF NOT EXISTS so_cp_uid ON so_cp(uid, deleted, updated)"),
    db.prepare("CREATE TABLE IF NOT EXISTS so_cb (uid INTEGER NOT NULL, hash TEXT NOT NULL, size INTEGER NOT NULL, created INTEGER, PRIMARY KEY (uid, hash))"),
  ]);
  ready = true;
}

export function cguard(fn, needR2 = true) {
  return async (ctx) => {
    try {
      if (!ctx.env.DB) return cj({ error: "nodb", msg: "D1 bazasi ulanmagan (admin: Cloudflare → Bindings → D1 → DB)" }, 503);
      if (needR2 && !ctx.env.BULUT) return cj({ error: "nor2", msg: "Bulut ombori hali ulanmagan (admin: Cloudflare → Bindings → R2 → BULUT)" }, 503);
      await ensureCloud(ctx.env.DB);
      return await fn(ctx);
    } catch (e) {
      return cj({ error: e.code || (e.status ? "bad" : "server"), msg: String((e && e.message) || e).slice(0, 200) }, e.status || 500);
    }
  };
}
export const err = (msg, status = 400, code) => Object.assign(new Error(msg), { status, code });

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
export const sha256hex = async (data) => hex(await crypto.subtle.digest("SHA-256", typeof data === "string" ? new TextEncoder().encode(data) : data));
export const HASH_RE = /^[0-9a-f]{64}$/;
export const PID_RE = /^P[0-9A-Z]{6,24}$/;

export async function hashPass(pass, saltHex) {
  const salt = saltHex ? Uint8Array.from(saltHex.match(/../g).map((h) => parseInt(h, 16))) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 100000 }, key, 256);
  return { salt: hex(salt), hash: hex(bits) };
}
export function normLogin(s) {
  s = String(s || "").trim().toLowerCase();
  const digits = s.replace(/[\s()+-]/g, "");
  if (/^\d{9,15}$/.test(digits)) return digits.length === 9 ? "998" + digits : digits; // telefon raqami
  return s;
}
export const LOGIN_RE = /^([a-z0-9._-]{3,40}|[^\s@]{1,64}@[^\s@]{1,80}\.[a-z]{2,}|\d{9,15})$/;

export async function newSession(db, uid, dev) {
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const tok = btoa(String.fromCharCode(...raw)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const now = Date.now();
  await db.prepare("INSERT INTO so_cs (tok, uid, dev, created, last) VALUES (?, ?, ?, ?, ?)").bind(await sha256hex(tok), uid, dev, now, now).run();
  return tok;
}

/** Authorization: Bearer <token> → {uid, login, name, dev, used, quota} */
export async function authUser(request, env) {
  const m = (request.headers.get("Authorization") || "").match(/^Bearer\s+([A-Za-z0-9_-]{20,80})$/);
  if (!m) throw err("Bulutga kiring", 401, "auth");
  const db = env.DB, th = await sha256hex(m[1]);
  const s = await db.prepare("SELECT s.uid, s.dev, s.last, u.login, u.name, u.used, u.quota FROM so_cs s JOIN so_cu u ON u.uid = s.uid WHERE s.tok = ?").bind(th).first();
  if (!s) throw err("Sessiya tugagan — qayta kiring", 401, "auth");
  if (s.dev) {
    const d = await db.prepare("SELECT uid FROM so_cd WHERE dev = ?").bind(s.dev).first();
    if (!d || d.uid !== s.uid) { await db.prepare("DELETE FROM so_cs WHERE tok = ?").bind(th).run(); throw err("Bu qurilma akkauntdan uzilgan — qayta kiring", 401, "auth"); }
  }
  const now = Date.now();
  if (now - (s.last || 0) > 3600000) {
    await db.batch([
      db.prepare("UPDATE so_cs SET last = ? WHERE tok = ?").bind(now, th),
      db.prepare("UPDATE so_cd SET last = ? WHERE dev = ?").bind(now, s.dev || ""),
    ]);
  }
  return { uid: s.uid, login: s.login, name: s.name, dev: s.dev, used: s.used || 0, quota: await quotaOf(db, s) };
}
export async function quotaOf(db, u) {
  if (u.quota) return u.quota;
  const v = Number(await kvGet(db, "cloud_quota_mb"));
  return (Number.isFinite(v) && v > 0 ? v : 2048) * 1048576; // standart: 2 GB har bir akkauntga
}

export async function devicesOf(db, uid) {
  return (await db.prepare("SELECT dev, platform, added, last FROM so_cd WHERE uid = ? ORDER BY added").bind(uid).all()).results || [];
}

// ---------- Litsenziya akkaunt bo'yicha: bitta to'lov — akkauntdagi 3 tagacha qurilma ----------
async function bestCode(db, dev) {
  const rows = (await db.prepare("SELECT * FROM so_codes WHERE dev = ? AND status = 'active' ORDER BY expires DESC LIMIT 5").bind(dev).all()).results || [];
  return rows.find((x) => codeState(x) === "active") || null;
}
/** Qurilmaning eng yaxshi litsenziyasi: o'ziniki yoki akkauntdagi boshqa qurilmaniki (shu qurilma uchun imzolanadi). */
export async function accountLicense(env, dev, own) {
  try { return await accountLicense0(env, dev, own); } catch (_) { return own; } // bulut qismi xato bersa ham o'z litsenziyasi doim qaytadi
}
async function accountLicense0(env, dev, own) {
  const db = env.DB;
  try { await ensureCloud(db); } catch (_) { return own; }
  const link = await db.prepare("SELECT uid FROM so_cd WHERE dev = ?").bind(dev).first();
  if (!link) return own;
  const devs = (await db.prepare("SELECT dev FROM so_cd WHERE uid = ? AND dev != ?").bind(link.uid, dev).all()).results || [];
  let best = null;
  for (const d of devs) {
    const c = await bestCode(db, d.dev);
    if (c && (!best || c.expires > best.expires || (c.expires === best.expires && c.plan === "pro"))) best = c;
  }
  const ownExp = own ? own.expiresAt : 0;
  if (!best || best.expires <= ownExp + 60000) return own;
  const now = Date.now(), plan = best.plan === "std" ? "std" : "pro";
  const token = await signLicense(env, { d: dev, x: best.expires, p: plan, n: now });
  const id = "C" + now.toString(36).toUpperCase() + block(3);
  await db.prepare("INSERT INTO so_codes (id, dev, tariff, plan, days, status, created, expires, created_by, payment_id, token) VALUES (?, ?, ?, ?, 0, 'active', ?, ?, 'akkaunt', ?, ?)")
    .bind(id, dev, best.tariff, plan, now, best.expires, "acc:" + link.uid, token).run();
  return { token, plan, expiresAt: best.expires };
}

export async function failCount(db, request) {
  const r = await db.prepare("SELECT COUNT(*) AS n FROM so_fail WHERE ip = ? AND ts > ?").bind(clientIp(request), Date.now() - 15 * 60000).first();
  return r ? r.n : 0;
}
export async function addFail(db, request) {
  await db.prepare("INSERT INTO so_fail (ip, ts) VALUES (?, ?)").bind(clientIp(request), Date.now()).run();
}
export { DEV_RE, normDev, block };
