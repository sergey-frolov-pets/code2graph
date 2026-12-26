import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { execFileSync } from "node:child_process";
import { closeChromeRenderer, renderChromeSvg } from "./chrome-renderer.js";

/** Kills the browser this process launched, the way an OOM killer would. */
function killChildBrowsers(): void {
  execFileSync("pkill", ["-KILL", "-P", String(process.pid), "-f", "headless"]);
}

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

  it("recovers after the browser process is killed", async () => {
    await renderChromeSvg("mermaid", "graph TD;\n  A-->B;");
    killChildBrowsers();
    const svg = await renderChromeSvg("mermaid", "graph TD;\n  C-->D;");
    assert.ok(svg.includes("<svg"));
  });

  it("recovers after a failed browser launch", async () => {
    await closeChromeRenderer();
    const saved = process.env.CODE2GRAPH_CHROMIUM_PATH;
    process.env.CODE2GRAPH_CHROMIUM_PATH = "/nonexistent/chrome";
    try {
      await assert.rejects(renderChromeSvg("mermaid", "graph TD;\n  A-->B;"));
    } finally {
      if (saved === undefined) delete process.env.CODE2GRAPH_CHROMIUM_PATH;
      else process.env.CODE2GRAPH_CHROMIUM_PATH = saved;
    }
    const svg = await renderChromeSvg("mermaid", "graph TD;\n  A-->B;");
    assert.ok(svg.includes("<svg"));
  });

  it("renders D2 to SVG", async () => {
    const svg = await renderChromeSvg("d2", "x -> y");
    assert.ok(svg.includes("<svg"));
  });
});
