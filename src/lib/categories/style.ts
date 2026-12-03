export const CATEGORY_COLORS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
export const CATEGORY_ICONS = ["💻", "🏠", "🏢", "📅", "🤝", "🎧", "🎓", "🛠️", "📞", "✍️", "🚗", "☕", "📦", "🧪", "🎨", "⭐"] as const;

export type CategoryStyle = { color?: number | null; icon?: string | null };

/** The palette tone (1–8) of a category: its chosen color, else a stable default by position. */
export function categoryTone(category: CategoryStyle, index: number) {
  return category.color && category.color >= 1 && category.color <= 8 ? category.color : (index % 5) + 1;
}

/** Category name with its icon in front, when it has one. */
export function categoryLabel(category: CategoryStyle & { name: string }) {
  return category.icon ? `${category.icon} ${category.name}` : category.name;
}

/** Reads the optional style columns from a work_categories row (they may not exist before the migration). */
export function readCategoryStyle(row: Record<string, unknown>): Required<CategoryStyle> {
  const color = typeof row.color === "number" ? row.color : null;
  const icon = typeof row.icon === "string" && row.icon.trim() ? row.icon.trim() : null;
  return { color, icon };
}
