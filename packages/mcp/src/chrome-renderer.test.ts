import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { closeChromeRenderer, renderChromeSvg } from "./chrome-renderer.js";

describe("chrome-renderer", () => {
  after(async () => {
    await closeChromeRenderer();
  });

  it("renders PlantUML sequence to SVG", async () => {
    const svg = await renderChromeSvg(
      "plantuml",
      "@startuml\nAlice -> Bob: hello\n@enduml",
    );
    assert.ok(svg.includes("<svg"), "expected an SVG document");
    assert.match(svg, /viewBox="[^"]+"/);
  });

  it("renders PlantUML graphviz (dot) through viz-global", async () => {
    const svg = await renderChromeSvg(
      "plantuml",
      "@startdot\ndigraph G { A -> B }\n@enddot",
    );
    assert.ok(svg.includes("<svg"));
  });

  it("renders Mermaid flowchart to SVG", async () => {
    const svg = await renderChromeSvg("mermaid", "graph TD;\n  A-->B;");
    assert.ok(svg.includes("<svg"));
  });

  it("renders D2 to SVG", async () => {
    const svg = await renderChromeSvg("d2", "x -> y");
    assert.ok(svg.includes("<svg"));
  });
});
