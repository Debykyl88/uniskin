import { expect, test } from "@playwright/test";

for (const width of [360, 768, 1280]) {
  test(`compare page fits at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/compare/");
    await expect(page.getByRole("table")).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

test("the link preview files are served", async ({ request }) => {
  for (const file of ["/social-preview.png", "/robots.txt", "/sitemap.xml", "/llms.txt"]) {
    expect((await request.get(file)).status(), file).toBe(200);
  }
});
