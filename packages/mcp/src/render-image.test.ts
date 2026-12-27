import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DiagramImageError } from "./diagram-image-error.js";
import {
  renderDiagramImage,
  type RenderDependencies,
} from "./render-image.js";
import { PNG_MIME_TYPE, SVG_MIME_TYPE } from "./render-limits.js";

const PNG_BYTES = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const SVG_TEXT = '<svg xmlns="http://www.w3.org/2000/svg"></svg>';

/** Deps stub: chrome render returns SVG; any network access would be a bug. */
function createDeps(
  chromeSvg: (type: string, source: string) => Promise<string> = async () => SVG_TEXT,
  extras: Partial<RenderDependencies> = {},
): RenderDependencies {
  return {
    renderChromeSvg: chromeSvg,
    renderGraphmlSvg: () => "<svg></svg>",
    renderWiremarkSvg: () => "<svg></svg>",
    rasterizeSvg: () => PNG_BYTES,
    snapshotSvg: async () => PNG_BYTES,
    ...extras,
  };
}

describe("renderDiagramImage (local only)", () => {
  it("renders plantuml via the local chrome renderer, PNG + SVG original", async () => {
    const calls: string[] = [];
    const deps = createDeps(async (type, source) => {
      calls.push(`${type}:${source}`);
      return SVG_TEXT;
    });

    const image = await renderDiagramImage(
      "plantuml",
      "@startuml\nAlice -> Bob\n@enduml",
      deps,
    );
    assert.deepEqual(calls, ["plantuml:@startuml\nAlice -> Bob\n@enduml"]);
    assert.equal(image.mimeType, PNG_MIME_TYPE);
  });

  it("renders structurizr in the same browser renderer", async () => {
    const calls: string[] = [];
    const deps = createDeps(async (type) => {
      calls.push(type);
      return "<svg xmlns=\"http://www.w3.org/2000/svg\"><rect/></svg>";
    });
    const image = await renderDiagramImage("structurizr", "workspace {}", deps);
    assert.deepEqual(calls, ["structurizr"]);
    assert.equal(image.mimeType, PNG_MIME_TYPE);
    assert.ok(Buffer.from(image.svg!.base64, "base64").toString("utf8").includes("<rect/>"));
  });

  it("reports a PlantUML error picture as an error", async () => {
    const errorSvg = [
      '<svg xmlns="http://www.w3.org/2000/svg">',
      '<text fill="#33FF02">PlantUML version 1 / x</text>',
      '<text fill="#000000">[From textarea (line 4) ]</text>',
      '<text fill="#33FF02">A -&gt; B</text>',
      '<text fill="#33FF02">bad</text>',
      '<text fill="#FF0000"> Syntax Error?</text>',
      "</svg>",
    ].join("");
    await assert.rejects(
      () => renderDiagramImage(
          "plantuml",
          "@startuml\n\nA -> B\nbad\n@enduml",
          createDeps(async () => errorSvg),
        ),
      /Invalid plantuml source, line 4: Syntax Error\?: bad/,
    );
  });

  it("returns SVG directly when imageFormat=svg", async () => {
    const image = await renderDiagramImage("d2", "x -> y", createDeps(), {
      imageFormat: "svg",
    });
    assert.equal(image.mimeType, SVG_MIME_TYPE);
    assert.equal(image.svg, undefined);
  });

  it("snapshots mermaid in the browser and keeps the SVG original", async () => {
    let rasterized = "";
    const deps = createDeps(undefined, {
      snapshotSvg: async (svg) => {
        rasterized = svg;
        return PNG_BYTES;
      },
    });
    const image = await renderDiagramImage("mermaid", "flowchart LR\n  A-->B", deps);
    assert.equal(rasterized, SVG_TEXT);
    assert.equal(image.mimeType, PNG_MIME_TYPE);
    assert.equal(image.svg?.mimeType, SVG_MIME_TYPE);
  });

  it("renders graphml and wiremark locally without the chrome engine", async () => {
    let chromeCalled = false;
    const deps = createDeps(async () => {
      chromeCalled = true;
      return SVG_TEXT;
    });
    for (const format of ["graphml", "wiremark"] as const) {
      const image = await renderDiagramImage(format, "source", deps);
      assert.equal(image.mimeType, PNG_MIME_TYPE);
    }
    assert.equal(chromeCalled, false);
  });

  it("wraps local renderer failures in DiagramImageError", async () => {
    const deps = createDeps(async () => {
      throw new Error("engine exploded");
    });
    await assert.rejects(
      () => renderDiagramImage("plantuml", "@startuml\n@enduml", deps),
      (error: unknown) => {
        assert.ok(error instanceof DiagramImageError);
        assert.match(error.message, /Local plantuml renderer failed: engine exploded/);
        return true;
      },
    );
  });

  it("rejects empty sources", async () => {
    await assert.rejects(
      () => renderDiagramImage("plantuml", "   ", createDeps()),
      DiagramImageError,
    );
  });

  it("rejects unknown formats", async () => {
    await assert.rejects(
      () => renderDiagramImage("kroki", "x", createDeps()),
      (error: unknown) => {
        assert.ok(error instanceof DiagramImageError);
        assert.match(error.message, /No image renderer for kroki/);
        return true;
      },
    );
  });

  it("times out a hanging local render", async () => {
    const deps = createDeps(() => new Promise<string>(() => undefined));
    const image = await renderDiagramImage("mermaid", "x", deps).then(
      () => "resolved",
      (error: unknown) => (error instanceof DiagramImageError ? error.message : String(error)),
    );
    assert.match(String(image), /timed out/);
  });
});
