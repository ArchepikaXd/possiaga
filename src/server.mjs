import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { cfg } from "./config.mjs";
import { getDb, saveDb, uid } from "./store.mjs";
import * as magma from "./magma.mjs";
import * as hz from "./hazard.mjs";
import { initAuth, checkPassword, newSession, validSession, endSession, limited } from "./auth.mjs";

const PUB = path.resolve("public");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".png": "image/png", ".gif": "image/gif", ".svg": "image/svg+xml" };
const tileCache = new Map();
const SEC = {
  "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: https://vsi.esdm.go.id https://server.arcgisonline.com https://tile.openstreetmap.org https://*.tile.openstreetmap.org; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "geolocation=(self), camera=(), microphone=()",
  ...(cfg.secureCookie ? { "Strict-Transport-Security": "max-age=31536000" } : {}),
};
const CHANNELS = ["Pengeras suara masjid/mushola", "Grup WhatsApp warga", "Keliling ke rumah warga", "Radio komunitas", "Lainnya"];
const TEXT_OK = /^[\p{L}\p{N} .,'()\-\/]+$/u;

const send = (res, code, type, body, extra = {}) => { res.writeHead(code, { "Content-Type": type, ...SEC, ...extra }); res.end(body); };
const json = (res, code, obj, extra = {}) => send(res, code, "application/json; charset=utf-8", JSON.stringify(obj), { "Cache-Control": "no-store", ...extra });
const str = (v, max) => (typeof v === "string" && v.trim().length > 0 && v.trim().length <= max && TEXT_OK.test(v.trim()) ? v.trim() : null);
const num = (v, lo, hi) => (typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
const clientIp = (req) => (cfg.trustProxy ? String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() : "") || req.socket.remoteAddress || "?";

function readBody(req, max = 20000) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on("data", (c) => { size += c.length; if (size > max) { reject(new Error("Isi permintaan terlalu besar")); req.destroy(); } else chunks.push(c); });
    req.on("end", () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {}); } catch { reject(new Error("JSON tidak valid")); } });
    req.on("error", reject);
  });
}

function serveStatic(res, pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { return json(res, 400, { error: "Permintaan tidak valid" }); }
  if (rel === "/") rel = "/index.html";
  const full = path.resolve(path.join(PUB, rel));
  const type = TYPES[path.extname(full).toLowerCase()];
  if (!full.startsWith(PUB + path.sep) || !type || !fs.existsSync(full) || !fs.statSync(full).isFile())
    return json(res, 404, { error: "Tidak ditemukan" });
  send(res, 200, type, fs.readFileSync(full), { "Cache-Control": "no-cache" });
}

