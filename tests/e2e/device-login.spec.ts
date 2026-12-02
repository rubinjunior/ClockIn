import { expect, test } from "@playwright/test";

test("מסך הכניסה במחשב מציג כניסה עם QR לצד אימייל וסיסמה", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "סרקו כדי להיכנס" })).toBeVisible();
  await expect(page.getByLabel("דואר אלקטרוני")).toBeVisible();
  // Demo mode has no database, so the panel falls back to a clear message with a retry action.
  await expect(page.getByRole("button", { name: "קוד חדש" })).toBeVisible();
});

test("בטלפון מסך הכניסה מציג רק אימייל וסיסמה", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "סרקו כדי להיכנס" })).toBeHidden();
  await expect(page.getByLabel("דואר אלקטרוני")).toBeVisible();
});

test("עמוד חיבור מכשיר מסביר איך לחבר מחשב ודוחה קישור לא תקין", async ({ page }) => {
  await page.goto("/app/link");
  await expect(page.getByRole("heading", { name: "איך מחברים מחשב?" })).toBeVisible();
  await page.goto("/app/link?t=not-a-real-token");
  await expect(page.getByText("הקישור לא תקין", { exact: false })).toBeVisible();
});
