import { $, el, wib, api, SOURCE, DISCLAIMER } from "/common.js";
let data = null;

const msg = (t) => ($("msg").textContent = t || "");
function cbtn(label, text) {
  const b = el("button", "sec", label); b.type = "button";
  b.addEventListener("click", () => navigator.clipboard.writeText(text).then(() => { b.textContent = "Tersalin"; setTimeout(() => (b.textContent = label), 1200); }));
  return b;
}
function show(on) { $("login").hidden = on; $("panel").hidden = !on; }

$("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault(); $("loginErr").textContent = "";
  try { await api("/api/admin/login", { password: $("pw").value }); $("pw").value = ""; await load(); show(true); }
  catch (err) { $("loginErr").textContent = err.message; }
});
$("logout").addEventListener("click", async () => { await api("/api/admin/logout", {}); show(false); });

$("volForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  try { await api("/api/admin/volunteer", { villageId: $("vsel").value, name: $("vname").value }); $("vname").value = ""; await load(); msg(""); } catch (err) { msg(err.message); }
});
$("vilForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await api("/api/admin/village", { name: $("n1").value, kab: $("n2").value, prov: $("n3").value, lat: parseFloat($("n4").value), lon: parseFloat($("n5").value), volcano: $("n6").value, kind: $("n7").value });
    e.target.reset(); await load(); msg("");
  } catch (err) { msg(err.message); }
});

async function load() {
  data = await api("/api/admin/data");
  const st = data.status;
  $("stat").textContent = st.refreshEnabled ? `Pengambilan data MAGMA aktif. Terakhir: ${wib(st.lastRefresh)}` : "Mode arsip: tidak ada token, memakai snapshot tersimpan.";
  const vb = $("villages"); vb.replaceChildren();
  const vsel = $("vsel"); vsel.replaceChildren();
  for (const v of data.villages) {
    const n = data.volunteers.filter((x) => x.villageId === v.id).length;
    const row = el("div", "row");
    row.append(el("strong", "", v.name), el("span", "meta", `${v.kind}, G. ${v.volcano}, ${n} relawan`));
    const b = el("button", "", "Buat Paket Siaga"); b.type = "button";
    b.addEventListener("click", () => makePack(v.id));
    row.append(b); vb.append(row);
    vsel.append(new Option(v.name, v.id));
  }
  const n6 = $("n6"); n6.replaceChildren();
  for (const g of data.volcanoes) n6.append(new Option(`${g.name} (${g.code})`, g.code));
  const bb = $("broadcasts"); bb.replaceChildren();
  for (const b of data.broadcasts) {
    const v = data.villages.find((x) => x.id === b.villageId);
    const row = el("div", "row");
    row.append(el("span", `badge lv${b.level}`, `L${b.level}`), el("strong", "", `${v?.name ?? b.villageId}: G. ${b.volcano}`),
      el("span", "meta", `${wib(b.createdAt)} · ${b.status}${b.mode === "arsip" ? " · ARSIP/SIMULASI" : ""}${b.auto ? " · draf otomatis" : ""}`));
    if (b.status === "terbit") { const p = document.createElement("progress"); p.max = b.recipients; p.value = b.acks; row.append(p, el("span", "meta", `${b.acks}/${b.recipients} konfirmasi`)); }
    const o = el("button", "sec", "Buka"); o.type = "button"; o.addEventListener("click", () => openBroadcast(b.id));
    row.append(o); bb.append(row);
  }
  if (!data.broadcasts.length) bb.append(el("p", "meta", "Belum ada siaran. Buat Paket Siaga dari daftar desa di atas."));
  const cap = $("cap"); cap.replaceChildren();
  for (const e of data.cap.entries) { const r = el("div"); r.append(el("strong", "", e.title), el("div", "meta", `${wib(e.updated)}. ${e.summary}`)); cap.append(r); }
  cap.append(el("p", "meta", `Sumber: ${SOURCE} (CAP). ${DISCLAIMER}`));
}

async function makePack(villageId) {
  try { const r = await api("/api/admin/broadcasts", { villageId }); msg(""); await load(); openBroadcast(r.id); } catch (e) { msg(e.message); }
}

async function openBroadcast(id) {
  const b = await api(`/api/admin/broadcasts/${id}`);
  const box = $("detail"); box.hidden = false; box.replaceChildren();
  box.append(el("h3", "", `Siaran ${b.facts.village?.name ?? ""}: G. ${b.facts.name}, ${b.facts.status}`));
  if (b.mode === "arsip") box.append(el("div", "stale", "DATA ARSIP: siaran ini otomatis berlabel ARSIP/SIMULASI dan tidak boleh dipakai sebagai kondisi terkini."));
  for (const [label, key] of [["Teks WhatsApp", "wa"], ["Naskah pengeras suara / radio komunitas", "speaker"], ["Teks pendek (SMS)", "sms"]]) {
    box.append(el("h3", "", label), el("pre", "txt", b.texts[key]));
    const row = el("div", "row"); row.append(cbtn("Salin", b.texts[key]));
    if (key === "wa") { const a = el("a", "", "Bagikan lewat WhatsApp"); a.href = `https://wa.me/?text=${encodeURIComponent(b.texts.wa)}`; a.target = "_blank"; a.rel = "noopener noreferrer"; row.append(a); }
    box.append(row);
  }
  const pa = el("a", "", "Buka poster cetak"); pa.href = `/poster.html?b=${b.id}`; pa.target = "_blank"; pa.rel = "noopener noreferrer"; box.append(pa);
  if (b.status === "draft") {
    const pb = el("button", "", "Terbitkan ke relawan"); pb.type = "button";
    pb.addEventListener("click", async () => { try { await api(`/api/admin/broadcasts/${b.id}/publish`, {}); await load(); openBroadcast(b.id); } catch (e) { msg(e.message); } });
    box.append(el("h3", "", "Status"), pb);
  } else {
    box.append(el("h3", "", "Relawan dan konfirmasi"));
    for (const r of b.recipients) {
      const row = el("div", "row");
      row.append(el("strong", "", r.name), el("span", "meta", r.ack ? `Sudah menyampaikan (${r.ack.channel}) ${wib(r.ack.at)}` : "Belum konfirmasi"), cbtn("Salin tautan", `${location.origin}/relawan.html?t=${r.token}`));
      box.append(row);
    }
  }
  box.scrollIntoView({ behavior: "smooth" });
}

(async () => { try { await api("/api/admin/me"); await load(); show(true); } catch { show(false); } })();