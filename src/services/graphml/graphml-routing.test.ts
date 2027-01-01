// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { GRAPHML_SAMPLE_IDS, getGraphmlSampleSource } from "@/constants/graphml-sample-diagrams";
import { parseGraphml } from "@/services/graphml/graphml-parser";
import { edgeRoute, layoutPlacedGraph, leafCards, placeGraph } from "@/services/graphml/graphml-routing";
import type { PolyPoint } from "@/services/graphml/graphml-types";

function route(source: string, index = 0) {
  const graph = placeGraph(parseGraphml(source));
  return edgeRoute(layoutPlacedGraph(graph), graph.edges[index]!, index)!;
}

const box = (id: string, x: number, y: number, extra = ""): string =>
  `<node id="${id}"><data key="x">${x}</data><data key="y">${y}</data>`
  + `<data key="width">100</data><data key="height">40</data>${extra}</node>`;
const keys = ["x", "y", "width", "height", "shape", "via", "sourceAnchor"]
  .map((name) => `<key id="${name}" attr.name="${name}"/>`).join("");
const graphml = (body: string): string => `<graphml>${keys}<graph edgedefault="directed">${body}</graph></graphml>`;

function segments(points: PolyPoint[]): [PolyPoint, PolyPoint][] {
  return points.slice(1).map((point, index) => [points[index]!, point]);
}

describe("graphml routing", () => {
  it("draws right-angled links that go around other nodes in every sample", () => {
    for (const id of GRAPHML_SAMPLE_IDS) {
      const graph = placeGraph(parseGraphml(getGraphmlSampleSource(id, "en")));
      const layout = layoutPlacedGraph(graph);
      const leaves = leafCards(graph);
      graph.edges.forEach((edge, index) => {
        const { points, rounded } = edgeRoute(layout, edge, index)!;
        if (!rounded || [edge.source, edge.target].some((end) => !leaves.some((card) => card.id === end))) {
          return;
        }
        for (const [a, b] of segments(points)) {
          expect(Math.min(Math.abs(a.x - b.x), Math.abs(a.y - b.y)), `${id} ${index}`).toBeLessThan(0.5);
          const crossed = leaves.filter((card) =>
            card.id !== edge.source && card.id !== edge.target
            && Math.max(a.x, b.x) > card.x + 1 && Math.min(a.x, b.x) < card.x + card.width - 1
            && Math.max(a.y, b.y) > card.y + 1 && Math.min(a.y, b.y) < card.y + card.height - 1);
          expect(crossed.map((card) => card.id), `${id} ${index}`).toEqual([]);
        }
      });
    }
  });

  it("keeps the route that came with the file", () => {
    const edge = (path: string): string =>
      '<edge source="a" target="b"><data key="e"><y:PolyLineEdge xmlns:y="y">'
      + `<y:Path ${path}</y:PolyLineEdge></data></edge>`;
    const nodes = box("a", 0, 0) + box("b", 300, 200);
    const own = route(graphml(nodes + edge('sx="0" sy="0" tx="0" ty="0"><y:Point x="50" y="220"/></y:Path>')));
    expect(own.rounded).toBe(false);
    expect(own.points[1]).toEqual({ x: 50, y: 220 });
    expect(route(graphml(nodes + edge('sx="0" sy="0" tx="0" ty="0"/>'))).rounded).toBe(true);
  });

  it("passes through manual bends and starts at the fixed anchor", () => {
    const { points } = route(graphml(
      `${box("a", 0, 0)}${box("b", 300, 200)}<edge source="a" target="b">`
      + '<data key="via">200.04,299.96</data><data key="sourceAnchor">bottom 0.25</data></edge>',
    ));
    expect(points[0]).toEqual({ x: 25, y: 40 });
    expect(segments(points).some(([a, b]) =>
      Math.min(a.x, b.x) <= 200.5 && Math.max(a.x, b.x) >= 199.5
      && Math.min(a.y, b.y) <= 300.5 && Math.max(a.y, b.y) >= 299.5)).toBe(true);
    // Соседние отрезки чередуются: точка на прямой или доля пикселя ломает скругление.
    const directions = segments(points).map(([a, b]) => (a.x === b.x ? "down" : a.y === b.y ? "across" : "slope"));
    expect(directions).not.toContain("slope");
    directions.slice(1).forEach((direction, index) => expect(direction).not.toBe(directions[index]));
  });

  it("ends on the outline of the shape, not on its box", () => {
    const shape = '<data key="shape">ellipse</data>';
    const { points } = route(graphml(
      `${box("a", 0, 0, shape)}${box("b", 0, 200)}<edge source="a" target="b">`
      + '<data key="sourceAnchor">bottom 0.2</data></edge>',
    ));
    expect(points[0]!.x).toBeCloseTo(20, 1);
    expect(points[0]!.y).toBeCloseTo(36, 1);
  });
});
