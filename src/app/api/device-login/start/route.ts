import { NextResponse, type NextRequest } from "next/server";
import QRCode from "qrcode";
import { isDemoMode } from "@/lib/demo";
import { createAdminClient, DEVICE_LOGIN_COOKIE, DEVICE_LOGIN_TTL_SECONDS, formatMatchCode, hashSecret, newMatchCode, newSecret } from "@/lib/auth/device-login";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (isDemoMode()) return NextResponse.json({ message: "כניסה עם QR לא זמינה במצב הדגמה" }, { status: 503 });
  const db = createAdminClient();
  if (!db) return NextResponse.json({ message: "חסרה תצורת שרת" }, { status: 503 });

  // Housekeeping: drop requests that expired more than a day ago.
  await db.from("device_login_requests").delete().lt("expires_at", new Date(Date.now() - 86_400_000).toISOString());

  const token = newSecret();
  const pollSecret = newSecret();
  const matchCode = newMatchCode();
  const expiresAt = new Date(Date.now() + DEVICE_LOGIN_TTL_SECONDS * 1000).toISOString();
  const { data, error } = await db.from("device_login_requests").insert({
    token_hash: hashSecret(token),
    poll_secret_hash: hashSecret(pollSecret),
    match_code: matchCode,
    requester_agent: request.headers.get("user-agent")?.slice(0, 300) ?? null,
    expires_at: expiresAt,
  }).select("id").single();
  if (error || !data) return NextResponse.json({ message: "לא ניתן ליצור קוד כניסה. כדאי לנסות שוב." }, { status: 500 });

  const approveUrl = `${request.nextUrl.origin}/app/link?t=${token}`;
  const svg = await QRCode.toString(approveUrl, { type: "svg", errorCorrectionLevel: "M", margin: 0, color: { dark: "#1f2233", light: "#ffffff" } });

  const response = NextResponse.json({ svg, matchCode: formatMatchCode(matchCode), expiresAt });
  response.headers.set("Cache-Control", "no-store");
  response.cookies.set(DEVICE_LOGIN_COOKIE, `${data.id}.${pollSecret}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: request.nextUrl.protocol === "https:",
    path: "/api/device-login",
    maxAge: DEVICE_LOGIN_TTL_SECONDS + 60,
  });
  return response;
}
