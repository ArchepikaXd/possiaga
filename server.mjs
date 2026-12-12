import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const PORT = Number(process.env.PORT) || 3000;
const STALE_HOURS = 8;
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, "");
const ageHours = (iso) => (Date.now() - new Date(iso).getTime()) / 36e5;

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(path.join("data", file), "utf8"));
  } catch {
    return null;
  }
}

function collect(node, out = []) {
  if (Array.isArray(node)) node.forEach((n) => collect(n, out));
  else if (node && typeof node === "object") {
    if ("ga_code" in node) out.push(node);
    Object.values(node).forEach((v) => collect(v, out));
  }
  return out;
}

function loadVolcanoes() {
  const status = readJson("status-date.json");
  const list = readJson("volcano-list.json");
  if (!status || !list) return { fetchedAt: null, items: [] };
  const byName = new Map(collect(list.body).map((it) => [norm(it.ga_nama_gapi), it]));
  const items = [];
  for (const lv of status.body.latest) {
    for (const g of lv.daftar_gunungapi) {
      const it = byName.get(norm(g.name));
      if (!it) continue;
      items.push({
        code: it.ga_code,
        name: g.name,
        level: lv.level,
        status: lv.status,
        since: g.date,
        hasReport: fs.existsSync(path.join("data", `var-${it.ga_code}.json`)),
      });
    }
  }
  return { fetchedAt: status.fetched_at, items };
}

function volcanoDetail(code) {
  const { fetchedAt: statusAt, items } = loadVolcanoes();
  const info = items.find((i) => i.code === code);
  const v = readJson(`var-${code}.json`);
  const first = v?.body?.data?.[0];
  if (!info || !first) return null;
  const lap = first.laporan_terakhir || {};
  const age = Math.max(ageHours(statusAt), ageHours(v.fetched_at));
  return {
    code,
    name: info.name,
    level: info.level,
    status: info.status,
    since: info.since,
    location: first.gunung_api?.deskripsi ?? "",
    report: {
      period: (first.share?.description ?? "").replace(/\s*https?:\/\/\S+/g, "").trim(),
      noticenumber: lap.noticenumber ?? "",
      recommendation: lap.rekomendasi ?? "",
      visual: lap.visual?.deskripsi ?? "",
      quakes: lap.gempa?.deskripsi ?? [],
      magmaUrl: first.share?.url ?? "",
    },
    statusFetchedAt: statusAt,
    reportFetchedAt: v.fetched_at,
    stale: age > STALE_HOURS,
    ageHours: Math.round(age * 10) / 10,
  };
}

const STATIC = {
  "/": ["index.html", "text/html; charset=utf-8"],
  "/app.js": ["app.js", "text/javascript; charset=utf-8"],
  "/style.css": ["style.css", "text/css; charset=utf-8"],
};
const SECURITY = {
  "Content-Security-Policy": "default-src 'self'; base-uri 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

function send(res, code, type, body) {
  res.writeHead(code, { "Content-Type": type, ...SECURITY });
  res.end(body);
}

http
  .createServer((req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (req.method !== "GET") return send(res, 405, "text/plain", "Metode tidak diizinkan");
    if (STATIC[url.pathname]) {
      const [file, type] = STATIC[url.pathname];
      return send(res, 200, type, fs.readFileSync(path.join("public", file)));
    }
    if (url.pathname === "/api/volcanoes")
      return send(res, 200, "application/json", JSON.stringify(loadVolcanoes()));
    const m = url.pathname.match(/^\/api\/volcano\/([A-Z]{3})$/);
    if (m) {
      const d = volcanoDetail(m[1]);
      return d
        ? send(res, 200, "application/json", JSON.stringify(d))
        : send(res, 404, "application/json", JSON.stringify({ error: "Data tidak tersedia" }));
    }
    send(res, 404, "text/plain", "Tidak ditemukan");
  })
  .listen(PORT, () => console.log(`PosSiaga jalan di http://localhost:${PORT}`));