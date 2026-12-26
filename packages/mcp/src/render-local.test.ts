import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, describe, it } from "node:test";
import { generateDiagramScaffold } from "../../../packages/shared/src/agent-diagram.js";
import { attachDiagramImage } from "./attach-image.js";
import { closeChromeRenderer, renderChromePng, renderChromeSvg } from "./chrome-renderer.js";
import { rasterizeSvg } from "./rasterize-svg.js";
import {
  MAX_PREVIEW_PIXELS,
  MAX_PREVIEW_SIDE_PX,
  PNG_MIME_TYPE,
} from "./render-limits.js";
import { renderDiagramImage, type DiagramImage } from "./render-image.js";
import { renderWiremarkSvg } from "./wiremark-svg.js";

describe("local diagram images", () => {
  it("rasterizes a WireMark scaffold to PNG", () => {
    const source = generateDiagramScaffold({
      request: "wireframe",
      format: "wiremark",
      locale: "ru",
    }).scaffold.source;
    const png = rasterizeSvg(renderWiremarkSvg(source));
    assert.equal(png[0], 0x89);
    assert.equal(png[1], 0x50);
    assert.ok(png.byteLength > 500);
  });

  it("rasterizes a GraphML scaffold to PNG", async () => {
    const source = generateDiagramScaffold({
      request: "graph",
      format: "graphml",
      count: 3,
    }).scaffold.source;
    const image = await renderDiagramImage("graphml", source);
    assert.equal(image.mimeType, PNG_MIME_TYPE);
    assert.ok(Buffer.from(image.base64, "base64").byteLength > 500);
  });
});

/** Width and height from the PNG header. */
function pngSize(png: Uint8Array): { width: number; height: number } {
  const bytes = Buffer.from(png);
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

function svgText(image: DiagramImage): string {
  return Buffer.from(image.svg!.base64, "base64").toString("utf8");
}

describe("browser diagram images", () => {
  after(async () => {
    await closeChromeRenderer();
  });

  it("renders the scaffold of every browser language", async () => {
    for (const format of ["plantuml", "mermaid", "d2", "structurizr"] as const) {
      const source = generateDiagramScaffold({
        request: `${format} diagram`,
        format,
        locale: "ru",
      }).scaffold.source;
      const image = await renderDiagramImage(format, source);
      assert.equal(image.mimeType, PNG_MIME_TYPE, format);
    }
  });

  it("draws foreignObject content into the PNG", async () => {
    const svg = (body: string) =>
      `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20">${body}</svg>`;
    const html = await renderChromePng(
      svg(
        '<foreignObject width="40" height="20"><div xmlns="http://www.w3.org/1999/xhtml" style="background:#000;height:20px"></div></foreignObject>',
      ),
    );
    const rect = await renderChromePng(svg('<rect width="40" height="20" fill="#000"/>'));
    const blank = await renderChromePng(svg(""));
    assert.deepEqual(Buffer.from(html), Buffer.from(rect));
    assert.notDeepEqual(Buffer.from(html), Buffer.from(blank));
    assert.deepEqual(pngSize(html), { width: 80, height: 40 });
  });

  it("keeps Mermaid flowchart labels in the PNG", async () => {
    const svg = await renderChromeSvg(
      "mermaid",
      "flowchart TD\n  A[Старт<br>заказа] --> B[Готово]",
    );
    assert.match(svg, /Готово/);
    const withoutLabels = svg.replace(/<foreignObject[\s\S]*?<\/foreignObject>/g, "");
    assert.notEqual(withoutLabels, svg);
    assert.notDeepEqual(
      Buffer.from(await renderChromePng(svg)),
      Buffer.from(await renderChromePng(withoutLabels)),
    );
  });

  it("limits the PNG of a long narrow diagram", async () => {
    const chain = Array.from({ length: 80 }, (_, i) => `n${i} -> n${i + 1}`).join("\n");
    const image = await renderDiagramImage("d2", chain);
    const { width, height } = pngSize(Buffer.from(image.base64, "base64"));
    assert.ok(height <= MAX_PREVIEW_SIDE_PX, `height ${height}`);
    assert.ok(width * height <= MAX_PREVIEW_PIXELS, `${width}×${height}`);
  });

  it("renders C4 with its bundled include", async () => {
    const image = await renderDiagramImage(
      "plantuml",
      '@startuml\n!include <C4/C4_Container>\nPerson(u, "Buyer")\nContainer(w, "Web", "Vue")\nRel(u, w, "opens")\n@enduml',
    );
    const svg = svgText(image);
    for (const label of ["Buyer", "Web", "opens"]) assert.ok(svg.includes(label), label);
  });

  it("stacks every Structurizr view", async () => {
    const image = await renderDiagramImage(
      "structurizr",
      `workspace "Shop" {
  model {
    buyer = person "Buyer"
    shop = softwareSystem "Shop" {
      web = container "Web"
    }
    buyer -> web "opens"
  }
  views {
    systemContext shop "ContextView" {
      include *
      autoLayout
    }
    container shop "ContainerView" {
      include *
      autoLayout
    }
  }
}`,
    );
    const svg = svgText(image);
    for (const label of ["ContextView", "ContainerView", "Buyer", "Web"]) {
      assert.ok(svg.includes(label), label);
    }
  });

  it("renders Code2Graph's own Mermaid types", async () => {
    for (const [fixture, label] of [
      ["01-waterfall-basic.mmd", "Итог"],
      ["10-bubble-bcg.mmd", "Продукт B"],
    ]) {
      const source = readFileSync(
        new URL(`../../../sandbox/fixtures/${fixture}`, import.meta.url),
        "utf8",
      );
      const svg = svgText(await renderDiagramImage("mermaid", source));
      assert.ok(svg.includes(label), fixture);
    }
  });

  it("returns imageError instead of the PlantUML error page", async () => {
    const cases = [
      ["@startuml\nAlice -> Bob\nfoo bar ((\n@enduml", /Syntax Error.* at line 3: foo bar \(\(/],
      ["@startuml\n!include nope.puml\nA -> B\n@enduml", /external includes: nope\.puml/],
      ["@startuml\n!include <C4/Nope>\nA -> B\n@enduml", /Failed to load include: plantuml-lib\/C4\/Nope\.puml/],
      ["@startjson\n{ bad\n@endjson", /does not sound like JSON data/],
      ["@startdot\ndigraph G { A -> B }\n@enddot", /@startdot is not recognized/],
    ] as const;
    for (const [source, expected] of cases) {
      const result = await attachDiagramImage({ format: "plantuml", source });
      assert.equal(result.content.length, 1, source);
      const [block] = result.content;
      assert.ok(block.type === "text");
      assert.match(JSON.parse(block.text).imageError, expected);
    }
  });

  it("does not take error words in a label for an error", async () => {
    const image = await renderDiagramImage(
      "plantuml",
      "@startuml\nServer --> Client: Syntax Error?\nClient -> Client: An error has occurred\n@enduml",
    );
    assert.equal(image.mimeType, PNG_MIME_TYPE);
  });
});
