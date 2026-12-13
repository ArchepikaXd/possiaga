import fs from "node:fs";
import path from "node:path";
import { cfg } from "./src/config.mjs";

const cmd = process.argv[2];
fs.mkdirSync(cfg.dataDir, { recursive: true });

if (cmd === "login") {
  const tf = path.join(cfg.dataDir, "token.json");
  if (fs.existsSync(tf) && !process.argv.includes("--force")) {
    console.log("Token sudah ada. Login dibatasi 1x/jam; pakai --force hanya bila perlu.");
  } else {
    const { APP_ID, APP_SECRET } = process.env;
    if (!APP_ID || !APP_SECRET) throw new Error("APP_ID / APP_SECRET belum ada di .env");
    const url = `${cfg.base}/api/login/stakeholder?app_id=${encodeURIComponent(APP_ID)}&secret_key=${encodeURIComponent(APP_SECRET)}`;
    const res = await fetch(url, { method: "POST" });
    if (!res.ok) throw new Error(`Login gagal: HTTP ${res.status} (retry-after: ${res.headers.get("retry-after") ?? "-"})`);
    const j = await res.json();
    fs.writeFileSync(tf, JSON.stringify({ token: j.token, expired_at: j.expired_at, saved_at: new Date().toISOString() }));
    console.log("Login OK. expired_at:", j.expired_at);
  }
} else if (cmd === "harvest") {
  const m = await import("./src/magma.mjs");
  await m.refreshOnce();
  console.log(m.status());
} else if (cmd === "seed") {
  fs.mkdirSync("seed", { recursive: true });
  for (const f of fs.readdirSync(cfg.dataDir)) {
    if (!f.endsWith(".json") || ["token.json", "db.json"].includes(f)) continue;
    fs.copyFileSync(path.join(cfg.dataDir, f), path.join("seed", f));
  }
  const xml = path.join(cfg.dataDir, "cap-feed.xml");
  if (fs.existsSync(xml) && !fs.existsSync(path.join("seed", "cap-feed.json")))
    fs.writeFileSync(path.join("seed", "cap-feed.json"), JSON.stringify({ fetched_at: fs.statSync(xml).mtime.toISOString(), xml: fs.readFileSync(xml, "utf8") }));
  console.log("Seed siap:", fs.readdirSync("seed").length, "berkas");
} else console.log("Perintah: login | harvest | seed");