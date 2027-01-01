import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  loadPrerenderedThumb,
  prerenderedThumbFileName,
} from "@/components/site/prerendered-thumbs";
import { LAYOUT_ENGINES } from "@/constants";
import { SUPPORTED_LOCALES } from "@/constants/i18n";
import { DEFAULT_RENDER_MODE } from "@/constants/render-settings";
import { renderDiagram } from "@/formats";
import { D2_PRIMER } from "@/languages/primers/d2";

const thumbsDir = path.resolve(process.cwd(), "src/assets/prerendered-thumbs");
/** Перегенерация: UPDATE_PRERENDERED_THUMBS=1 npx vitest run prerendered-thumbs */
const update = process.env.UPDATE_PRERENDERED_THUMBS === "1";

describe("prerendered landing thumbs", () => {
  it("match what the D2 engine draws now", async () => {
    for (const locale of SUPPORTED_LOCALES) {
      const source = D2_PRIMER.types[0]!.example[locale];
      for (const dark of [false, true]) {
        const svg = await renderDiagram("d2", source, {
          layout: LAYOUT_ENGINES.smetana,
          diagramDarkMode: dark,
          renderMode: DEFAULT_RENDER_MODE,
        });
        const file = path.join(thumbsDir, prerenderedThumbFileName(locale, dark));
        if (update) {
          writeFileSync(file, svg);
        }
        expect(existsSync(file), file).toBe(true);
        expect(readFileSync(file, "utf8") === svg, `${file} is stale`).toBe(true);
      }
    }
  }, 30_000);

  it("leaves every other diagram to the engine", async () => {
    expect(await loadPrerenderedThumb("d2", "x -> y", false)).toBeNull();
    expect(await loadPrerenderedThumb("mermaid", "graph TD", false)).toBeNull();
    expect(
      await loadPrerenderedThumb("d2", D2_PRIMER.types[0]!.example.ru, true),
    ).toContain("<svg");
  });
});
