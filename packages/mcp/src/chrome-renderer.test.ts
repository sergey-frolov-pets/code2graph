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

  it("renders a PlantUML class diagram through viz-global", async () => {
    const svg = await renderChromeSvg(
      "plantuml",
      "@startuml\nclass Order\nclass Item\nOrder --> Item\n@enduml",
    );
    assert.match(svg, />Order</);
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

  it("draws PlantUML the same way whatever was drawn before", async () => {
    const lines = Array.from({ length: 10 }, (_, i) => `A${i % 5} -> A${(i + 1) % 5} : call ${i}`);
    const sequence = `@startuml\n${lines.join("\n")}\n@enduml`;
    const component = "@startuml\n[A] --> [B]\n@enduml";
    const before = await renderChromeSvg("plantuml", sequence);
    assert.match(before, /class="participant|class="message"/);
    const [, after] = await Promise.all([
      renderChromeSvg("plantuml", component),
      renderChromeSvg("plantuml", sequence),
    ]);
    assert.equal(after, before);
  });

  it("drops a tab that hangs and keeps the other engines working", async () => {
    const nodes = Array.from({ length: 500 }, (_, i) => i);
    const heavy = nodes
      .flatMap((i) => [1, 2, 3, 4, 5, 6, 7].map((k) => `[C${i}] --> [C${(i * k + k * 37) % 500}]`))
      .join("\n");
    await renderChromeSvg("mermaid", "graph TD;\n  A-->B;");

    const hanging = assert.rejects(
      renderChromeSvg("plantuml", `@startuml\n${heavy}\n@enduml`, { timeoutMs: 2_000 }),
      /plantuml render timed out/,
    );
    const mermaid = await renderChromeSvg("mermaid", "graph TD;\n  C-->D;", { timeoutMs: 1_500 });
    assert.ok(mermaid.includes("<svg"));
    await hanging;

    const svg = await renderChromeSvg("plantuml", "@startuml\nA -> B\n@enduml");
    assert.ok(svg.includes("<svg"));
  });

  it("renders D2 to SVG", async () => {
    const svg = await renderChromeSvg("d2", "x -> y");
    assert.ok(svg.includes("<svg"));
  });
});
