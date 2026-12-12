const $ = (id) => document.getElementById(id);

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

const wib = (iso) =>
  new Date(iso).toLocaleString("id-ID", {
    timeZone: "Asia/Jakarta", day: "numeric", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  }) + " WIB";

async function loadList() {
  const d = await (await fetch("/api/volcanoes")).json();
  const sel = $("pilih");
  const items = d.items
    .filter((i) => i.hasReport)
    .sort((a, b) => b.level - a.level || a.name.localeCompare(b.name));
  for (const i of items) {
    const o = el("option", "", `${i.name} (${i.status})`);
    o.value = i.code;
    sel.appendChild(o);
  }
  const start = items.find((i) => i.code === "SMR") || items[0];
  if (start) {
    sel.value = start.code;
    showCard(start.code);
  } else {
    $("kartu").textContent = "Belum ada data tersimpan.";
  }
  sel.addEventListener("change", () => showCard(sel.value));
}

async function showCard(code) {
  const box = $("kartu");
  box.textContent = "Memuat data…";
  const r = await fetch(`/api/volcano/${encodeURIComponent(code)}`);
  if (!r.ok) { box.textContent = "Data tidak tersedia."; return; }
  const d = await r.json();
  box.replaceChildren();

  if (d.stale) {
    box.appendChild(el("div", "stale",
      `DATA ARSIP: diambil ${d.ageHours} jam lalu. Jangan dipakai sebagai kondisi terkini; periksa langsung di MAGMA Indonesia.`));
  }
  const head = el("div", "head");
  head.appendChild(el("h2", "", `Gunung ${d.name}`));
  head.appendChild(el("span", `badge lv${d.level}`, d.status));
  box.appendChild(head);
  box.appendChild(el("p", "meta", `Tingkat aktivitas berlaku sejak ${d.since}. ${d.location}`));

  box.appendChild(el("h3", "", "Rekomendasi resmi (dikutip apa adanya)"));
  box.appendChild(el("pre", "rekom", d.report.recommendation || "Tidak ada rekomendasi pada laporan terakhir."));
  box.appendChild(el("p", "meta", `${d.report.period} Nomor laporan: ${d.report.noticenumber}`));

  const det = el("details");
  det.appendChild(el("summary", "", "Pengamatan visual dan kegempaan"));
  det.appendChild(el("p", "", d.report.visual));
  const ul = el("ul");
  for (const q of d.report.quakes) ul.appendChild(el("li", "", q.trim()));
  det.appendChild(ul);
  box.appendChild(det);

  if (d.report.magmaUrl.startsWith("https://magma.esdm.go.id/")) {
    const a = el("a", "", "Buka laporan asli di MAGMA Indonesia");
    a.href = d.report.magmaUrl;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    box.appendChild(a);
  }

  const prov = el("div", "prov");
  prov.appendChild(el("p", "", "Sumber: MAGMA Indonesia, PVMBG"));
  prov.appendChild(el("p", "", `Tingkat aktivitas diambil: ${wib(d.statusFetchedAt)}`));
  prov.appendChild(el("p", "", `Laporan diambil: ${wib(d.reportFetchedAt)}`));
  prov.appendChild(el("p", "", "Aplikasi ini bukan kanal peringatan resmi PVMBG."));
  box.appendChild(prov);
}

loadList();