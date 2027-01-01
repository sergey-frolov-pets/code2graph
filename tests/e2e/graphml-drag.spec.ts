import { expect, test, type Locator, type Page } from "@playwright/test";
import { selectToolbarSample, waitForPreviewReady } from "./helpers/preview";

const node = (page: Page, id: string): Locator =>
  page.locator(`.preview-content [data-node-id="${id}"]`);

async function center(target: Locator): Promise<{ x: number; y: number }> {
  const box = await target.boundingBox();
  if (!box) {
    throw new Error("node is not visible");
  }
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function drag(page: Page, target: Locator, dx: number, dy: number): Promise<void> {
  const from = await center(target);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx / 2, from.y + dy / 2);
  await page.mouse.move(from.x + dx, from.y + dy);
  await page.mouse.up();
}

test.describe("GraphML drag", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/#/app");
    await selectToolbarSample(page, "graphml", "flow");
    await waitForPreviewReady(page);
    await expect(page.locator(".preview-content [data-node-id]").first()).toBeVisible();
  });

  test("writes the new place to the source and undoes it", async ({ page }) => {
    const editor = page.locator(".code-editor__textarea");
    const original = await editor.inputValue();
    const id = await page.locator(".preview-content .graphml-node").last().getAttribute("data-node-id");
    const target = node(page, id ?? "");
    const before = await center(target);

    // Alt отключает притяжку к соседям и сетке.
    await page.keyboard.down("Alt");
    await drag(page, target, 90, 40);
    await page.keyboard.up("Alt");

    await expect(editor).not.toHaveValue(original);
    await expect(page.locator(".preview-content [transform^='translate']")).toHaveCount(0);
    const after = await center(target);
    expect(Math.abs(after.x - before.x - 90)).toBeLessThan(3);
    expect(Math.abs(after.y - before.y - 40)).toBeLessThan(3);

    await expect(async () => {
      await editor.focus();
      await page.keyboard.press("Control+z");
      await expect(editor).toHaveValue(original, { timeout: 500 });
    }).toPass({ timeout: 10_000 });
  });

  test("leaves the source alone on Escape and when the mode is off", async ({ page }) => {
    const editor = page.locator(".code-editor__textarea");
    const original = await editor.inputValue();
    const target = page.locator(".preview-content .graphml-node").first();
    const from = await center(target);

    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 60, from.y + 30);
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await expect(editor).toHaveValue(original);
    expect(Math.abs((await center(target)).x - from.x)).toBeLessThan(1);

    await page.getByTestId("preview-move-elements").click();
    await drag(page, target, 60, 30);
    await expect(editor).toHaveValue(original);
    expect(Math.abs((await center(target)).x - from.x - 60)).toBeLessThan(3);
  });

  test("bends an edge, moves its end and its label, removes the bend", async ({ page }) => {
    const editor = page.locator(".code-editor__textarea");
    const edge = page.locator('.preview-content .graphml-edge[data-edge-index="0"]');
    const line = edge.locator(".graphml-edge-hit");

    await drag(page, line, 0, 70);
    await expect(editor).toHaveValue(/<data key="via">/);
    await expect(edge).toHaveClass(/is-selected/);
    await expect(page.locator("[data-edge-handle]")).toHaveCount(3);

    await drag(page, page.locator('[data-edge-handle="from"]'), -40, 30);
    await expect(editor).toHaveValue(/<data key="sourceAnchor">/);

    await drag(page, edge.locator("text"), 20, -60);
    await expect(editor).toHaveValue(/<data key="labelAt">/);

    await page.locator('[data-edge-handle="0"]').dblclick();
    await expect(editor).not.toHaveValue(/<data key="via">/);
    await expect(page.locator("[data-edge-handle]")).toHaveCount(2);
  });
});
