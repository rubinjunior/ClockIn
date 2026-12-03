"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isDemoMode } from "@/lib/demo";
import { he } from "@/lib/i18n/he";
import { createClient } from "@/lib/supabase/server";
import { findCategoryByName } from "@/lib/categories/name";

export type CategoryActionState = { ok?: boolean; message?: string };

const categorySchema = z.object({
  id: z.preprocess((value) => value === "" ? undefined : value, z.uuid().optional()),
  name: z.string().trim().min(1, he.categories.nameRequired).max(40, he.categories.nameTooLong),
});

async function authenticatedClient() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return user ? { supabase, user } : null;
}

export async function saveWorkCategory(_: CategoryActionState, formData: FormData): Promise<CategoryActionState> {
  const parsed = categorySchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? he.categories.saveFailed };
  if (isDemoMode()) return { ok: true, message: he.categories.saved };

  const auth = await authenticatedClient();
  if (!auth) return { ok: false, message: he.onboarding.loginAgain };

  const values = { name: parsed.data.name, is_active: true };
  let reactivated = false;
  let error;

  if (parsed.data.id) {
    ({ error } = await auth.supabase
      .from("work_categories")
      .update(values)
      .eq("id", parsed.data.id)
      .eq("user_id", auth.user.id));
  } else {
    const existingResult = await auth.supabase
      .from("work_categories")
      .select("id,name,is_active")
      .eq("user_id", auth.user.id);
    if (existingResult.error) return { ok: false, message: he.categories.saveFailed };

    const existing = findCategoryByName(existingResult.data ?? [], parsed.data.name);
    if (existing?.is_active) return { ok: false, message: he.categories.duplicate };

    if (existing) {
      ({ error } = await auth.supabase
        .from("work_categories")
        .update(values)
        .eq("id", existing.id)
        .eq("user_id", auth.user.id));
      reactivated = !error;
    } else {
      ({ error } = await auth.supabase
        .from("work_categories")
        .insert({ ...values, user_id: auth.user.id }));
    }
  }
  if (error) return { ok: false, message: error.code === "23505" ? he.categories.duplicate : he.categories.saveFailed };

  revalidatePath("/app");
  revalidatePath("/app/settings");
  revalidatePath("/app/entries");
  revalidatePath("/app/report");
  return { ok: true, message: reactivated ? he.categories.reactivated : he.categories.saved };
}

const styleSchema = z.object({
  id: z.uuid(),
  color: z.preprocess((value) => value === "" || value == null ? null : value, z.coerce.number().int().min(1).max(8).nullable()),
  icon: z.preprocess((value) => typeof value === "string" && value.trim() ? value.trim() : null, z.string().max(8).nullable()),
});

export async function saveCategoryStyle(_: CategoryActionState, formData: FormData): Promise<CategoryActionState> {
  const parsed = styleSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, message: he.categories.saveFailed };
  if (isDemoMode()) return { ok: true, message: he.categories.styleSaved };

  const auth = await authenticatedClient();
  if (!auth) return { ok: false, message: he.onboarding.loginAgain };
  const { error } = await auth.supabase
    .from("work_categories")
    .update({ color: parsed.data.color, icon: parsed.data.icon })
    .eq("id", parsed.data.id)
    .eq("user_id", auth.user.id);
  if (error) return { ok: false, message: he.categories.saveFailed };

  revalidatePath("/app");
  revalidatePath("/app/settings");
  revalidatePath("/app/entries");
  revalidatePath("/app/report");
  return { ok: true, message: he.categories.styleSaved };
}

export async function archiveWorkCategory(formData: FormData) {
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success || isDemoMode()) return;

  const auth = await authenticatedClient();
  if (!auth) return;
  await auth.supabase.from("work_categories").update({ is_active: false }).eq("id", id.data).eq("user_id", auth.user.id);
  revalidatePath("/app");
  revalidatePath("/app/settings");
  revalidatePath("/app/entries");
  revalidatePath("/app/report");
}