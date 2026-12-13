import { $, wib, api, renderFacts } from "/common.js";
const t = new URLSearchParams(location.search).get("t") || "";

function done(a) { $("done").textContent = `Terima kasih. Tercatat ${wib(a.at)} lewat ${a.channel}.`; $("ackBtn").disabled = true; }
function copyBtn(id, text) {
  const b = $(id);
  b.addEventListener("click", () => navigator.clipboard.writeText(text).then(() => { b.textContent = "Tersalin"; setTimeout(() => (b.textContent = "Salin"), 1200); }));
}

async function init() {
  if (!/^[a-f0-9]{32}$/.test(t)) { $("msg").textContent = "Tautan tidak valid."; return; }
  let r;
  try { r = await api(`/api/r/${t}`); } catch (e) { $("msg").textContent = e.message; return; }
  $("sapa").textContent = `Halo, ${r.volunteer}. Siaran untuk ${r.village.name}.`;
  if (r.mode === "arsip") $("arsip").hidden = false;
  renderFacts(r.facts, $("kartu"));
  $("wa").textContent = r.texts.wa; $("speaker").textContent = r.texts.speaker;
  copyBtn("cwa", r.texts.wa); copyBtn("csp", r.texts.speaker);
  if (r.ack) done(r.ack);
  $("ackBtn").addEventListener("click", async () => {
    try { done((await api(`/api/r/${t}/ack`, { channel: $("channel").value })).ack); } catch (e) { $("msg").textContent = e.message; }
  });
}
init();