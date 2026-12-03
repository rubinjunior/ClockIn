import { expect, test } from "@playwright/test";

test("מערכת העיצוב נשארת תקינה ברוחב 375px", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/app");
  const visualState = await page.evaluate(() => ({
    fits: document.documentElement.scrollWidth <= window.innerWidth,
    primary: getComputedStyle(document.documentElement).getPropertyValue("--primary").trim(),
    font: getComputedStyle(document.body).fontFamily,
  }));
  expect(visualState.fits).toBe(true);
  expect(visualState.primary).toBe("#2a5ff0");
  expect(visualState.font).toContain("Rubik");
  const clockAction = page.locator(".hero-action");
  await expect(clockAction).toBeVisible();
  const box = await clockAction.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
});

test("מצב הפחתת תנועה מכבה אנימציות ממושכות", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/app");
  const duration = await page.locator(".app-main > *").first().evaluate((element) => Number.parseFloat(getComputedStyle(element).animationDuration));
  expect(duration).toBeLessThan(0.01);
});

test("הדוח נשאר ללא גלילה אופקית בטאבלט", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto("/app/report");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expect(page.locator(".app-topbar")).toBeHidden();
  await expect(page.locator(".app-bottom-nav")).toBeVisible();
});

test("הניווט מתאים את עצמו למובייל ולדסקטופ", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/app");
  const mobileNav = page.locator(".app-bottom-nav");
  await expect(mobileNav).toBeVisible();
  expect((await mobileNav.boundingBox())?.width ?? 0).toBeLessThanOrEqual(375);

  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(page.locator(".app-bottom-nav")).toBeHidden();
  const topbar = page.locator(".app-topbar");
  await expect(topbar).toBeVisible();
  await expect(topbar.getByRole("link", { name: "היום", exact: true })).toHaveAttribute("aria-current", "page");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(topbar).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
