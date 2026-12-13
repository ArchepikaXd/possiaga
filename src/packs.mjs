import { profileLine } from "./hazard.mjs";
const WIB = (iso) =>
  iso
    ? new Date(iso).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }) + " WIB"
    : "-";
const SOURCE = "MAGMA Indonesia, PVMBG";
const DISC = "Disampaikan relawan melalui aplikasi PosSiaga. Ini bukan peringatan resmi PVMBG; ikuti arahan BPBD dan pemerintah desa.";

export function buildTexts(d, village, mode) {
  const arsip = mode === "arsip";
  const prof = profileLine(village.profile);
  const rekom = d.report.recommendation || "(Tidak ada rekomendasi pada laporan terakhir. Periksa MAGMA Indonesia.)";
  const dist = typeof d.distanceKm === "number"
    ? `Jarak ${village.name} ke puncak: sekitar ${d.distanceKm} km (perhitungan aplikasi dari koordinat, bukan data resmi).` : "";
  const ven = d.ven ? `Letusan terakhir tercatat: ${d.ven.localDatetime} ${d.ven.timeZone}.` : "";

  const wa = [
    arsip ? "[ARSIP/SIMULASI - BUKAN KONDISI TERKINI]" : "",
    `*INFORMASI RESMI GUNUNG ${d.name.toUpperCase()}: ${d.status.toUpperCase()}*`,
    `Untuk: ${village.name}, ${village.kab}`,
    `Berlaku sejak: ${d.since}`,
    ven, dist, prof, "",
    "*Rekomendasi resmi (dikutip apa adanya):*",
    rekom, "",
    `Sumber: ${SOURCE}`,
    `Laporan: ${d.report.noticenumber} (${d.report.period})`,
    `Data diambil: ${WIB(d.reportFetchedAt)}`,
    d.report.magmaUrl ? `Rincian: ${d.report.magmaUrl}` : "", "",
    DISC,
  ].filter((x, i, a) => !(x === "" && (i === 0 || a[i - 1] === ""))).join("\n");

  const spoken = rekom.replace(/\n+/g, " ").replace(/(\d)\s*km\b/gi, "$1 kilometer");
  const speaker =
    `${arsip ? "Ini simulasi latihan, bukan kejadian terkini. " : ""}Perhatian, perhatian. Kepada seluruh warga ${village.name}. ` +
    `Berikut informasi resmi dari ${SOURCE}, data diambil ${WIB(d.reportFetchedAt)}. ` +
    `Gunung ${d.name} berstatus ${d.status}, berlaku sejak ${d.since}. ` +
    `Rekomendasi resmi, dibacakan apa adanya: ${spoken} ` +
    `Sekali lagi, informasi ini bersumber dari ${SOURCE}, disampaikan oleh relawan desa dan bukan peringatan resmi PVMBG. ` +
    `Mohon ikuti arahan BPBD dan pemerintah desa. Terima kasih.`;

  const sms = `${arsip ? "[ARSIP] " : ""}INFO RESMI MAGMA: G. ${d.name} ${d.status} sejak ${d.since}. Baca rekomendasi resmi di magma.esdm.go.id. Sumber: ${SOURCE}. Bukan peringatan resmi PVMBG.`;
  return { wa, speaker, sms };
}