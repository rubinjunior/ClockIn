import { test, expect } from "@playwright/test";

test("שעון הדאשבורד נטען ללא שגיאת hydration", async ({ page }) => {
  const hydrationErrors: string[] = [];
  page.on("pageerror", (error) => {
    if (error.message.includes("Hydration failed")) hydrationErrors.push(error.message);
  });

  await page.goto("/app");
  await expect(page.getByRole("heading", { name: "ציר היום" })).toBeVisible();
  await page.waitForTimeout(1200);
  expect(hydrationErrors).toEqual([]);
});
test("הפעלת השעון מציגה משוב חזותי ברור", async ({ page }) => {
  await page.goto("/app");
  await page.getByRole("button", { name: "התחלת עבודה" }).click();
  await expect(page.getByText("השעון התחיל במצב הדגמה", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "סיום עבודה" })).toBeVisible();
});
test("הדאשבורד מציג פעולה יומית לפני מידע משני", async ({ page }) => {
  await page.goto("/app");
  await page.setViewportSize({ width: 390, height: 844 });
  const clockAction = page.locator(".hero-action");
  const week = page.getByRole("heading", { name: "השבוע", exact: true });
  await expect(clockAction).toBeVisible();
  await expect(week).toBeVisible();
  expect((await clockAction.boundingBox())?.y ?? 0).toBeLessThan((await week.boundingBox())?.y ?? 0);
  await expect(page.getByRole("list", { name: "שעות עבודה לפי יום בשבוע הנוכחי" }).getByRole("listitem")).toHaveCount(7);
  await expect(page.locator("dialog")).toHaveCount(0);
});

test("אפשר להוסיף דיווח ידני מהדאשבורד בעורך יחיד", async ({ page }) => {
  await page.goto("/app");
  await page.getByRole("button", { name: "הוספת דיווח" }).click();
  const dialog = page.locator("dialog[open]");
  await expect(dialog).toHaveCount(1);
  await expect(dialog.getByLabel("סיבת השינוי")).toHaveCount(0);
  await page.getByRole("button", { name: "סגירת החלון" }).click();
  await expect(page.locator("dialog")).toHaveCount(0);
});

test("הדאשבורד נשאר ללא גלילה אופקית במובייל ובתצוגה רחבה", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/app");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.setViewportSize({ width: 844, height: 390 });
  await page.locator("html").evaluate((element) => element.classList.add("high-readability"));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
test("בוחרים קטגוריה לפני התחלת עבודה והיא נשמרת על המשמרת", async ({ page }) => {
  await page.goto("/app");
  const meetings = page.getByRole("radio", { name: "פגישות" });
  await meetings.click();
  await expect(meetings).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: /התחלת עבודה/ }).click();
  await expect(page.getByRole("button", { name: "סיום עבודה" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("radio", { name: "פגישות" })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "סיום עבודה" }).click();
  await expect(page.getByRole("button", { name: /התחלת עבודה/ })).toBeVisible();
});
