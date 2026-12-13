import fs from "node:fs";
import path from "node:path";
import { cfg } from "./config.mjs";
import { getDb, saveDb } from "./store.mjs";

const SOURCE = "MAGMA Indonesia, PVMBG";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ageHours = (iso) => (iso ? (Date.now() - Date.parse(iso)) / 36e5 : Infinity);
const safeUrl = (u) => (typeof u === "string" && u.startsWith("https://magma.esdm.go.id/") ? u : "");
const strip = (s) => String(s ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const clip = (s, n) => (s.length > n ? s.slice(0, n) + "…" : s);
const dayWib = (back) => new Date(Date.now() + 7 * 36e5 - back * 864e5).toISOString().slice(0, 10);

function readSnap(file) {
  for (const dir of [cfg.dataDir, cfg.seedDir]) {
    try { return JSON.parse(fs.readFileSync(path.join(dir, file), "utf8")); } catch {}
  }
  return null;
}

function km(a, b, c, d) {
  const t = (x) => (x * Math.PI) / 180;
  const h = Math.sin(t(c - a) / 2) ** 2 + Math.cos(t(a)) * Math.cos(t(c)) * Math.sin(t(d - b) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

// ---------- rencana pengambilan data (butuh token) ----------
export function extraPlan() {
  const s = dayWib(30), e = dayWib(0);
  return [
    [`/api/v2/ground-movement/filter?start_date=${s}&end_date=${e}&page=1`, "ground.json"],
    [`/api/v2/earthquake-tsunami/filter?start_date=${s}&end_date=${e}&page=1`, "quake.json"],
  ];
}

// ---------- kejadian ----------
const mapGround = (x) => ({
  id: x.id, judul: String(x.judul ?? ""), time: x.local_datetime, tz: x.time_zone,
  lat: x.latitude, lon: x.longitude,
  lokasi: [x.kelurahan, x.kecamatan, x.kabupaten_kota, x.provinsi].filter(Boolean).join(", "),
  deskripsi: String(x.deskripsi ?? ""), rekomendasi: x.rekomendasi ? String(x.rekomendasi) : null,
  url: safeUrl(x.share?.url),
});
const mapQuake = (x) => ({
  id: x.id, judul: String(x.judul ?? ""), time: x.local_datetime, tz: x.time_zone,
  magnitude: x.magnitude, kedalaman: x.kedalaman, lat: x.latitude, lon: x.longitude,
  lokasi: String(x.lokasi ?? ""), intensitas: x.intensitas ?? null, tsunami: x.berpotensi_tsunami === true,
  rekomendasi: clip(strip(x.rekomendasi), 500), url: safeUrl(x.share?.url),
});

export function events(villageId) {
  const v = getDb().villages.find((x) => x.id === villageId) || null;
  const build = (file, map) => {
    const s = readSnap(file);
    let items = (s?.body?.data ?? []).map(map);
    if (v) {
      items = items
        .map((e) => ({ ...e, distanceKm: Number.isFinite(e.lat) && Number.isFinite(e.lon) ? Math.round(km(v.lat, v.lon, e.lat, e.lon)) : null }))
        .sort((a, b) => (a.distanceKm ?? 1e9) - (b.distanceKm ?? 1e9));
    }
    return { fetchedAt: s?.fetched_at ?? null, stale: ageHours(s?.fetched_at) > cfg.staleHours, items: items.slice(0, 6) };
  };
  return { village: v ? v.name : null, ground: build("ground.json", mapGround), quake: build("quake.json", mapQuake) };
}

// ---------- profil bahaya titik (publik, tanpa token) ----------
const geoCache = new Map();
export async function hazardAt(lat, lng) {
  const la = Math.round(lat * 1000) / 1000, lo = Math.round(lng * 1000) / 1000;
  const key = `${la},${lo}`;
  const c = geoCache.get(key);
  if (c && Date.now() - c.t < 6 * 36e5) return c.v;
  const res = await fetch(`${cfg.base}/api/public/geohazard/my-location?lat=${la}&lng=${lo}`, {
    signal: AbortSignal.timeout(15000), headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const d = (await res.json()).data ?? {};
  const v = {
    fetchedAt: new Date().toISOString(), lat: la, lng: lo,
    provinsi: d.provinsi ?? null, kab_kota: d.kab_kota ?? null,
    volcano: d.volcano ? { nama: d.volcano.namobj, level: d.volcano.indga, remark: d.volcano.remark } : null,
    advisory: d.volcano_advisory ? { nama: d.volcano_advisory.namobj ?? null, remark: d.volcano_advisory.remark ?? "" } : null,
    ground: d.ground_movement ? { level: d.ground_movement.unsur, keterangan: d.ground_movement.keterangan, wilayah: d.ground_movement.wilayah } : null,
    quake: d.earthquake ? { kelas: d.earthquake.kelas, intensitas: d.earthquake.namobj } : null,
    tsunami: d.tsunami ? { level: d.tsunami.unsur, wilayah: d.tsunami.wilayah, tahun: d.tsunami.tahun } : null,
  };
  if (geoCache.size > 500) geoCache.clear();
  geoCache.set(key, { t: Date.now(), v });
  return v;
}

export async function ensureProfile(v) {
  if (v.profile && ageHours(v.profile.fetchedAt) < 24 * 7) return;
  v.profile = await hazardAt(v.lat, v.lon);
  saveDb();
}

export async function profileAll() {
  for (const v of getDb().villages) {
    try { await ensureProfile(v); } catch {}
    await sleep(1500);
  }
}

export function profileLine(p) {
  if (!p) return "";
  const parts = [];
  if (p.volcano) parts.push(`KRB gunung api G. ${p.volcano.nama} tingkat ${p.volcano.level}`);
  if (p.ground) parts.push(`kerentanan gerakan tanah ${p.ground.level}`);
  if (p.quake) parts.push(p.quake.kelas);
  if (p.tsunami) parts.push(`KRB tsunami ${p.tsunami.level}`);
  if (!parts.length) return "";
  const when = new Date(p.fetchedAt).toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "long", year: "numeric" });
  return `Zona di titik desa menurut peta PVMBG: ${parts.join("; ")}. (Sumber: ${SOURCE}, diambil ${when})`;
}