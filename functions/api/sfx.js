// Ochiq: Online SFX Bank (Ovozlar kutubxonasi → «Online SFX Bank» yorlig'i).
//   GET /api/sfx?q=door&cat=eshik&page=1   → qidiruv natijalari (faqat tijoratda ishlatish mumkin bo'lgan litsenziyalar: CC0, CC BY)
//   GET /api/sfx?get=<audio manzil>          → ovoz faylini yetkazib beradi (pult uni kutubxonaga saqlaydi)
// Manbalar: Freesound (Cloudflare Secret FREESOUND_KEY bo'lsa — eng yaxshi natija) va Openverse (kalitsiz:
// Freesound + Wikimedia Commons + Jamendo). Kalit bo'lmasa ham bank ishlaydi.
// D1 kerak emas — bu fayl bazaga tegmaydi.

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };
const out = (data, status = 200, cache = "public, max-age=3600") =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": cache, ...CORS } });
export const onRequestOptions = () => new Response(null, { status: 204, headers: CORS });

// Pult kategoriyalari → inglizcha qidiruv so'zlari
const CATS = {
  trend: "",
  sahna: "theatre stage foley",
  atmosfera: "ambience",
  qadam: "footsteps",
  eshik: "door",
  qurol: "gunshot explosion",
  tabiat: "nature rain wind",
  olomon: "crowd",
  kulgili: "cartoon funny",
  swoosh: "whoosh swoosh",
  asmr: "asmr",
  kino: "cinematic trailer hit",
  zarba: "impact hit",
  hayvon: "animal",
  texnika: "machine engine",
};

// Ruxsat etilgan audio manzillari (boshqa joyga so'rov yuborilmaydi)
const HOSTS = [/^cdn\.freesound\.org$/, /^freesound\.org$/, /^upload\.wikimedia\.org$/, /(^|\.)jamendo\.com$/, /(^|\.)openverse\.org$/, /^ccmixter\.org$/];
const MAX = 30 * 1024 * 1024;

function licOf(s) {
  s = String(s || "").toLowerCase();
  if (s.includes("creative commons 0") || s.includes("publicdomain/zero") || s === "cc0" || s.includes("pdm") || s.includes("publicdomain/mark")) return "CC0";
  if (s.includes("noncommercial") || s.includes("by-nc") || s.includes("/nc") || s.startsWith("by-nc")) return "NC";
  if (s.includes("sampling")) return "NC";
  if (s.includes("by-sa")) return "CC BY-SA";
  if (s.includes("by-nd")) return "CC BY-ND";
  if (s === "by" || s.includes("attribution") || s.includes("/by/")) return "CC BY";
  return "";
}

async function viaFreesound(key, q, page) {
  const p = new URLSearchParams({
    query: q,
    page: String(page),
    page_size: "30",
    fields: "id,name,username,license,duration,previews,url",
    filter: 'license:("Creative Commons 0" OR "Attribution")',
    token: key,
  });
  if (!q) p.set("sort", "downloads_desc");
  let r = await fetch("https://freesound.org/apiv2/search/?" + p);
  if (r.status === 404) r = await fetch("https://freesound.org/apiv2/search/text/?" + p);
  if (!r.ok) throw new Error("freesound " + r.status);
  const j = await r.json();
  return {
    total: j.count || 0,
    more: !!j.next,
    items: (j.results || []).map((x) => ({
      id: "fs" + x.id,
      title: String(x.name || "").replace(/\.(wav|mp3|aiff?|flac|ogg)$/i, ""),
      author: x.username || "",
      src: "Freesound",
      dur: Math.round((x.duration || 0) * 10) / 10,
      lic: licOf(x.license),
      page: x.url || "",
      audio: (x.previews && (x.previews["preview-hq-mp3"] || x.previews["preview-lq-mp3"])) || "",
    })).filter((x) => x.audio && x.lic && x.lic !== "NC"),
  };
}