const summary = (b) => ({
  id: b.id, villageId: b.villageId, createdAt: b.createdAt, status: b.status, mode: b.mode, auto: b.auto,
  volcano: b.facts.name, level: b.facts.level, statusLabel: b.facts.status,
  recipients: b.recipients.length, acks: b.recipients.filter((r) => r.ack).length,
});

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://x");
    const p = url.pathname;
    const ip = clientIp(req);
    if (limited("g:" + ip, 400, 60_000)) return json(res, 429, { error: "Terlalu banyak permintaan" });
    if (req.method === "GET" && !p.startsWith("/api/")) return serveStatic(res, p);
    if (!p.startsWith("/api/")) return json(res, 404, { error: "Tidak ditemukan" });

    let body = {};
    if (req.method === "POST") {
      if (req.headers["x-ps"] !== "1" || !String(req.headers["content-type"] || "").includes("application/json"))
        return json(res, 403, { error: "Permintaan ditolak" });
      try { body = await readBody(req); } catch (e) { return json(res, 400, { error: e.message }); }
    } else if (req.method !== "GET") return json(res, 405, { error: "Metode tidak diizinkan" });

    const sid = (req.headers.cookie || "").split(";").map((s) => s.trim()).find((s) => s.startsWith("ps_sid="))?.slice(7);
    const isAdmin = validSession(sid);
    const db = getDb();
    let m;

    // ---------- publik ----------
    if (req.method === "GET") {
      if (p === "/api/state") return json(res, 200, { app: "PosSiaga", status: magma.status(), staleHours: cfg.staleHours, refreshMin: cfg.refreshMin, now: new Date().toISOString() });
      if (p === "/api/villages") return json(res, 200, { items: db.villages });
      if (p === "/api/volcanoes") return json(res, 200, magma.volcanoList());
      if ((m = p.match(/^\/api\/volcano\/([A-Z]{3})$/))) {
        const v = db.villages.find((x) => x.id === url.searchParams.get("village")) || null;
        const d = magma.volcanoDetail(m[1], v);
        return d ? json(res, 200, d) : json(res, 404, { error: "Data gunung belum tersedia" });
      }
      if (p === "/api/feed") return json(res, 200, { cap: magma.capFeed(), press: magma.pressItems() });
          const tm = p.match(/^\/api\/tiles\/(\d{1,2})\/(\d{1,6})\/(\d{1,6})\.png$/);
    if (req.method === "GET" && tm && +tm[1] <= 15) {
      const [, z, x, y] = tm, key = `${z}/${x}/${y}`;
      if (tileCache.has(key)) return send(res, 200, "image/png", tileCache.get(key), { "Cache-Control": "public, max-age=86400" });
      try {
        let r = await fetch(`https://tile.openstreetmap.org/${key}.png`, { headers: { "User-Agent": "PosSiaga-MAGMAHack2026/1.0 (+https://github.com/ArchepikaXd/possiaga)" }, signal: AbortSignal.timeout(5000) });
        if (!r.ok) r = await fetch(`https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${x}`, { signal: AbortSignal.timeout(5000) });
        if (!r.ok) return res.writeHead(502).end();
        const buf = Buffer.from(await r.arrayBuffer());
        if (tileCache.size >= 400) tileCache.delete(tileCache.keys().next().value);
        tileCache.set(key, buf);
        return send(res, 200, "image/png", buf, { "Cache-Control": "public, max-age=86400" });
      } catch { return res.writeHead(502).end(); }
    }
    if (p === "/api/map") return json(res, 200, magma.wmsLayers());
      if (p === "/api/events") return json(res, 200, hz.events(url.searchParams.get("village")));
      if (p === "/api/hazard") {
        if (limited("h:" + ip, 20, 60_000)) return json(res, 429, { error: "Terlalu banyak permintaan" });
        const lat = Number(url.searchParams.get("lat")), lng = Number(url.searchParams.get("lng"));
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -11.5 || lat > 6.5 || lng < 94.5 || lng > 141.5)
          return json(res, 400, { error: "Koordinat di luar wilayah Indonesia" });
        try { return json(res, 200, await hz.hazardAt(lat, lng)); }
        catch { return json(res, 502, { error: "Layanan PVMBG belum dapat dijangkau" }); }
      }
      if ((m = p.match(/^\/api\/r\/([a-f0-9]{32})$/))) {
        if (limited("r:" + ip, 60, 60_000)) return json(res, 429, { error: "Terlalu banyak permintaan" });
        for (const b of db.broadcasts) {
          const r = b.recipients.find((x) => x.token === m[1]);
          if (r && b.status === "terbit")
            return json(res, 200, { volunteer: r.name, village: b.facts.village, mode: b.mode, facts: b.facts, texts: b.texts, ack: r.ack || null, createdAt: b.createdAt });
        }
        return json(res, 404, { error: "Tautan tidak ditemukan" });
      }
      if (p === "/api/admin/me") return isAdmin ? json(res, 200, { ok: true }) : json(res, 401, { error: "Belum masuk" });
    }

    if (req.method === "POST") {
      if ((m = p.match(/^\/api\/r\/([a-f0-9]{32})\/ack$/))) {
        if (limited("r:" + ip, 60, 60_000)) return json(res, 429, { error: "Terlalu banyak permintaan" });
        const channel = CHANNELS.includes(body.channel) ? body.channel : null;
        if (!channel) return json(res, 400, { error: "Pilih saluran penyampaian" });
        for (const b of db.broadcasts) {
          const r = b.recipients.find((x) => x.token === m[1]);
          if (r && b.status === "terbit") {
            if (!r.ack) { r.ack = { at: new Date().toISOString(), channel }; saveDb(); }
            return json(res, 200, { ack: r.ack });
          }
        }
        return json(res, 404, { error: "Tautan tidak ditemukan" });
      }
      if (p === "/api/admin/login") {
        if (limited("l:" + ip, 8, 10 * 60_000)) return json(res, 429, { error: "Terlalu banyak percobaan. Coba lagi nanti." });
        if (!checkPassword(body.password)) return json(res, 401, { error: "Kata sandi salah" });
        const id = newSession();
        return json(res, 200, { ok: true }, { "Set-Cookie": `ps_sid=${id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${cfg.secureCookie ? "; Secure" : ""}` });
      }
    }

    // ---------- koordinator (wajib login) ----------
    if (p.startsWith("/api/admin/")) {
      if (!isAdmin) return json(res, 401, { error: "Perlu masuk sebagai koordinator" });
      if (req.method === "POST" && p === "/api/admin/logout") {
        endSession(sid);
        return json(res, 200, { ok: true }, { "Set-Cookie": "ps_sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0" });
      }
      if (req.method === "GET" && p === "/api/admin/data")
        return json(res, 200, {
          villages: db.villages, volunteers: db.volunteers, broadcasts: db.broadcasts.map(summary),
          cap: magma.capFeed(), status: magma.status(),
          volcanoes: magma.volcanoList().items.filter((i) => i.hasReport).map((i) => ({ code: i.code, name: i.name })),
          channels: CHANNELS,
        });
      if (req.method === "POST" && p === "/api/admin/village") {
        const name = str(body.name, 60), kab = str(body.kab, 60), prov = str(body.prov, 60);
        const lat = num(body.lat, -11.5, 6.5), lon = num(body.lon, 94, 141.5);
        const volcano = typeof body.volcano === "string" && /^[A-Z]{3}$/.test(body.volcano) ? body.volcano : null;
        const kind = ["desa", "pos pendakian", "sekolah"].includes(body.kind) ? body.kind : null;
        if (!name || !kab || !prov || lat === null || lon === null || !volcano || !kind || !magma.volcanoList().items.some((i) => i.code === volcano))
          return json(res, 400, { error: "Data desa tidak lengkap atau tidak valid" });
        if (db.villages.length >= 50) return json(res, 409, { error: "Batas jumlah desa tercapai" });
        const nv = { id: uid(4), name, kab, prov, lat, lon, volcano, kind };
        db.villages.push(nv);
        hz.ensureProfile(nv).catch(() => {});
        saveDb();
        return json(res, 200, { ok: true });
      }
      if (req.method === "POST" && p === "/api/admin/volunteer") {
        const name = str(body.name, 60);
        const v = db.villages.find((x) => x.id === body.villageId);
        if (!name || !v) return json(res, 400, { error: "Nama atau desa tidak valid" });
        if (db.volunteers.filter((x) => x.villageId === v.id).length >= 40) return json(res, 409, { error: "Batas relawan tercapai" });
        db.volunteers.push({ id: uid(4), villageId: v.id, name });
        saveDb();
        return json(res, 200, { ok: true });
      }
      if (req.method === "POST" && p === "/api/admin/broadcasts") {
        const v = db.villages.find((x) => x.id === body.villageId);
        if (!v) return json(res, 400, { error: "Desa tidak valid" });
        const b = magma.createBroadcast(v, false);
        return b ? json(res, 200, { id: b.id }) : json(res, 409, { error: "Data gunung belum tersedia" });
      }
      if ((m = p.match(/^\/api\/admin\/broadcasts\/([a-f0-9]{12})$/)) && req.method === "GET") {
        const b = db.broadcasts.find((x) => x.id === m[1]);
        return b ? json(res, 200, b) : json(res, 404, { error: "Siaran tidak ditemukan" });
      }
      if ((m = p.match(/^\/api\/admin\/broadcasts\/([a-f0-9]{12})\/publish$/)) && req.method === "POST") {
        const b = db.broadcasts.find((x) => x.id === m[1]);
        if (!b) return json(res, 404, { error: "Siaran tidak ditemukan" });
        if (b.status !== "draft") return json(res, 409, { error: "Siaran sudah terbit" });
        const vols = db.volunteers.filter((x) => x.villageId === b.villageId);
        if (!vols.length) return json(res, 409, { error: "Tambahkan relawan dulu" });
        b.recipients = vols.map((x) => ({ volunteerId: x.id, name: x.name, token: uid(16), ack: null }));
        b.status = "terbit"; b.publishedAt = new Date().toISOString();
        saveDb();
        return json(res, 200, { ok: true });
      }
    }
    return json(res, 404, { error: "Tidak ditemukan" });
  } catch (e) {
    console.error("[error]", e.message);
    json(res, 500, { error: "Kesalahan server" });
  }
});

const generated = initAuth();
if (generated) console.log(`[PosSiaga] Kata sandi koordinator (dibuat otomatis, tampil sekali): ${generated}`);
magma.startJobs();
hz.profileAll().catch(() => {});
server.listen(cfg.port, () => console.log(`[PosSiaga] berjalan di http://localhost:${cfg.port}`));