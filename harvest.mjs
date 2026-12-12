import fs from "node:fs";

// baca .env sederhana (tanpa library)
if (fs.existsSync(".env")) {
  for (const line of fs.readFileSync(".env", "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const BASE = "https://vsi.esdm.go.id/data";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync("data", { recursive: true });

async function getToken() {
  if (fs.existsSync("data/token.json")) {
    return JSON.parse(fs.readFileSync("data/token.json", "utf8")).token;
  }
  const { APP_ID, APP_SECRET } = process.env;
  if (!APP_ID || !APP_SECRET) throw new Error("APP_ID / APP_SECRET belum ada di .env");
  const url = `${BASE}/api/login/stakeholder?app_id=${encodeURIComponent(APP_ID)}&secret_key=${encodeURIComponent(APP_SECRET)}`;
  const res = await fetch(url, { method: "POST" });
  if (!res.ok) {
    const retry = res.headers.get("retry-after");
    throw new Error(`Login gagal: HTTP ${res.status}` + (retry ? ` (coba lagi ${retry} detik)` : ""));
  }
  const j = await res.json();
  fs.writeFileSync("data/token.json", JSON.stringify({
    token: j.token, expired_at: j.expired_at, days_remaining: j.days_remaining,
    saved_at: new Date().toISOString(),
  }));
  console.log("Login OK. expired_at:", j.expired_at, "| days_remaining:", j.days_remaining);
  return j.token;
}

async function api(token, path, file) {
  const res = await fetch(BASE + path, { headers: { Authorization: `Bearer ${token}` } });
  console.log(res.status, path);
  if (res.status === 429) {
    console.log("  kena batas, Retry-After:", res.headers.get("retry-after"));
    process.exit(1);
  }
  if (res.status === 401) {
    console.log("  token ditolak. Hapus data/token.json, lalu coba lagi SETELAH 1 jam.");
    process.exit(1);
  }
  if (!res.ok) return null;
  const body = await res.json();
  fs.writeFileSync(`data/${file}`, JSON.stringify({
    fetched_at: new Date().toISOString(), source_path: path, body,
  }));
  await sleep(1500);
  return body;
}

const token = await getToken();

const status = await api(token, "/api/v2/volcano/list/status-date", "status-date.json");
if (status) {
  for (const lv of status.latest) {
    const names = lv.level >= 2
      ? lv.daftar_gunungapi.map((g) => `${g.name} (${g.date})`).join(", ")
      : "";
    console.log(lv.status, "-", lv.jumlah, "gunung", names);
  }
}

await api(token, "/api/v2/volcano/ven/latest", "ven-latest.json");
await api(token, "/api/v2/volcano/vona/latest", "vona-latest.json");
for (const code of ["SMR", "KRA"]) {
  await api(token, `/api/v2/volcano/var/${code}`, `var-${code}.json`);
}

// feed CAP (publik, tanpa token)
const cap = await fetch(`${BASE}/api/public/cap/feed`);
fs.writeFileSync("data/cap-feed.xml", await cap.text());
console.log(cap.status, "cap feed");
console.log("Selesai. Isi folder data/:", fs.readdirSync("data").join(", "));