import { expect, test } from "@playwright/test";
import { selectToolbarSample, waitForPreviewReady } from "./helpers/preview";

test("mermaid gantt sample renders in preview", async ({ page }) => {
  await page.goto("/#/app");
  await expect(page.locator(".code-editor__textarea")).toBeVisible({
    timeout: 30_000,
  });

  await selectToolbarSample(page, "mermaid", "gantt");

  await waitForPreviewReady(page);
  const svg = page.locator(".preview-content svg");

  // Пока грузится движок, прежняя картинка сменяется индикатором, поэтому ждём новую.
  await expect(async () => {
    const box = await svg.boundingBox({ timeout: 1_000 });
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThan(120);
    expect(box!.height).toBeGreaterThan(40);
  }).toPass({ timeout: 30_000 });
});
