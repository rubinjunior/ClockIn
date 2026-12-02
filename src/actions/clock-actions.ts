"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isDemoMode } from "@/lib/demo";
import { cookies } from "next/headers";
import { z } from "zod";

const categoryIdSchema = z.uuid().nullable();

export type ClockResult = { ok: boolean; message: string; entry?: Record<string, unknown> };

function revalidateClockViews() {
  revalidatePath("/app");
  revalidatePath("/app/entries");
  revalidatePath("/app/report");
}

export async function startClock(categoryId: string | null = null): Promise<ClockResult> {
  const category = categoryIdSchema.safeParse(categoryId);
  if (isDemoMode()) {
    const clockIn = new Date().toISOString();
    const store = await cookies();
    store.set("clockin_demo_active", clockIn, { httpOnly: true, sameSite: "lax", path: "/" });
    if (category.success && category.data) store.set("clockin_demo_category", category.data, { httpOnly: true, sameSite: "lax", path: "/" });
    else store.delete("clockin_demo_category");
    revalidateClockViews();
    return { ok: true, message: "השעון התחיל במצב הדגמה", entry: { clock_in: clockIn, category_id: category.success ? category.data : null } };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("start_clock");
  if (error) return { ok: false, message: error.code === "23505" ? "השעון כבר פעיל" : "לא ניתן להתחיל את השעון" };
  const entry = data as { id: string; category_id: string | null } & Record<string, unknown>;
  if (category.success && category.data) {
    // The composite (user_id, id) foreign key rejects categories that belong to someone else.
    const tagged = await supabase.from("time_entries").update({ category_id: category.data }).eq("id", entry.id).select("*").single();
    revalidateClockViews();
    if (tagged.error) return { ok: true, message: "השעון התחיל, אבל לא ניתן היה לשייך קטגוריה", entry };
    return { ok: true, message: "השעון התחיל", entry: tagged.data as Record<string, unknown> };
  }
  revalidateClockViews();
  return { ok: true, message: "השעון התחיל", entry };
}

/** Change the category of the running entry. */
export async function setActiveCategory(categoryId: string | null): Promise<ClockResult> {
  const category = categoryIdSchema.safeParse(categoryId);
  if (!category.success) return { ok: false, message: "קטגוריה לא תקינה" };
  if (isDemoMode()) {
    const store = await cookies();
    if (category.data) store.set("clockin_demo_category", category.data, { httpOnly: true, sameSite: "lax", path: "/" });
    else store.delete("clockin_demo_category");
    revalidateClockViews();
    return { ok: true, message: "הקטגוריה עודכנה" };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.from("time_entries").update({ category_id: category.data })
    .is("clock_out", null).is("deleted_at", null).select("id");
  if (error || !data?.length) return { ok: false, message: "לא ניתן לעדכן את הקטגוריה" };
  revalidateClockViews();
  return { ok: true, message: "הקטגוריה עודכנה" };
}

export async function stopClock(): Promise<ClockResult> {
  if (isDemoMode()) {
    const store = await cookies();
    store.delete("clockin_demo_active");
    store.delete("clockin_demo_category");
    revalidateClockViews();
    return { ok: true, message: "יום העבודה הסתיים במצב הדגמה" };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("stop_clock");
  if (error) return { ok: false, message: "לא נמצא שעון פעיל לסיום" };
  revalidateClockViews();
  return { ok: true, message: "יום העבודה הסתיים", entry: data as Record<string, unknown> };
}
