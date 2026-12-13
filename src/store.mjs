import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { cfg } from "./config.mjs";

export const uid = (n = 8) => crypto.randomBytes(n).toString("hex");
const file = path.join(cfg.dataDir, "db.json");

function initial() {
  const villages = [
    { id: "contoh-semeru", name: "Desa Contoh Lereng Semeru", kab: "Lumajang", prov: "Jawa Timur", lat: -8.12, lon: 113.0, volcano: "SMR", kind: "desa" },
    { id: "contoh-merapi", name: "Desa Contoh Lereng Merapi", kab: "Sleman", prov: "DI Yogyakarta", lat: -7.6, lon: 110.44, volcano: "MER", kind: "desa" },
    { id: "contoh-marapi", name: "Pos Pendakian Contoh Marapi", kab: "Agam", prov: "Sumatera Barat", lat: -0.36, lon: 100.43, volcano: "MAR", kind: "pos pendakian" },
  ];
  const volunteers = [];
  for (const v of villages)
    for (let i = 1; i <= 3; i++) volunteers.push({ id: uid(4), villageId: v.id, name: `Relawan Contoh ${i}` });
  return { villages, volunteers, broadcasts: [], signatures: {} };
}

let db = null;
export function getDb() {
  if (db) return db;
  fs.mkdirSync(cfg.dataDir, { recursive: true });
  try {
    db = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    db = initial();
    saveDb();
  }
  return db;
}
export function saveDb() {
  fs.mkdirSync(cfg.dataDir, { recursive: true });
  fs.writeFileSync(file + ".tmp", JSON.stringify(db));
  fs.renameSync(file + ".tmp", file);
}