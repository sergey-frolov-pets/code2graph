// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { nextTick, ref } from "vue";
import { STORAGE_KEY_IMAGE_SIZE, useImageSize } from "@/composables/useImageSize";

function frame(width: number, height: number): string {
  return `<svg width="${width}" height="${height}" viewBox="0 0 ${width / 2} ${height / 2}" xmlns="http://www.w3.org/2000/svg"></svg>`;
}

describe("useImageSize", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("uses the css frame, not the viewBox and not a print scale", () => {
    const size = useImageSize(ref(frame(1600, 1200)));

    expect(size.isCustom.value).toBe(false);
    expect(size.naturalSize.value).toEqual({ width: 1600, height: 1200 });
    expect(size.activeSize.value).toEqual({ width: 1600, height: 1200 });
  });

  it("keeps a 2:1 ratio when one side is set", () => {
    const size = useImageSize(ref(frame(400, 800)));

    size.setWidth(3000);
    expect(size.activeSize.value).toEqual({ width: 2048, height: 4096 });

    size.setHeight(3000);
    expect(size.activeSize.value).toEqual({ width: 1500, height: 3000 });
  });

  it("fits 1200×800 and a tiny width with one scale", () => {
    const wide = useImageSize(ref(frame(1200, 800)));
    wide.setWidth(6000);
    expect(wide.activeSize.value).toEqual({
      width: 4096,
      height: Math.round((4096 * 800) / 1200),
    });

    const portrait = useImageSize(ref(frame(800, 1200)));
    portrait.setWidth(10);
    expect(portrait.activeSize.value).toEqual({ width: 64, height: 96 });

    wide.setWidth(10);
    expect(wide.activeSize.value).toEqual({ width: 96, height: 64 });
  });

  it("recomputes the free side when the diagram changes and keeps the pin", async () => {
    const markup = ref(frame(400, 800));
    const size = useImageSize(markup);

    size.setWidth(200);
    expect(size.activeSize.value).toEqual({ width: 200, height: 400 });

    markup.value = frame(400, 200);
    expect(size.activeSize.value).toEqual({ width: 200, height: 100 });

    await nextTick();
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY_IMAGE_SIZE) ?? "")).toEqual({
      axis: "width",
      value: 200,
    });
  });

  it("migrates a stored width and height into a width pin", () => {
    localStorage.setItem(
      STORAGE_KEY_IMAGE_SIZE,
      JSON.stringify({ width: 99999, height: 300 }),
    );
    const size = useImageSize(ref(frame(1200, 800)));

    expect(size.isCustom.value).toBe(true);
    expect(size.activeSize.value).toEqual({
      width: 4096,
      height: Math.round((4096 * 800) / 1200),
    });
  });

  it("resetSize returns the css frame and clears storage", async () => {
    const size = useImageSize(ref(frame(1200, 800)));
    size.setWidth(800);
    await nextTick();

    size.resetSize();
    await nextTick();

    expect(size.activeSize.value).toEqual({ width: 1200, height: 800 });
    expect(localStorage.getItem(STORAGE_KEY_IMAGE_SIZE)).toBeNull();
  });
});
