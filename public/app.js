import { $, el, wib, api, renderFacts, SOURCE, DISCLAIMER } from "/common.js";

let map = null, group = null, villages = [], volcanoes = [], mapCfg = null;
const overlays = [];

async function init() {
  const [st, vs, vl, mc] = await Promise.all([api("/api/state"), api("/api/villages"), api("/api/volcanoes"), api("/api/map")]);
  villages = vs.items; volcanoes = vl.items.filter((i) => i.hasReport); mapCfg = mc;
  const live = st.status.lastRefresh && Date.now() - Date.parse(st.status.lastRefresh) < 30 * 60e3;
  const mode = $("mode");
  mode.className = "mode " + (live ? "live" : "arsip");
  mode.textContent = live
    ? `Data langsung dari MAGMA, diperbarui ${wib(st.status.lastRefresh)}.`
    : `Mode arsip: data MAGMA terakhir diambil ${wib(vl.fetchedAt)}. Bukan kondisi terkini.`;
  renderLevels(vl);
  const ds = $("desa"), gs = $("gunung");
  ds.append(new Option("Tanpa desa (lihat gunung saja)", ""));
  for (const v of villages) ds.append(new Option(`${v.name} (${v.kab})`, v.id));
  for (const g of [...volcanoes].sort((a, b) => b.level - a.level || a.name.localeCompare(b.name)))
    gs.append(new Option(`${g.name}: ${g.status}`, g.code));
  ds.value = villages[0]?.id ?? "";
  ds.addEventListener("change", syncVillage);
  gs.addEventListener("change", refreshAll);
  buildLayerControls();
  syncVillage();
  loadFeeds();
}

function syncVillage() {
  const v = villages.find((x) => x.id === $("desa").value);
  if (v) $("gunung").value = v.volcano;
  refreshAll();
}

function renderLevels(vl) {
  const box = $("levels"); box.replaceChildren();
  for (const lvl of [4, 3, 2, 1]) {
    const names = vl.items.filter((i) => i.level === lvl).map((i) => i.name);
    const row = el("div", "row chips");
    row.append(el("span", `badge lv${lvl}`, `Level ${lvl}`));
    row.append(el("span", "meta", lvl === 1 ? `${names.length} gunung api` : names.length ? names.join(", ") : "Tidak ada"));
    box.append(row);
  }
}

async function refreshAll() {
  const code = $("gunung").value, vid = $("desa").value;
  const box = $("kartu");
  try {
    const d = await api(`/api/volcano/${encodeURIComponent(code)}${vid ? `?village=${encodeURIComponent(vid)}` : ""}`);
    renderFacts(d, box);
  } catch { box.textContent = "Data gunung ini belum tersedia."; }
  updateMap(villages.find((x) => x.id === vid), volcanoes.find((x) => x.code === code));
}

function buildLayerControls() {
  const box = $("layers");
  mapCfg.layers.forEach((l, i) => {
    const lab = el("label", "row");
    const cb = document.createElement("input");
    cb.type = "checkbox"; cb.checked = i < 2;
    cb.addEventListener("change", applyLayers);
    lab.append(cb, el("span", "", l.label));
    box.append(lab);
    overlays.push({ cfg: l, cb, layer: null });
  });
}

function applyLayers() {
  if (!map) return;
  const legend = $("legend"); legend.replaceChildren();
  for (const o of overlays) {
    if (o.cb.checked) {
      if (!o.layer) {
        o.layer = L.tileLayer.wms(mapCfg.base, { layers: o.cfg.name, format: "image/png", transparent: true, version: "1.1.1", opacity: 0.65, updateWhenIdle: true, keepBuffer: 1 });
        o.layer.on("tileerror", () => { $("mapnote").textContent = "Sebagian lapisan belum tersedia atau gagal dimuat. " + noteText(); });
      }
      o.layer.addTo(map);
      const img = document.createElement("img");
      img.src = o.cfg.legend; img.alt = `Legenda ${o.cfg.label}`; img.loading = "lazy";
      legend.append(img);
    } else if (o.layer) map.removeLayer(o.layer);
  }
}

const noteText = () => `Lapisan peta: ${SOURCE}, dimuat ${wib(new Date().toISOString())}. ${DISCLAIMER} Peta dasar Â© OpenStreetMap contributors, ©© CARTO.`;

function updateMap(v, g) {
  if (!map) {
    map = L.map("map", { minZoom: 7, maxZoom: 14 });
    L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}", { attribution: "Â© OpenStreetMap contributors, ©© CARTO", maxZoom: 14 }).addTo(map);
    group = L.layerGroup().addTo(map);
    applyLayers();
  }
  group.clearLayers();
  const pts = [];
  if (g && Number.isFinite(g.lat)) {
    L.circleMarker([g.lat, g.lon], { radius: 8, color: "#c0392b", fillOpacity: 0.9 }).bindTooltip(`Puncak G. ${g.name}`).addTo(group);
    pts.push([g.lat, g.lon]);
  }
  if (v) {
    L.circleMarker([v.lat, v.lon], { radius: 7, color: "#0b6bcb", fillOpacity: 0.9 }).bindTooltip(v.name).addTo(group);
    pts.push([v.lat, v.lon]);
  }
  if (pts.length === 1) { map.setView(pts[0], 11); map.setMaxBounds(L.latLng(pts[0]).toBounds(200000)); }
  else if (pts.length > 1) { const b = L.latLngBounds(pts); map.setMaxBounds(b.pad(8)); map.fitBounds(b.pad(0.4), { maxZoom: 12 }); }
  $("mapnote").textContent = noteText();
}

async function loadFeeds() {
  try {
    const f = await api("/api/feed");
    const cap = $("cap"); cap.replaceChildren();
    for (const e of f.cap.entries) {
      const row = el("div");
      row.append(el("strong", "", e.title), el("div", "meta", `${wib(e.updated)}. ${e.summary}`));
      if (e.link) { const a = el("a", "", "Lihat pesan CAP (XML)"); a.href = e.link; a.target = "_blank"; a.rel = "noopener noreferrer"; row.append(a); }
      cap.append(row);
    }
    cap.append(el("p", "meta", `Sumber: ${SOURCE} (CAP). Diambil ${wib(f.cap.fetchedAt)}. ${DISCLAIMER}`));
    const pr = $("press"); pr.replaceChildren();
    for (const x of f.press.items) {
      const row = el("div");
      row.append(el("strong", "", x.title), el("div", "meta", `${wib(x.date)}${x.volcano ? ` Â· ${x.volcano}` : ""}`));
      if (x.url) { const a = el("a", "", "Baca di sumber"); a.href = x.url; a.target = "_blank"; a.rel = "noopener noreferrer"; row.append(a); }
      pr.append(row);
    }
    pr.append(el("p", "meta", `Sumber: ${SOURCE}. Diambil ${wib(f.press.fetchedAt)}. ${DISCLAIMER}`));
  } catch { $("cap").textContent = "Belum tersedia."; }
}

init();