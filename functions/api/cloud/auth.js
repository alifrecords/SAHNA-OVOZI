// ☁ Bulut akkaunti: POST /api/cloud/auth
// {action:'register', login, pass, name, dev, platform}  → ro'yxatdan o'tish (login: telefon raqami, email yoki nom)
// {action:'login', login, pass, dev, platform, unlink:[dev…]} → kirish. Akkauntda 3 ta qurilma bo'lsa — qaysi birini uzishni so'raydi
// {action:'logout'} (Bearer)  · {action:'unlink', target} (Bearer) → qurilmani akkauntdan uzish
// Qurilma akkauntga bog'langach, akkauntdagi faol litsenziya shu qurilmada ham ishlaydi (bitta to'lov — 3 qurilma).
import { cguard, cj, copt, err, hashPass, normLogin, LOGIN_RE, newSession, authUser, devicesOf, quotaOf, failCount, addFail, MAX_DEVICES, DEV_RE, normDev, sha256hex } from "../_cloud.js";
import { readJson } from "../_db.js";
export const onRequestOptions = copt;

const cut = (s, n) => String(s == null ? "" : s).trim().slice(0, n);

async function linkDevice(db, uid, dev, platform, unlink) {
  const now = Date.now();
  const cur = await db.prepare("SELECT uid FROM so_cd WHERE dev = ?").bind(dev).first();
  if (cur && cur.uid === uid) { await db.prepare("UPDATE so_cd SET last = ?, platform = ? WHERE dev = ?").bind(now, platform, dev).run(); return null; }
  let list = (await devicesOf(db, uid)).filter((d) => d.dev !== dev);
  const drop = (Array.isArray(unlink) ? unlink : []).map(normDev).filter((d) => list.some((x) => x.dev === d));
  for (const d of drop) await unlinkDevice(db, uid, d);
  list = list.filter((d) => !drop.includes(d.dev));
  if (list.length >= MAX_DEVICES) return list;
  if (cur) await unlinkDevice(db, cur.uid, dev); // shu kompyuter boshqa akkauntda edi — o'sha akkauntdan uziladi
  await db.prepare("INSERT INTO so_cd (dev, uid, platform, added, last) VALUES (?, ?, ?, ?, ?)").bind(dev, uid, platform, now, now).run();
  return null;
}
async function unlinkDevice(db, uid, dev) {
  await db.batch([
    db.prepare("DELETE FROM so_cd WHERE dev = ? AND uid = ?").bind(dev, uid),
    db.prepare("DELETE FROM so_cs WHERE dev = ? AND uid = ?").bind(dev, uid),
    // akkaunt orqali berilgan (ko'chirma) litsenziya bekor qilinadi; qurilmaning o'zi to'lagani qoladi
    db.prepare("UPDATE so_codes SET status = 'revoked' WHERE dev = ? AND created_by = 'akkaunt' AND payment_id = ?").bind(dev, "acc:" + uid),
  ]);
}

export const onRequestPost = cguard(async ({ request, env }) => {
  const db = env.DB, b = await readJson(request, 4000), action = b.action;
  if (action === "logout") {
    const m = (request.headers.get("Authorization") || "").match(/^Bearer\s+(\S+)$/);
    if (m) { await db.prepare("DELETE FROM so_cs WHERE tok = ?").bind(await sha256hex(m[1])).run(); }
    return cj({ ok: true });
  }
  if (action === "unlink") {
    const u = await authUser(request, env), t = normDev(b.target);
    if (!DEV_RE.test(t)) throw err("Qurilma kodi xato");
    await unlinkDevice(db, u.uid, t);
    return cj({ ok: true, devices: await devicesOf(db, u.uid) });
  }
  const dev = normDev(b.dev), platform = cut(b.platform, 20);
  if (!DEV_RE.test(dev)) throw err("Qurilma kodi xato");
  const login = normLogin(b.login), pass = String(b.pass || "");
  if (!LOGIN_RE.test(login)) throw err("Login: telefon raqami, email yoki kamida 3 harfli nom (lotin harflari, raqam)");
  if (pass.length < 6 || pass.length > 100) throw err("Parol kamida 6 belgi bo'lsin");
  if ((await failCount(db, request)) >= 10) throw err("Juda ko'p urinish — 15 daqiqadan keyin qayta urinib ko'ring", 429, "many");

  let uid, name;
  if (action === "register") {
    if (await db.prepare("SELECT uid FROM so_cu WHERE login = ?").bind(login).first()) throw err("Bu login band — «Kirish» ni tanlang yoki boshqa login yozing", 409, "taken");
    const h = await hashPass(pass);
    name = cut(b.name, 60) || login;
    const r = await db.prepare("INSERT INTO so_cu (login, name, salt, hash, created) VALUES (?, ?, ?, ?, ?)").bind(login, name, h.salt, h.hash, Date.now()).run();
    uid = r.meta.last_row_id;
  } else if (action === "login") {
    const u = await db.prepare("SELECT uid, name, salt, hash FROM so_cu WHERE login = ?").bind(login).first();
    const h = u ? await hashPass(pass, u.salt) : null;
    if (!u || h.hash !== u.hash) { await addFail(db, request); throw err("Login yoki parol noto'g'ri", 401, "pass"); }
    uid = u.uid; name = u.name;
  } else throw err("Noma'lum amal");

  const full = await linkDevice(db, uid, dev, platform, b.unlink);
  if (full) return cj({ error: "devices", msg: `Akkauntga ${MAX_DEVICES} ta qurilma ulangan. Yangi qurilmani ulash uchun bittasini uzing.`, devices: full }, 409);
  const token = await newSession(db, uid, dev);
  const row = await db.prepare("SELECT used, quota FROM so_cu WHERE uid = ?").bind(uid).first();
  return cj({ token, user: { login, name, used: row.used || 0, quota: await quotaOf(db, row) }, devices: await devicesOf(db, uid) });
}, false);
