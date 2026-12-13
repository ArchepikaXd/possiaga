import fs from "node:fs";

const BLOCK = `<section>
      <h2>Profil bahaya titik desa dan cek lokasi</h2>
      <div id="profil" class="card">Memuat…</div>
      <div class="row">
        <button id="geo" type="button">Cek lokasi saya</button>
        <input id="lat" type="number" step="any" placeholder="Lintang" aria-label="Lintang">
        <input id="lng" type="number" step="any" placeholder="Bujur" aria-label="Bujur">
        <button id="cek" class="sec" type="button">Cek koordinat</button>
      </div>
      <p class="meta">Koordinat dikirim ke server PosSiaga lalu ke layanan publik PVMBG; tidak disimpan.</p>
      <div id="hasil" class="card" hidden></div>
    </section>
    <section><h2>Kejadian gerakan tanah terbaru (tanggapan PVMBG)</h2><div id="ground" class="list"></div></section>
    <section><h2>Kajian gempa bumi terbaru (PVMBG)</h2><div id="quake" class="list"></div></section>
    `;
const CAP = '<section><h2>Peringatan CAP terbaru</h2><div id="cap" class="list"></div></section>';
const ROUTES = `if (p === "/api/map") return json(res, 200, magma.wmsLayers());
      if (p === "/api/events") return json(res, 200, hz.events(url.searchParams.get("village")));
      if (p === "/api/hazard") {
        if (limited("h:" + ip, 20, 60_000)) return json(res, 429, { error: "Terlalu banyak permintaan" });
        const lat = Number(url.searchParams.get("lat")), lng = Number(url.searchParams.get("lng"));
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -11.5 || lat > 6.5 || lng < 94.5 || lng > 141.5)
          return json(res, 400, { error: "Koordinat di luar wilayah Indonesia" });
        try { return json(res, 200, await hz.hazardAt(lat, lng)); }
        catch { return json(res, 502, { error: "Layanan PVMBG belum dapat dijangkau" }); }
      }`;

const edits = {
  "src/magma.mjs": [
    ['import { buildTexts } from "./packs.mjs";', 'import { buildTexts } from "./packs.mjs";\nimport { extraPlan } from "./hazard.mjs";'],
    ['if (!readSnap("volcano-list.json")) plan.push(["/api/v2/volcano/list", "volcano-list.json"]);',
     'if (!readSnap("volcano-list.json")) plan.push(["/api/v2/volcano/list", "volcano-list.json"]);\n    plan.push(...extraPlan());'],
  ],
  "src/packs.mjs": [
    ["const WIB = (iso) =>", 'import { profileLine } from "./hazard.mjs";\nconst WIB = (iso) =>'],
    ["const rekom = d.report.recommendation ||", "const prof = profileLine(village.profile);\n  const rekom = d.report.recommendation ||"],
    ['ven, dist, "",', 'ven, dist, prof, "",'],
  ],
  "src/server.mjs": [
    ['import * as magma from "./magma.mjs";', 'import * as magma from "./magma.mjs";\nimport * as hz from "./hazard.mjs";'],
    ['"Permissions-Policy": "geolocation=(), camera=(), microphone=()",', '"Permissions-Policy": "geolocation=(self), camera=(), microphone=()",'],
    ['if (p === "/api/map") return json(res, 200, magma.wmsLayers());', ROUTES],
    ["db.villages.push({ id: uid(4), name, kab, prov, lat, lon, volcano, kind });",
     "const nv = { id: uid(4), name, kab, prov, lat, lon, volcano, kind };\n        db.villages.push(nv);\n        hz.ensureProfile(nv).catch(() => {});"],
    ["magma.startJobs();", "magma.startJobs();\nhz.profileAll().catch(() => {});"],
  ],
  "public/index.html": [
    [CAP, BLOCK + CAP],
    ['<script type="module" src="/app.js"></script>', '<script type="module" src="/app.js"></script>\n  <script type="module" src="/hazard.js"></script>'],
  ],
};

let bad = 0;
for (const [file, list] of Object.entries(edits)) {
  let src = fs.readFileSync(file, "utf8");
  for (const [from, to] of list) {
    if (src.includes(to)) { console.log("sudah:", file); continue; }
    if (!src.includes(from)) { console.log("GAGAL:", file, "->", from.slice(0, 50)); bad++; continue; }
    src = src.replace(from, () => to);
  }
  fs.writeFileSync(file, src);
}
console.log(bad ? `${bad} edit GAGAL, kabari saya` : "Semua edit berhasil");