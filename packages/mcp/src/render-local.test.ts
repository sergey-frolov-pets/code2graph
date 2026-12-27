import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, describe, it } from "node:test";
import { Resvg } from "@resvg/resvg-js";
import { generateDiagramScaffold } from "../../../packages/shared/src/agent-diagram.js";
import { closeChromeRenderer } from "./chrome-renderer.js";
import { rasterizeSvg } from "./rasterize-svg.js";
import { PNG_MIME_TYPE, PREVIEW_MAX_SIDE_PX } from "./render-limits.js";
import { renderDiagramImage } from "./render-image.js";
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

/** Pixels darker than any box border or fill: only label text leaves them. */
function countDarkPixels(pngBase64: string): number {
  const probe = new Resvg(
    `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><image width="400" height="400" href="data:image/png;base64,${pngBase64}"/></svg>`,
    { background: "#ffffff" },
  ).render();
  const { pixels } = probe;
  let dark = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) < 90) dark += 1;
  }
  return dark;
}

function pngSize(pngBase64: string): { width: number; height: number } {
  const bytes = Buffer.from(pngBase64, "base64");
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

function svgText(base64: string): string {
  return Buffer.from(base64, "base64").toString("utf8");
}

describe("browser diagram images", () => {
  after(async () => {
    await closeChromeRenderer();
  });

  it("renders every scaffold without an error picture", async () => {
    const cases = [
      { format: "plantuml", request: "sequence checkout" },
      { format: "plantuml", request: "C4 context" },
      { format: "mermaid", request: "mermaid flowchart" },
      { format: "d2", request: "d2 sequence" },
      { format: "structurizr", request: "structurizr context" },
    ] as const;

    for (const item of cases) {
      const source = generateDiagramScaffold({ ...item, locale: "ru" }).scaffold.source;
      const image = await renderDiagramImage(item.format, source);
      assert.equal(image.mimeType, PNG_MIME_TYPE);
      assert.ok(image.svg, `${item.format} has no SVG original`);
    }
  });

  it("keeps Mermaid flowchart labels in the PNG", async () => {
    const image = await renderDiagramImage("mermaid", "flowchart TD\n  A[Подпись узла]");
    assert.ok(countDarkPixels(image.base64) > 100, "label text is missing");
  });

  it("returns a well-formed SVG for labels with line breaks", async () => {
    const image = await renderDiagramImage("mermaid", 'flowchart TD\n  A["first<br>second"]');
    assert.ok(countDarkPixels(image.base64) > 100);
    assert.doesNotMatch(svgText(image.svg!.base64), /<br>/);
  });

  it("resolves C4 includes for PlantUML", async () => {
    const image = await renderDiagramImage(
      "plantuml",
      '@startuml\n!include <C4/C4_Context>\nPerson(a, "Клиент")\nSystem(b, "Магазин")\nRel(a, b, "Покупает")\n@enduml',
    );
    assert.match(svgText(image.svg!.base64), /Клиент/);
  });

  it("stacks all Structurizr views", async () => {
    const image = await renderDiagramImage(
      "structurizr",
      `workspace {
        model {
          user = person "Buyer"
          shop = softwareSystem "Shop" {
            web = container "Storefront"
          }
          user -> web "Uses"
        }
        views {
          systemContext shop "Context" {
            include *
          }
          container shop "Containers" {
            include *
          }
        }
      }`,
    );
    const svg = svgText(image.svg!.base64);
    assert.match(svg, /Buyer/);
    assert.match(svg, /Storefront/);
  });

  it("reports a broken PlantUML source as an error", async () => {
    await assert.rejects(
      renderDiagramImage("plantuml", "@startuml\nA -> B\n!!! nonsense\n@enduml"),
      /Invalid plantuml source, line 3/,
    );
  });

  it("points at the user's line when includes are expanded", async () => {
    await assert.rejects(
      renderDiagramImage(
        "plantuml",
        '@startuml\n!include <C4/C4_Context>\nPerson(a, "Buyer")\nfoo bar ((\n@enduml',
      ),
      /Invalid plantuml source, line 4: .*: foo bar \(\(/,
    );
  });

  it("reports errors PlantUML draws without a source listing", async () => {
    const cases = [
      ["@startjson\n{ bad\n@endjson", /does not sound like JSON data/],
      ["@startdot\ndigraph G { A -> B }\n@enddot", /@startdot is not recognized/],
    ] as const;
    for (const [source, expected] of cases) {
      await assert.rejects(renderDiagramImage("plantuml", source), expected);
    }
  });

  it("does not take error words in a label for an error", async () => {
    const image = await renderDiagramImage(
      "plantuml",
      "@startuml\nServer --> Client: Syntax Error?\n@enduml",
    );
    assert.equal(image.mimeType, PNG_MIME_TYPE);
  });

  it("explains errors in words, not in dictionary keys", async () => {
    await assert.rejects(
      renderDiagramImage("plantuml", "@startuml\n!include nope.puml\nA -> B\n@enduml"),
      /does not load external includes: nope\.puml/,
    );
    await assert.rejects(
      renderDiagramImage("structurizr", "workspace {\n model {\n u = person\n }\n}"),
      /Line 3: element name is missing/,
    );
  });

  it("reports why Mermaid rejected a source", async () => {
    await assert.rejects(
      renderDiagramImage("mermaid", "flowchart TD\n  A -->"),
      /Parse error on line \d+/,
    );
  });

  it("renders Code2Graph's own Mermaid types", async () => {
    const image = await renderDiagramImage("mermaid", "waterfall\n=40 : Q1\n+15 : Q2\n=55 : Total");
    assert.match(svgText(image.svg!.base64), /Total/);
  });

  it("does not blow a narrow chain up to the full width", async () => {
    const chain = Array.from({ length: 20 }, (_, i) => `n${i} -> n${i + 1}`).join("\n");
    const { width, height } = pngSize((await renderDiagramImage("d2", chain)).base64);
    assert.ok(width * height <= 4_100_000, `${width}x${height}`);
  });

  it("keeps the longest side of the PNG within the limit", async () => {
    const chain = Array.from({ length: 80 }, (_, i) => `n${i} -> n${i + 1}`).join("\n");
    const { height } = pngSize((await renderDiagramImage("d2", chain)).base64);
    assert.ok(height <= PREVIEW_MAX_SIDE_PX, `height ${height}`);
  });

  it("does not request images from other hosts", async () => {
    let hits = 0;
    const server = createServer((_req, res) => {
      hits += 1;
      res.end();
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    try {
      const url = `http://127.0.0.1:${port}/x.png`;
      await renderDiagramImage("mermaid", `flowchart TD\n  A["<img src='${url}'/> label"]`);
      await renderDiagramImage("d2", `x: { icon: ${url} }`);
    } finally {
      server.close();
    }
    assert.equal(hits, 0);
  });
});
