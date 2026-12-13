import fs from "node:fs";

export function loadEnv(file = ".env") {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
loadEnv();

export const cfg = {
  port: Number(process.env.PORT) || 3000,
  dataDir: process.env.DATA_DIR || "data",
  seedDir: "seed",
  base: "https://vsi.esdm.go.id/data",
  staleHours: Number(process.env.STALE_HOURS) || 8,
  refreshMin: Math.max(5, Number(process.env.REFRESH_MIN) || 10),
  capMin: 3,
  refreshOn: process.env.MAGMA_REFRESH !== "off",
  trustProxy: process.env.TRUST_PROXY === "1",
  secureCookie: process.env.COOKIE_SECURE === "1",
  adminPassword: process.env.ADMIN_PASSWORD || "",
};