async function viaOpenverse(q, page) {
  const p = new URLSearchParams({ q: q || "sound effect", page: String(page), page_size: "20", license_type: "commercial", category: "sound_effect", mature: "false" });
  const r = await fetch("https://api.openverse.org/v1/audio/?" + p, { headers: { "User-Agent": "SahnaOvozi/1.0 (https://sahna-ovozi.pages.dev)" } });
  if (!r.ok) throw new Error("openverse " + r.status);
  const j = await r.json();
  return {
    total: j.result_count || 0,
    more: (j.page || page) < (j.page_count || 0),
    items: (j.results || []).map((x) => ({
      id: "ov" + x.id,
      title: String(x.title || "").replace(/\.(wav|mp3|aiff?|flac|ogg)$/i, ""),
      author: x.creator || "",
      src: x.source ? x.source.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()) : "Openverse",
      dur: Math.round((x.duration || 0) / 100) / 10,
      lic: licOf(x.license),
      page: x.foreign_landing_url || "",
      audio: x.url || "",
    })).filter((x) => x.audio && x.lic && x.lic !== "NC"),
  };
}

async function search(env, q, page) {
  if (env.FREESOUND_KEY) {
    try { return await viaFreesound(env.FREESOUND_KEY, q, page); } catch (_) { /* Openverse'ga o'tadi */ }
  }
  return await viaOpenverse(q, page);
}

async function proxyAudio(raw, ctx) {
  let u;
  try { u = new URL(raw); } catch { return out({ error: "bad", msg: "Manzil noto'g'ri" }, 400, "no-store"); }
  if (u.protocol !== "https:" || !HOSTS.some((h) => h.test(u.hostname))) return out({ error: "bad", msg: "Bu manzilga ruxsat yo'q" }, 400, "no-store");
  const cache = caches.default, ck = new Request("https://sfx-cache.local/a?" + encodeURIComponent(u.href));
  const hit = await cache.match(ck);
  if (hit) return hit;
  const r = await fetch(u.href, { headers: { "User-Agent": "SahnaOvozi/1.0" }, redirect: "follow" });
  if (!r.ok) return out({ error: "src", msg: "Manba javob bermadi (" + r.status + ")" }, 502, "no-store");
  const len = +r.headers.get("content-length") || 0;
  if (len > MAX) return out({ error: "big", msg: "Fayl juda katta" }, 413, "no-store");
  const buf = await r.arrayBuffer();
  if (buf.byteLength > MAX) return out({ error: "big", msg: "Fayl juda katta" }, 413, "no-store");
  let type = r.headers.get("content-type") || "";
  if (!/^audio\//.test(type)) type = /\.ogg(\?|$)/i.test(u.pathname) ? "audio/ogg" : /\.wav(\?|$)/i.test(u.pathname) ? "audio/wav" : "audio/mpeg";
  const res = new Response(buf, { headers: { "Content-Type": type, "Cache-Control": "public, max-age=604800", ...CORS } });
  ctx.waitUntil(cache.put(ck, res.clone()));
  return res;
}

export async function onRequestGet(ctx) {
  const { request, env } = ctx;
  try {
    const url = new URL(request.url), sp = url.searchParams;
    if (sp.get("get")) return await proxyAudio(sp.get("get"), ctx);
    const cat = sp.get("cat") || "";
    const q = (sp.get("q") || "").trim().slice(0, 120) || CATS[cat] || "";
    const page = Math.max(1, Math.min(50, parseInt(sp.get("page") || "1", 10) || 1));
    const cache = caches.default, ck = new Request("https://sfx-cache.local/s?" + encodeURIComponent(q + "|" + page + "|" + (env.FREESOUND_KEY ? 1 : 0)));
    const hit = await cache.match(ck);
    if (hit) return hit;
    const data = await search(env, q, page);
    const res = out({ q, page, ...data, via: env.FREESOUND_KEY ? "freesound" : "openverse" });
    ctx.waitUntil(cache.put(ck, res.clone()));
    return res;
  } catch (e) {
    return out({ error: "server", msg: "Online bank vaqtincha ishlamayapti: " + String((e && e.message) || e).slice(0, 120) }, 502, "no-store");
  }
}
