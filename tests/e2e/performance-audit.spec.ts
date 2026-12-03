import { expect, test } from "@playwright/test";

const routes = [
  { path: "/app", navLabel: "היום", heading: "ציר היום" },
  { path: "/app/entries", navLabel: "היסטוריה", heading: "היסטוריה" },
  { path: "/app/report", navLabel: "דוח", heading: "דוח חודשי" },
  { path: "/app/settings", navLabel: "אני", heading: "הגדרות" },
] as const;

test("ניווט בין מסכי הליבה נותן משוב מהיר", async ({ page }) => {
  await page.goto(routes[0].path);
  const results: Record<string, number> = {};

  for (const route of routes.slice(1)) {
    const startedAt = performance.now();
    await page.getByRole("link", { name: route.navLabel, exact: true }).filter({ visible: true }).first().click();
    await page.waitForURL((url) => url.pathname === route.path);
    await expect(page.getByRole("heading", { name: route.heading, exact: true }).first()).toBeVisible();
    await expect(page.locator(".route-loading")).toHaveCount(0);
    results[route.path] = Math.round(performance.now() - startedAt);
  }

  console.info("[content-ready-navigation-timings]", results);
  for (const duration of Object.values(results)) {
    expect(duration, "click-to-content-ready exceeded the 1.5s budget").toBeLessThan(1_500);
  }
});
