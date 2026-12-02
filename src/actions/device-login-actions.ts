"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createAdminClient, hashSecret } from "@/lib/auth/device-login";
import { requireUser } from "@/lib/supabase/session";
import { isDemoMode } from "@/lib/demo";

const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{40,64}$/);

async function decide(formData: FormData, decision: "approved" | "rejected") {
  const parsed = tokenSchema.safeParse(formData.get("token"));
  if (!parsed.success || isDemoMode()) redirect("/app/link?result=invalid");
  const user = await requireUser();
  const db = createAdminClient();
  if (!db) redirect("/app/link?result=invalid");

  const now = new Date().toISOString();
  const { data } = await db.from("device_login_requests")
    .update(decision === "approved" ? { status: "approved", user_id: user.id, approved_at: now } : { status: "rejected" })
    .eq("token_hash", hashSecret(parsed.data))
    .eq("status", "pending")
    .gt("expires_at", now)
    .select("id")
    .maybeSingle();
  redirect(`/app/link?result=${data ? decision : "expired"}`);
}

export async function approveDeviceLogin(formData: FormData) {
  await decide(formData, "approved");
}

export async function rejectDeviceLogin(formData: FormData) {
  await decide(formData, "rejected");
}
