// Ochiq: GET /api/dl?f=Sahna-Ovozi-Windows.zip  (yoki Sahna-Ovozi-macOS.zip)
// GitHub repozitoriyasi yopiq (private) bo'lgani uchun o'rnatuvchilar shu yerdan beriladi:
// server oxirgi Release'dagi faylni topadi va brauzerni GitHub'ning vaqtinchalik (bir necha daqiqalik) yuklab olish manziliga yo'naltiradi.
// Kerak: Cloudflare Secret GH_DL_TOKEN — SAHNA-OVOZI uchun "Contents: Read" ruxsatli GitHub tokeni (ONLAYN-SOZLASH.md, 7-bo'lim).
// D1 kerak emas.
import { adminRepo } from "./_db.js";

const FILES = ["Sahna-Ovozi-Windows.zip", "Sahna-Ovozi-macOS.zip"];

const page = (title, msg, status) =>
  new Response(
    `<!doctype html><html lang="uz"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>` +
      `<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0E0F12;color:#E8E6E1;font-family:system-ui,sans-serif;padding:20px}` +
      `.c{max-width:460px;background:#16181D;border:1px solid #262A31;border-radius:14px;padding:26px;line-height:1.55}h1{margin:0 0 10px;font-size:20px}p{margin:0;color:#9AA0A8}a{color:#F2A93B}</style></head>` +
      `<body><div class="c"><h1>${title}</h1><p>${msg}</p><p style="margin-top:14px"><a href="https://sahna-ovozi.pages.dev">sahna-ovozi.pages.dev</a></p></div></body></html>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } }
  );

export async function onRequestGet({ request, env }) {
  const f = new URL(request.url).searchParams.get("f") || "";
  if (!FILES.includes(f)) return page("Fayl topilmadi", "Bunday o'rnatuvchi yo'q. Pultdagi «O'rnatish» oynasidan qayta urinib ko'ring.", 404);
  const token = env.GH_DL_TOKEN || env.GH_TOKEN;
  // Token hali qo'yilmagan: repo ochiq bo'lsa — to'g'ridan-to'g'ri GitHub'dan (eski usul)
  if (!token) {
    const pub = `https://github.com/${adminRepo(env)}/releases/latest/download/${f}`;
    try { const h = await fetch(pub, { method: "HEAD", redirect: "manual" }); if (h.status >= 300 && h.status < 400) return Response.redirect(pub, 302); } catch (_) {}
    return page("Yuklab olish vaqtincha yopiq", "Kompyuter dasturini yuklab olish hozir sozlanmoqda. Brauzer versiyasidan foydalanishingiz mumkin yoki administrator bilan bog'laning.", 503);
  }
  const repo = adminRepo(env);
  const H = { Authorization: "Bearer " + token, Accept: "application/vnd.github+json", "User-Agent": "sahna-ovozi-dl" };
  try {
    const rel = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, { headers: H, cf: { cacheTtl: 120 } });
    if (!rel.ok) throw new Error("release " + rel.status);
    const j = await rel.json();
    const a = (j.assets || []).find((x) => x.name === f);
    if (!a) return page("Fayl hali tayyor emas", "Yangi versiya yig'ilmoqda — bir necha daqiqadan keyin qayta urinib ko'ring.", 404);
    const r = await fetch(`https://api.github.com/repos/${repo}/releases/assets/${a.id}`, {
      headers: { ...H, Accept: "application/octet-stream" },
      redirect: "manual",
    });
    const loc = r.headers.get("location");
    if (loc && r.status >= 300 && r.status < 400) return new Response(null, { status: 302, headers: { Location: loc, "Cache-Control": "no-store" } });
    if (r.ok) return new Response(r.body, { headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${f}"`, "Cache-Control": "no-store" } });
    throw new Error("asset " + r.status);
  } catch (e) {
    return page("Yuklab bo'lmadi", "Server GitHub'dan faylni ololmadi (" + String(e.message || e).slice(0, 60) + "). Birozdan keyin qayta urinib ko'ring.", 502);
  }
}
