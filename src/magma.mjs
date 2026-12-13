import fs from "node:fs";
import path from "node:path";
import { cfg } from "./config.mjs";
import { getDb, saveDb, uid } from "./store.mjs";
import { buildTexts } from "./packs.mjs";
import { extraPlan } from "./hazard.mjs";

const MAGMA_WEB = "https://magma.esdm.go.id/";
const VSI_WEB = "https://vsi.esdm.go.id/";
const norm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ageHours = (iso) => (iso ? (Date.now() - Date.parse(iso)) / 36e5 : Infinity);
const safeUrl = (u, prefix) => (typeof u === "string" && u.startsWith(prefix) ? u : "");
const dec = (s) => String(s ?? "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const tag = (x, n) => dec(((x.match(new RegExp(`<${n}>([\\s\\S]*?)</${n}>`)) || [])[1] || "").trim());

export const state = { blockedUntil: 0, lastRefresh: null, lastError: null, running: false };
const isBlocked = () => Date.now() < state.blockedUntil;

// ---------- snapshot ----------
const cache = new Map();
function readSnap(file) {
  const c = cache.get(file);
  if (c && Date.now() - c.t < 4000) return c.v;
  let v = null;
  for (const dir of [cfg.dataDir, cfg.seedDir]) {
    try { v = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8")); break; } catch {}
  }
  cache.set(file, { t: Date.now(), v });
  return v;
}
function writeSnap(file, obj) {
  fs.mkdirSync(cfg.dataDir, { recursive: true });
  const f = path.join(cfg.dataDir, file);
  fs.writeFileSync(f + ".tmp", JSON.stringify(obj));
  fs.renameSync(f + ".tmp", f);
}

export function getToken() {
  if (process.env.MAGMA_TOKEN) return process.env.MAGMA_TOKEN.trim();
  try { return JSON.parse(fs.readFileSync(path.join(cfg.dataDir, "token.json"), "utf8")).token || null; } catch { return null; }
}

export function status() {
  return {
    refreshEnabled: cfg.refreshOn && !!getToken(),
    blocked: isBlocked(),
    lastRefresh: state.lastRefresh,
    lastError: state.lastError,
    capFetchedAt: readSnap("cap-feed.json")?.fetched_at ?? null,
  };
}

// ---------- data publik hasil olahan ----------
function collect(node, out = []) {
  if (Array.isArray(node)) node.forEach((n) => collect(n, out));
  else if (node && typeof node === "object") {
    if ("ga_code" in node) out.push(node);
    Object.values(node).forEach((v) => collect(v, out));
  }
  return out;
}

export function volcanoList() {
  const status = readSnap("status-date.json");
  const list = readSnap("volcano-list.json");
  if (!status || !list) return { fetchedAt: null, stale: true, items: [] };
  const byName = new Map(collect(list.body).map((it) => [norm(it.ga_nama_gapi), it]));
  const items = [];
  for (const lv of status.body.latest)
    for (const g of lv.daftar_gunungapi) {
      const it = byName.get(norm(g.name));
      if (!it) continue;
      items.push({
        code: it.ga_code, name: g.name, level: lv.level, status: lv.status, since: g.date,
        lat: it.ga_lat_gapi, lon: it.ga_lon_gapi, kab: it.ga_kab_gapi, prov: it.ga_prov_gapi,
        hasReport: !!readSnap(`var-${it.ga_code}.json`),
      });
    }
  return { fetchedAt: status.fetched_at, stale: ageHours(status.fetched_at) > cfg.staleHours, items };
}

function latestVen(code) {
  const c = [];
  const one = readSnap("ven-latest.json");
  if (one?.body?.data) c.push({ ...one.body.data, _f: one.fetched_at });
  for (const f of ["ven-p1.json", "ven-p2.json"]) {
    const s = readSnap(f);
    if (Array.isArray(s?.body?.data)) c.push(...s.body.data.map((x) => ({ ...x, _f: s.fetched_at })));
  }
  return c.filter((v) => v.code_ga === code).sort((a, b) => Date.parse(b.iso_datetime) - Date.parse(a.iso_datetime))[0] || null;
}

function haversine(a, b, c, d) {
  const t = (x) => (x * Math.PI) / 180;
  const h = Math.sin(t(c - a) / 2) ** 2 + Math.cos(t(a)) * Math.cos(t(c)) * Math.sin(t(d - b) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export function volcanoDetail(code, village = null) {
  const vl = volcanoList();
  const info = vl.items.find((i) => i.code === code);
  const v = readSnap(`var-${code}.json`);
  const first = v?.body?.data?.[0];
  if (!info || !first) return null;
  const lap = first.laporan_terakhir || {};
  const ven = latestVen(code);
  const vr = readSnap("vona-latest.json");
  const vona = vr?.body?.data?.code_id === code ? vr.body.data : null;
  const age = Math.max(ageHours(vl.fetchedAt), ageHours(v.fetched_at));
  return {
    code, name: info.name, level: info.level, status: info.status, since: info.since,
    location: first.gunung_api?.deskripsi ?? "", lat: info.lat, lon: info.lon,
    report: {
      period: String(first.share?.description ?? "").replace(/\s*https?:\/\/\S+/g, "").trim(),
      noticenumber: lap.noticenumber ?? "",
      recommendation: String(lap.rekomendasi ?? "").replace(/\r\n/g, "\n").trim(),
      visual: lap.visual?.deskripsi ?? "",
      quakes: Array.isArray(lap.gempa?.deskripsi) ? lap.gempa.deskripsi.map((s) => String(s).trim()) : [],
      magmaUrl: safeUrl(first.share?.url, MAGMA_WEB),
    },
    ven: ven && {
      id: ven.id, localDatetime: ven.local_datetime, timeZone: ven.time_zone, tingkat: ven.tingkat_aktivitas,
      visual: ven.deskripsi?.visual ?? "", magmaUrl: safeUrl(ven.share?.url, MAGMA_WEB), fetchedAt: ven._f,
    },
    vona: vona && {
      noticenumber: vona.noticenumber, issued: vona.issued, color: vona.cu_code,
      description: vona.description, url: safeUrl(vona.share?.url, MAGMA_WEB),
    },
    statusFetchedAt: vl.fetchedAt, reportFetchedAt: v.fetched_at,
    stale: age > cfg.staleHours, ageHours: Math.round(age * 10) / 10,
    village: village ? { id: village.id, name: village.name, kab: village.kab, prov: village.prov, kind: village.kind } : null,
    distanceKm: village && Number.isFinite(info.lat) ? Math.round(haversine(village.lat, village.lon, info.lat, info.lon) * 10) / 10 : null,
  };
}

export function capFeed() {
  const s = readSnap("cap-feed.json");
  if (!s) return { fetchedAt: null, entries: [] };
  const entries = [...String(s.xml).matchAll(/<entry>([\s\S]*?)<\/entry>/g)].slice(0, 8).map(([, e]) => ({
    id: tag(e, "id"), title: tag(e, "title"), updated: tag(e, "updated"), summary: tag(e, "summary"),
    link: safeUrl(dec((e.match(/<link[^>]*href="([^"]+)"/) || [])[1] || ""), VSI_WEB),
  }));
  return { fetchedAt: s.fetched_at, entries };
}

export function pressItems() {
  const s = readSnap("press-release.json");
  const items = (s?.body?.data ?? []).slice(0, 6).map((x) => ({
    title: String(x.title ?? ""), date: x.date, volcano: x.volcano?.name ?? null, url: safeUrl(x.detail_url, VSI_WEB),
  }));
  return { fetchedAt: s?.fetched_at ?? null, items };
}

export function wmsLayers(now = new Date()) {
  const wib = new Date(now.getTime() + 7 * 3600e3);
  const y = wib.getUTCFullYear(), m = wib.getUTCMonth() + 1;
  const bulan = ["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"];
  const base = "https://vsi.esdm.go.id/data/api/public/geohazard/map-layer/wms";
  const defs = [
    ["KRB_GA_2023_KSP", "Kawasan Rawan Bencana Gunung Api (KRB 2023)"],
    ["ga_rek", "Zona Rekomendasi Gunung Api"],
    ["zkgt_indonesia", "Zona Kerentanan Gerakan Tanah"],
    [`prakiraan_${y}_${m}`, `Prakiraan Potensi Gerakan Tanah (${bulan[m - 1]} ${y})`],
    ["krb_gempa_bumi_indonesia", "KRB Gempa Bumi"],
    ["krb_tsunami_indonesia", "KRB Tsunami"],
    ["peta_potensi_tsunami_indonesia", "Peta Potensi Tsunami"],
  ];
  return {
    base, generatedAt: now.toISOString(),
    layers: defs.map(([n, label]) => ({
      name: `pmbgi:${n}`, label,
      legend: `${base}?service=WMS&version=1.1.1&request=GetLegendGraphic&layer=pmbgi:${n}&format=image/png`,
    })),
  };
}

// ---------- siaran ----------
export function createBroadcast(village, auto = false) {
  const d = volcanoDetail(village.volcano, village);
  if (!d) return null;
  const mode = d.stale ? "arsip" : "terkini";
  const b = {
    id: uid(6), villageId: village.id, createdAt: new Date().toISOString(), status: "draft",
    mode, auto, facts: d, texts: buildTexts(d, village, mode), recipients: [],
  };
  const db = getDb();
  db.broadcasts.unshift(b);
  db.broadcasts = db.broadcasts.slice(0, 60);
  saveDb();
  return b;
}

const watchedCodes = () => [...new Set(getDb().villages.map((v) => v.volcano))];

function detectChanges() {
  const db = getDb();
  const items = volcanoList().items;
  for (const code of watchedCodes()) {
    const info = items.find((i) => i.code === code);
    if (!info) continue;
    const sig = `${info.level}|${latestVen(code)?.id ?? ""}`;
    const prev = db.signatures[code];
    db.signatures[code] = sig;
    if (prev === undefined || prev === sig) continue;
    const levelChanged = prev.split("|")[0] !== String(info.level);
    for (const v of db.villages.filter((x) => x.volcano === code)) {
      const recent = db.broadcasts.some((b) => b.villageId === v.id && b.auto && Date.now() - Date.parse(b.createdAt) < 3 * 36e5);
      if (recent && !levelChanged) continue; // anti kelelahan peringatan
      createBroadcast(v, true);
    }
  }
  saveDb();
}

// ---------- pengambilan data ----------
async function fetchSave(p, file) {
  const res = await fetch(cfg.base + p, {
    headers: { Authorization: `Bearer ${getToken()}`, Accept: "application/json" },
    signal: AbortSignal.timeout(15000),
  });
  if ([401, 403, 429].includes(res.status)) {
    state.blockedUntil = Date.now() + (Number(res.headers.get("retry-after")) * 1000 || 3600e3);
    state.lastError = `HTTP ${res.status}`;
    throw new Error(`HTTP ${res.status}`);
  }
  if (!res.ok) { state.lastError = `HTTP ${res.status}`; return false; }
  writeSnap(file, { fetched_at: new Date().toISOString(), source_path: p, body: await res.json() });
  return true;
}

async function refreshCap() {
  const res = await fetch(`${cfg.base}/api/public/cap/feed`, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) return;
  writeSnap("cap-feed.json", { fetched_at: new Date().toISOString(), xml: await res.text() });
  cache.delete("cap-feed.json");
}

export async function refreshOnce() {
  if (state.running || isBlocked() || !getToken()) return;
  state.running = true;
  try {
    const plan = [
      ["/api/v2/volcano/list/status-date", "status-date.json"],
      ["/api/v2/volcano/ven/latest", "ven-latest.json"],
      ["/api/v2/volcano/ven?page=1", "ven-p1.json"],
      ["/api/v2/volcano/vona/latest", "vona-latest.json"],
      ["/api/v2/press-release?limit=10", "press-release.json"],
    ];
    for (const code of watchedCodes()) plan.push([`/api/v2/volcano/var/${code}`, `var-${code}.json`]);
    if (!readSnap("volcano-list.json")) plan.push(["/api/v2/volcano/list", "volcano-list.json"]);
    plan.push(...extraPlan());
    let ok = 0;
    for (const [p, f] of plan) {
      if (await fetchSave(p, f)) ok++;
      await sleep(1500);
    }
    if (ok) { state.lastRefresh = new Date().toISOString(); state.lastError = null; cache.clear(); detectChanges(); }
  } catch { /* status sudah dicatat di state */ }
  finally { state.running = false; }
}

export function startJobs() {
  detectChanges();
  refreshCap().catch(() => {});
  setInterval(() => refreshCap().catch(() => {}), cfg.capMin * 60e3).unref();
  if (cfg.refreshOn && getToken()) {
    refreshOnce();
    setInterval(refreshOnce, cfg.refreshMin * 60e3).unref();
  }
}