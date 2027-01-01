import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  listPrerenderedThumbs,
  loadPrerenderedThumb,
  prerenderedThumbName,
  prerenderedThumbSource,
} from "@/components/site/prerendered-thumbs";
import { SUPPORTED_LOCALES } from "@/constants/i18n";
import { D2_PRIMER } from "@/languages/primers/d2";

const thumbsDir = path.resolve(process.cwd(), "src/assets/prerendered-thumbs");
const readJson = (file: string) => JSON.parse(readFileSync(file, "utf8"));

describe("prerendered landing thumbs", () => {
  it("are redrawn when an example or an engine changes", () => {
    const hint = "npm run prerender:diagrams";
    const saved = readJson(path.join(thumbsDir, "inputs.json"));
    for (const [name, version] of Object.entries(saved.engines)) {
      const file = path.resolve(process.cwd(), "node_modules", name, "package.json");
      expect(readJson(file).version, hint).toBe(version);
    }
    for (const thumb of listPrerenderedThumbs()) {
      for (const locale of SUPPORTED_LOCALES) {
        const hash = createHash("sha256")
          .update(prerenderedThumbSource(thumb, locale))
          .digest("hex");
        for (const dark of [false, true]) {
          const name = prerenderedThumbName(thumb, locale, dark);
          expect(saved.inputs[name], `${name}: ${hint}`).toBe(hash);
          expect(existsSync(path.join(thumbsDir, `${name}.svg`)), name).toBe(true);
        }
      }
    }
  });

  it("leaves every other diagram to the engine", async () => {
    expect(await loadPrerenderedThumb("d2", "x -> y", false)).toBeNull();
    expect(await loadPrerenderedThumb("mermaid", "graph TD", false)).toBeNull();
    expect(
      await loadPrerenderedThumb("d2", D2_PRIMER.types[0]!.example.ru, true),
    ).toContain("<svg");
  });
});
