// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { renderGraphmlToSvg } from "@/services/graphml/graphml-engine";
import {
  buildCurvePath,
  decodeTextLayout,
  decodeVector,
  encodeTextLayout,
  encodeVector,
  type GraphmlVector,
} from "@/services/graphml/graphml-visual";

const VECTOR: GraphmlVector = {
  width: 40,
  height: 20,
  items: [
    { type: "path", d: "M0 0L40 20Z", fill: "#ff000080", stroke: "none", width: 1, dash: "4 2" },
    { type: "text", x: 5, y: 9, size: 12, color: "#112233", style: "b", text: "a|b" },
  ],
};

function graphml(nodeData: string, edgeData = ""): string {
  const keys = ["label", "x", "y", "width", "height", "shape", "fill", "stroke", "vector", "textLayout", "noLabel"]
    .map((name) => `<key id="${name}" for="node" attr.name="${name}" attr.type="string"/>`);
  const edgeKeys = ["sourceArrow", "targetArrow", "bends", "curve", "sourcePort", "targetPort"]
    .map((name) => `<key id="${name}" for="edge" attr.name="${name}" attr.type="string"/>`);
  const box = (x: number): string =>
    `<data key="x">${x}</data><data key="y">0</data><data key="width">80</data><data key="height">40</data>`;
  return `<graphml>${[...keys, ...edgeKeys].join("")}<graph edgedefault="directed">
    <node id="a"><data key="label">A</data>${box(0)}${nodeData}</node>
    <node id="b"><data key="label">B</data>${box(200)}</node>
    <edge source="a" target="b">${edgeData}</edge></graph></graphml>`;
}

describe("graphml visual keys", () => {
  it("keeps vectors and text layout through the text form", () => {
    expect(decodeVector(encodeVector(VECTOR))).toEqual(VECTOR);
    const runs = [
      { x: 1, y: 2, size: 12, anchor: "middle" as const, style: "bi", color: "#112233", rotate: -90 },
      { x: 3, y: 4, size: 10, anchor: "start" as const, style: "", color: "#000000", rotate: 0 },
    ];
    expect(decodeTextLayout(encodeTextLayout(runs))).toEqual(runs);
  });

  it("drops markup that is not path data, a colour or an embedded image", () => {
    const vector = decodeVector(
      '@10 10\nP|#000000|none|1||M0 0"/><script>alert(1)</script>\nP|url(x)|red"|1||M0 0L1 1\nI|0|0|5|5|https://example.com/a.png',
    );
    expect(vector?.items).toEqual([
      { type: "path", fill: "none", stroke: "none", width: 1, dash: "", d: "M0 0L1 1" },
    ]);
  });

  it("draws the vector and hides the label on request", async () => {
    const svg = await renderGraphmlToSvg(
      graphml(`<data key="shape">none</data><data key="noLabel">true</data><data key="vector">${encodeVector(VECTOR)}</data>`),
    );
    expect(svg).toContain('d="M0 0L40 20Z"');
    expect(svg).not.toMatch(/<text[^>]*>A</);
  });

  it("falls back to the plain label when it was edited after conversion", async () => {
    const layout = '<data key="textLayout">10 20 12 m - #000000;10 34 12 m - #000000</data>';
    const svg = await renderGraphmlToSvg(graphml(layout));
    expect(svg).toMatch(/<text[^>]*dominant-baseline="middle"[^>]*>A</);
  });

  it("uses exact ports, curves and arrow heads", async () => {
    const svg = await renderGraphmlToSvg(graphml("", [
      '<data key="sourceArrow">diamond</data><data key="targetArrow">zeroMany</data>',
      '<data key="curve">bezier</data><data key="bends">100,0 150,40</data>',
      '<data key="sourcePort">40,0</data><data key="targetPort">-40,0</data>',
    ].join("")));
    expect(svg).toContain("graphml-head-diamond-");
    expect(svg).toContain("graphml-head-zeroMany-");
    expect(svg).toMatch(/<path d="M [\d. ]+ C [\d. ]+"/);
  });

  it("refuses a bezier with a wrong number of points", () => {
    expect(buildCurvePath([{ x: 0, y: 0 }, { x: 1, y: 1 }], "bezier")).toBeUndefined();
  });
});
