export const $ = (id) => document.getElementById(id);
export function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
export const wib = (iso) =>
  iso ? new Date(iso).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) + " WIB" : "-";
export const SOURCE = "MAGMA Indonesia, PVMBG";
export const DISCLAIMER = "Aplikasi ini bukan kanal peringatan resmi PVMBG.";

export async function api(path, body) {
  const opt = body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json", "X-PS": "1" }, body: JSON.stringify(body) };
  const r = await fetch(path, opt);
  let data = null;
  try { data = await r.json(); } catch {}
  if (!r.ok) throw Object.assign(new Error(data?.error || `HTTP ${r.status}`), { status: r.status });
  return data;
}

export function renderFacts(d, box) {
  box.replaceChildren();
  if (d.stale) box.append(el("div", "stale", `DATA ARSIP: diambil ${d.ageHours} jam lalu. Bukan kondisi terkini. Periksa langsung di MAGMA Indonesia.`));
  const head = el("div", "head");
  head.append(el("h2", "", `Gunung ${d.name}`), el("span", `badge lv${d.level}`, d.status));
  box.append(head, el("p", "meta", `Tingkat aktivitas berlaku sejak ${d.since}. ${d.location}`));
  if (typeof d.distanceKm === "number" && d.village)
    box.append(el("p", "", `Jarak ${d.village.name} ke puncak: sekitar ${d.distanceKm} km (perhitungan aplikasi dari koordinat, bukan data resmi).`));
  box.append(
    el("h3", "", "Rekomendasi resmi (dikutip apa adanya)"),
    el("pre", "rekom", d.report.recommendation || "Tidak ada rekomendasi pada laporan terakhir."),
    el("p", "meta", `${d.report.period} Nomor laporan: ${d.report.noticenumber}`),
  );
  if (d.ven) box.append(el("p", "", `Letusan terakhir tercatat: ${d.ven.localDatetime} ${d.ven.timeZone}. ${d.ven.visual}`));
  if (d.vona) box.append(el("p", "", `VONA terbaru (${d.vona.noticenumber}, kode warna ${d.vona.color}): ${d.vona.description}`));
  const det = el("details");
  det.append(el("summary", "", "Pengamatan visual dan kegempaan"), el("p", "", d.report.visual));
  const ul = el("ul");
  for (const q of d.report.quakes) ul.append(el("li", "", q));
  det.append(ul);
  box.append(det);
  if (d.report.magmaUrl) {
    const a = el("a", "", "Buka laporan asli di MAGMA Indonesia");
    a.href = d.report.magmaUrl; a.target = "_blank"; a.rel = "noopener noreferrer";
    box.append(a);
  }
  const prov = el("div", "prov");
  prov.append(
    el("p", "", `Sumber: ${SOURCE}`),
    el("p", "", `Tingkat aktivitas diambil: ${wib(d.statusFetchedAt)}`),
    el("p", "", `Laporan diambil: ${wib(d.reportFetchedAt)}`),
    el("p", "", DISCLAIMER),
  );
  box.append(prov);
}