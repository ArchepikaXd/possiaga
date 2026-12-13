import { $, el, wib, api, SOURCE, DISCLAIMER } from "/common.js";
const id = new URLSearchParams(location.search).get("b") || "";
$("print").addEventListener("click", () => window.print());
(async () => {
  const box = $("poster");
  if (!/^[a-f0-9]{12}$/.test(id)) { box.textContent = "Siaran tidak valid."; return; }
  try {
    const b = await api(`/api/admin/broadcasts/${id}`), f = b.facts;
    if (b.mode === "arsip") box.append(el("div", "stale", "ARSIP/SIMULASI: BUKAN KONDISI TERKINI"));
    box.append(el("h1", "", "INFORMASI RESMI"), el("h2", "", `Gunung ${f.name}`), el("span", `badge lv${f.level}`, f.status),
      el("p", "", `Untuk: ${f.village.name}, ${f.village.kab}. Berlaku sejak ${f.since}.`),
      el("h3", "", "Rekomendasi resmi (dikutip apa adanya)"), el("pre", "rekom", f.report.recommendation));
    const prov = el("div", "prov");
    prov.append(el("p", "", `Sumber: ${SOURCE}. Laporan ${f.report.noticenumber}.`), el("p", "", `Data diambil: ${wib(f.reportFetchedAt)}`),
      el("p", "", "Rujukan resmi: magma.esdm.go.id"), el("p", "", `${DISCLAIMER} Ikuti arahan BPBD dan pemerintah desa.`));
    box.append(prov);
  } catch (e) { box.textContent = e.message + ". Masuk dulu sebagai koordinator."; }
})();