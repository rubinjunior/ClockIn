import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

export const DEVICE_LOGIN_COOKIE = "clockin_device_login";
export const DEVICE_LOGIN_TTL_SECONDS = 120;

export type DeviceLoginRequest = {
  id: string;
  token_hash: string;
  poll_secret_hash: string;
  match_code: string;
  status: "pending" | "approved" | "consumed" | "rejected";
  user_id: string | null;
  requester_agent: string | null;
  created_at: string;
  expires_at: string;
};

/** Server-only Supabase client with the service role. Never import from client components. */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function newSecret() {
  return randomBytes(32).toString("base64url");
}

export function hashSecret(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export function sameHash(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function newMatchCode() {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export function formatMatchCode(code: string) {
  return `${code.slice(0, 3)} ${code.slice(3)}`;
}

export function isExpired(request: Pick<DeviceLoginRequest, "expires_at">, now = Date.now()) {
  return new Date(request.expires_at).getTime() <= now;
}

/** Short, human-readable description of the requesting browser (no IPs or fingerprints stored). */
export function describeAgent(agent: string | null) {
  if (!agent) return "דפדפן לא מזוהה";
  const os = /Windows/i.test(agent) ? "Windows" : /Mac OS X|Macintosh/i.test(agent) ? "macOS" : /Android/i.test(agent) ? "Android" : /iPhone|iPad/i.test(agent) ? "iOS" : /Linux/i.test(agent) ? "Linux" : "מערכת לא מזוהה";
  const browser = /Edg\//i.test(agent) ? "Edge" : /OPR\//i.test(agent) ? "Opera" : /Firefox\//i.test(agent) ? "Firefox" : /Chrome\//i.test(agent) ? "Chrome" : /Safari\//i.test(agent) ? "Safari" : "דפדפן";
  return `${os} · ${browser}`;
}
