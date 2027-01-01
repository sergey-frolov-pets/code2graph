import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SUPPORTED_LOCALES } from "@/constants/i18n";
import { defaultPreviewInput, loadDefaultPreview } from "./default-preview";

const root = path.resolve(__dirname, "../../..");
const readJson = (file: string) =>
  JSON.parse(readFileSync(path.join(root, file), "utf8"));

describe("default preview", () => {
  it("is redrawn when the starting diagram, its look or the engine changes", () => {
    const saved = readJson("src/assets/default-preview/inputs.json");
    const hint = "npm run prerender:diagrams";
    expect(saved.engines["@plantuml/core"], hint).toBe(
      readJson("node_modules/@plantuml/core/package.json").version,
    );
    for (const locale of SUPPORTED_LOCALES) {
      for (const dark of [false, true]) {
        const input = JSON.stringify(defaultPreviewInput(locale, dark));
        expect(saved.inputs[`${locale}-${dark ? "dark" : "light"}`], hint).toBe(
          createHash("sha256").update(input).digest("hex"),
        );
      }
    }
  });

  it("answers only for the untouched starting diagram", async () => {
    const input = defaultPreviewInput("ru", false);
    expect(await loadDefaultPreview(input)).toContain("<svg");
    expect(await loadDefaultPreview({ ...input, source: "@startuml\n@enduml" })).toBeNull();
    expect(await loadDefaultPreview({ ...input, diagramTextColor: "#f00" })).toBeNull();
  });
});
