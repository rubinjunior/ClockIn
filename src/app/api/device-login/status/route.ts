import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, DEVICE_LOGIN_COOKIE, hashSecret, isExpired, sameHash, type DeviceLoginRequest } from "@/lib/auth/device-login";

export const dynamic = "force-dynamic";

type Status = "pending" | "approved" | "rejected" | "expired" | "invalid";

function reply(status: Status, httpStatus = 200) {
  const response = NextResponse.json({ status }, { status: httpStatus, headers: { "Cache-Control": "no-store" } });
  if (status !== "pending") response.cookies.set(DEVICE_LOGIN_COOKIE, "", { path: "/api/device-login", maxAge: 0 });
  return response;
}

export async function GET(request: NextRequest) {
  const db = createAdminClient();
  if (!db) return reply("invalid", 503);

  const [id, pollSecret] = (request.cookies.get(DEVICE_LOGIN_COOKIE)?.value ?? "").split(".");
  if (!id || !pollSecret || !/^[0-9a-f-]{36}$/i.test(id)) return reply("invalid", 400);

  const { data } = await db.from("device_login_requests").select("*").eq("id", id).maybeSingle<DeviceLoginRequest>();
  if (!data || !sameHash(data.poll_secret_hash, hashSecret(pollSecret))) return reply("invalid", 404);
  if (data.status === "rejected") return reply("rejected");
  if (data.status === "consumed") return reply("invalid", 410);
  if (data.status === "pending") return isExpired(data) ? reply("expired") : reply("pending");

  // Approved: claim it exactly once, then sign this browser in as the approving user.
  const claimed = await db.from("device_login_requests")
    .update({ status: "consumed", consumed_at: new Date().toISOString() })
    .eq("id", id).eq("status", "approved")
    .select("user_id").maybeSingle<{ user_id: string }>();
  if (!claimed.data?.user_id) return reply("invalid", 409);

  const userResult = await db.auth.admin.getUserById(claimed.data.user_id);
  const email = userResult.data.user?.email;
  if (!email) return reply("invalid", 500);

  const link = await db.auth.admin.generateLink({ type: "magiclink", email });
  const tokenHash = link.data.properties?.hashed_token;
  if (link.error || !tokenHash) return reply("invalid", 500);

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ type: "email", token_hash: tokenHash });
  if (error) return reply("invalid", 500);
  return reply("approved");
}
