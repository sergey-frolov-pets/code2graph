import { describe, expect, it } from "vitest";
import { engineFileGroups } from "../../scripts/lib/engine-files.mjs";

const manifest = {
  "index.html": { file: "index.js" },
  _shared: { file: "shared.js" },
  "_App.js": { file: "App.js", name: "App", isDynamicEntry: true, imports: ["index.html", "_shared"] },
  "node_modules/@d2lang/d2/dist/browser/index.js": { file: "d2.js", name: "index", isDynamicEntry: true },
  "src/services/wiremark/wiremark-engine.ts": { file: "wiremark.js", imports: ["_shared"] },
  "src/services/mermaid/ext/index.ts": { file: "ext.js" },
  "src/services/mermaid/ext/engines/series.ts": { file: "series.js" },
  "_mermaid.core.js": { file: "core.js", name: "mermaid.core", isDynamicEntry: true, imports: ["index.html"] },
  flow: { file: "flow.js", name: "flowDiagram-MALGAFMO", isDynamicEntry: true, imports: ["_mermaid.core.js"] },
  mind: { file: "mind.js", name: "mindmap-definition-I2QAS2VK", isDynamicEntry: true },
  packet: { file: "packet.js", name: "diagram-3B7GL73J", isDynamicEntry: true },
};

describe("engine file table", () => {
  it("lists what each engine needs on top of the editor", () => {
    expect(engineFileGroups(manifest)).toEqual({
      d2: ["d2.js"],
      wiremark: ["wiremark.js"],
      "mermaid-ext": ["ext.js"],
      "mermaid-ext:series": ["series.js"],
      mermaid: ["core.js"],
      "mermaid:flowDiagram": ["flow.js", "core.js"],
      "mermaid:mindmap-definition": ["mind.js"],
    });
  });

  it("fails the build when an engine disappears from the manifest", () => {
    const { "_mermaid.core.js": _core, ...rest } = manifest;
    expect(() => engineFileGroups(rest)).toThrow("mermaid.core");
  });
});
