import { $, el, wib, api, SOURCE, DISCLAIMER } from "/common.js";

const sel = $("desa");
const NOZONE = "Di luar zona pada peta PVMBG (bukan jaminan aman)";

function profile(box, p, title) {
  box.replaceChildren();
  if (!p) { box.append(el("p", "meta", "Profil titik desa belum tersedia (sedang diambil dari layanan PVMBG).")); return; }
  box.append(el("strong", "", title));
  const rows = [["KRB gunung api", p.volcano ? `G. ${p.volcano.nama}, tingkat ${p.volcano.level}. ${p.volcano.remark}` : NOZONE]];
  if (p.advisory) rows.push(["Overlay pemodelan (BUKAN level KRB)", p.advisory.remark]);
  rows.push(
    ["Gerakan tanah", p.ground ? `${p.ground.level}. ${p.ground.keterangan}` : NOZONE],
    ["Gempa bumi", p.quake ? `${p.quake.kelas}. ${p.quake.intensitas}` : NOZONE],
    ["Tsunami", p.tsunami ? `${p.tsunami.level}${p.tsunami.wilayah ? ", " + p.tsunami.wilayah : ""}` : NOZONE],
  );
  for (const [k, v] of rows) { const r = el("p"); r.append(el("strong", "", k + ": "), document.createTextNode(v)); box.append(r); }
  const prov = el("div", "prov");
  prov.append(
    el("p", "", `Wilayah: ${[p.kab_kota, p.provinsi].filter(Boolean).join(", ")}`),
    el("p", "", `Sumber: ${SOURCE}. Diambil ${wib(p.fetchedAt)}.`),
    el("p", "", DISCLAIMER),
  );
  box.append(prov);
}

function list(box, data, kind) {
  box.replaceChildren();
  if (data.stale) box.append(el("div", "stale", "DATA ARSIP: bukan kondisi terkini. Periksa langsung di MAGMA Indonesia."));
  if (!data.items.length) box.append(el("p", "meta", "Tidak ada kejadian pada snapshot 30 hari terakhir."));
  for (const e of data.items) {
    const row = el("div");
    const head = kind === "quake" ? `M ${e.magnitude}, kedalaman ${e.kedalaman} km. ${e.lokasi}` : e.judul;
    const dist = typeof e.distanceKm === "number" ? ` · ±${e.distanceKm} km dari desa (perhitungan aplikasi)` : "";
    row.append(el("strong", "", head), el("div", "meta", `${e.time} ${e.tz}${dist}`));
    if (kind === "quake") row.append(el("div", "", `${e.intensitas ? "Intensitas " + e.intensitas + ". " : ""}Berpotensi tsunami (menurut kajian PVMBG): ${e.tsunami ? "ya" : "tidak"}.`));
    else row.append(el("div", "", e.lokasi), el("div", "", e.deskripsi));
    if (e.rekomendasi) row.append(el("div", "rekom", "Rekomendasi resmi: " + e.rekomendasi));
    if (e.url) { const a = el("a", "", "Buka di MAGMA Indonesia"); a.href = e.url; a.target = "_blank"; a.rel = "noopener noreferrer"; row.append(a); }
    box.append(row);
  }
  box.append(el("p", "meta", `Sumber: ${SOURCE}. Snapshot diambil ${wib(data.fetchedAt)} (15 kejadian terbaru dalam 30 hari). ${DISCLAIMER}`));
}

async function refresh() {
  try {
    const villages = (await api("/api/villages")).items;
    const v = villages.find((x) => x.id === sel.value);
    profile($("profil"), v?.profile, v ? `Titik ${v.name}` : "Pilih desa di atas");
    const ev = await api(`/api/events?village=${encodeURIComponent(sel.value)}`);
    list($("ground"), ev.ground, "ground");
    list($("quake"), ev.quake, "quake");
  } catch { $("ground").textContent = "Belum tersedia."; }
}

async function check(lat, lng) {
  const box = $("hasil"); box.hidden = false; box.textContent = "Memeriksa…";
  try { profile(box, await api(`/api/hazard?lat=${lat}&lng=${lng}`), `Titik ${lat.toFixed(4)}, ${lng.toFixed(4)}`); }
  catch (e) { box.textContent = e.message; }
}

$("geo").addEventListener("click", () => {
  const box = $("hasil"); box.hidden = false;
  if (!navigator.geolocation) { box.textContent = "Peramban tidak mendukung lokasi."; return; }
  navigator.geolocation.getCurrentPosition(
    (p) => { $("lat").value = p.coords.latitude.toFixed(5); $("lng").value = p.coords.longitude.toFixed(5); check(p.coords.latitude, p.coords.longitude); },
    () => { box.textContent = "Izin lokasi ditolak. Isi koordinat secara manual."; },
  );
});
$("cek").addEventListener("click", () => {
  const la = parseFloat($("lat").value), lo = parseFloat($("lng").value);
  if (!Number.isFinite(la) || !Number.isFinite(lo)) { $("hasil").hidden = false; $("hasil").textContent = "Isi lintang dan bujur yang valid."; return; }
  check(la, lo);
});

sel.addEventListener("change", refresh);
new MutationObserver(refresh).observe(sel, { childList: true });
refresh();