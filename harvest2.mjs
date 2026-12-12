import fs from "node:fs";

const BASE = "https://vsi.esdm.go.id/data";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const token = JSON.parse(fs.readFileSync("data/token.json", "utf8")).token;
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, "");

async function api(path, file) {
  const res = await fetch(BASE + path, { headers: { Authorization: `Bearer ${token}` } });
  console.log(res.status, path);
  if (res.status === 429 || res.status === 401) {
    console.log("  berhenti. Retry-After:", res.headers.get("retry-after"));
    process.exit(1);
  }
  await sleep(1500);
  if (!res.ok) return null;
  const body = await res.json();
  fs.writeFileSync(`data/${file}`, JSON.stringify({
    fetched_at: new Date().toISOString(), source_path: path, body,
  }));
  return body;
}

// bentuk respons daftar gunung belum kita lihat, jadi cari semua objek ber-ga_code
function collect(node, out = []) {
  if (Array.isArray(node)) node.forEach((n) => collect(n, out));
  else if (node && typeof node === "object") {
    if ("ga_code" in node) out.push(node);
    Object.values(node).forEach((v) => collect(v, out));
  }
  return out;
}

const status = JSON.parse(fs.readFileSync("data/status-date.json", "utf8")).body;
const targets = [];
for (const lv of status.latest)
  if (lv.level >= 2) for (const g of lv.daftar_gunungapi) targets.push(g.name);

const listBody = await api("/api/v2/volcano/list", "volcano-list.json");
const items = listBody ? collect(listBody) : [];
console.log("Gunung di daftar:", items.length);
if (items[0]) console.log("Contoh item:", JSON.stringify(items[0]).slice(0, 400));

const missing = [];
for (const name of targets) {
  const n = norm(name);
  const hit = items.find((it) =>
    Object.values(it).some((v) => typeof v === "string" && norm(v) === n));
  if (!hit) { missing.push(name); continue; }
  await api(`/api/v2/volcano/var/${hit.ga_code}`, `var-${hit.ga_code}.json`);
}
console.log("Nama tanpa kode:", missing.join(", ") || "-");

await api("/api/v2/volcano/ven?page=1", "ven-p1.json");
await api("/api/v2/volcano/ven?page=2", "ven-p2.json");
await api("/api/v2/press-release?limit=10", "press-release.json");
console.log("Selesai. Jumlah berkas di data/:", fs.readdirSync("data").length);