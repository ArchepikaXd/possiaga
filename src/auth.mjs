import crypto from "node:crypto";
import { cfg } from "./config.mjs";

const salt = crypto.randomBytes(16);
let hash = null;

export function initAuth() {
  let generated = null;
  let pw = cfg.adminPassword;
  if (!pw) {
    pw = crypto.randomBytes(9).toString("base64url");
    generated = pw;
  }
  hash = crypto.scryptSync(pw, salt, 32);
  return generated;
}

export function checkPassword(p) {
  if (typeof p !== "string" || p.length === 0 || p.length > 200) return false;
  return crypto.timingSafeEqual(crypto.scryptSync(p, salt, 32), hash);
}

const sessions = new Map();
export function newSession() {
  const id = crypto.randomBytes(24).toString("base64url");
  sessions.set(id, Date.now() + 8 * 3600e3);
  return id;
}
export function validSession(id) {
  const exp = id && sessions.get(id);
  if (!exp) return false;
  if (exp < Date.now()) { sessions.delete(id); return false; }
  return true;
}
export const endSession = (id) => sessions.delete(id);

const hits = new Map();
export function limited(key, max, windowMs) {
  const now = Date.now();
  const arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
  const over = arr.length >= max;
  if (!over) arr.push(now);
  hits.set(key, arr);
  return over;
}
setInterval(() => hits.clear(), 3600e3).unref();