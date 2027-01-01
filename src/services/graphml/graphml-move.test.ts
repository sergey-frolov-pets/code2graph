// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { GRAPHML_SAMPLE_IDS, getGraphmlSampleSource } from "@/constants/graphml-sample-diagrams";
import { emitGraphmlFromIr } from "@/services/conversion/emit/emit-graphml";
import { parseGraphmlToIr } from "@/services/conversion/parse/parse-graphml";
import errorProcessGraphml from "@/services/graphml/fixtures/fix-error-img-v02.graphml?raw";
import tccYedGraphml from "@/services/graphml/fixtures/tcc-yed.graphml?raw";
import { layoutAbsolute, layoutGraph } from "@/services/graphml/graphml-layout";
import { moveGraphmlNode } from "@/services/graphml/graphml-move";
import { parseGraphml } from "@/services/graphml/graphml-parser";

function move(source: string, id: string, x: number, y: number): string {
  const next = moveGraphmlNode(source, id, { x, y });
  expect(next).not.toBeNull();
  return next ?? "";
}

function geometries(source: string) {
  return new Map(parseGraphml(source).nodes.map((node) => [node.id, node.geometry]));
}

function changedLines(before: string, after: string): string[] {
  const old = before.split("\n");
  return after.split("\n").filter((line, index) => line !== old[index]);
}

const grouped = `<?xml version="1.0"?>
<graphml xmlns="http://graphml.graphdrawing.org/xmlns">
  <key id="px" for="node" attr.name="x" attr.type="double"/>
  <key id="py" for="node" attr.name="y" attr.type="double"/>
  <key id="w" for="node" attr.name="width" attr.type="double"/>
  <key id="h" for="node" attr.name="height" attr.type="double"/>
  <key id="b" for="edge" attr.name="bends" attr.type="string"/>
  <key id="l" for="edge" attr.name="label" attr.type="string"/>
  <!-- <node id="inner"> в комментарии -->
  <graph edgedefault="directed">
    <node id="box"><data key="px">100</data><data key="py">50</data><data key="w">300</data><data key="h">200</data>
      <graph>
        <node id="inner"><data key="px">10</data><data key="py">20</data><data key="w">80</data><data key="h">40</data></node>
        <node id="deep"><data key="px">150</data><data key="py">20</data><data key="w">80</data><data key="h">40</data></node>
      </graph>
    </node>
    <node id='out &amp; "co"'><data key="px">500</data><data key="py">50</data><data key="w">80</data><data key="h">40</data></node>
    <edge source="inner" target="deep"><data key="l">in</data><data key="b">200,60 220,60</data></edge>
    <edge source="inner" target='out &amp; "co"'><data key="l">out</data><data key="b">300,10</data></edge>
  </graph>
</graphml>
`;

describe("moveGraphmlNode", () => {
  it("changes only the coordinates of the moved node", () => {
    const next = move(grouped, 'out & "co"', 12.345, -7);
    expect(changedLines(grouped, next)).toEqual([
      `    <node id='out &amp; "co"'><data key="px">512.35</data><data key="py">43</data><data key="w">80</data><data key="h">40</data></node>`,
    ]);
  });

  it("carries nested nodes and inner bends along with a group", () => {
    const next = move(grouped, "box", 30, 40);
    expect(geometries(next).get("box")).toMatchObject({ x: 130, y: 90 });
    expect(geometries(next).get("inner")).toMatchObject({ x: 140, y: 110 });
    expect(next).toContain('<node id="inner"><data key="px">10</data>');
    expect(next).toContain("230,100 250,100");
    expect(next).toContain(">300,10<");
  });

  it("returns null for an unknown node, a zero shift, and broken XML", () => {
    expect(moveGraphmlNode(grouped, "nope", { x: 1, y: 1 })).toBeNull();
    expect(moveGraphmlNode(grouped, "inner", { x: 0.001, y: 0 })).toBeNull();
    expect(moveGraphmlNode("<graphml>", "inner", { x: 1, y: 1 })).toBeNull();
  });

  it("pins the automatic layout before the first move", () => {
    for (const id of GRAPHML_SAMPLE_IDS) {
      const source = getGraphmlSampleSource(id, "en");
      const before = parseGraphml(source);
      const layout = layoutGraph(before, before.direction);
      const target = before.nodes[before.nodes.length - 1]!;
      const next = move(source, target.id, 50, 60);
      const after = parseGraphml(next);
      expect(after.edges).toEqual(before.edges);
      expect(after.nodes.map((node) => node.label)).toEqual(before.nodes.map((node) => node.label));
      for (const node of after.nodes) {
        const placed = layout.node(node.id);
        const shift = node.id === target.id ? { x: 50, y: 60 } : { x: 0, y: 0 };
        expect(node.geometry!.x).toBeCloseTo(placed.x - placed.width / 2 + shift.x, 1);
        expect(node.geometry!.y).toBeCloseTo(placed.y - placed.height / 2 + shift.y, 1);
      }
    }
  });

  it("keeps opposite arrows of one pair apart after pinning", () => {
    const after = parseGraphml(move(getGraphmlSampleSource("flow", "en"), "db", 40, 10));
    const layout = layoutAbsolute(after);
    const starts = new Map<string, { x: number; y: number }>();
    after.edges.forEach((edge, index) => {
      const points = layout.edge({ v: edge.source, w: edge.target, name: `e${index}` }).points;
      const forward = edge.source < edge.target;
      const end = points[forward ? 0 : points.length - 1];
      const pair = [edge.source, edge.target].sort().join();
      const other = starts.get(pair);
      if (other) {
        expect(Math.hypot(end.x - other.x, end.y - other.y)).toBeGreaterThan(10);
      }
      starts.set(pair, end);
    });
    expect(starts.size).toBeLessThan(after.edges.length);
  });

  it("pins self-closing, empty and one-line nodes without clashing key ids", () => {
    const source = '<graphml><key id="x" for="edge" attr.name="label"/><graph><node id="a"/><node id="b"></node>'
      + '<edge source="a" target="b"/></graph></graphml>';
    const next = move(source, "a", 5, 5);
    expect(next).toContain('<key id="x2" for="node" attr.name="x"');
    expect([...geometries(next).values()].every(Boolean)).toBe(true);
    expect(next).not.toContain("\n");
  });

  it("keeps a yEd file as written except for numbers", () => {
    const source = tccYedGraphml;
    const before = parseGraphml(source);
    const edge = before.edges.find((item) => item.label && item.labelBox)!;
    const next = move(source, edge.target, 40, 25);
    const moved = before.nodes.find((node) => node.id === edge.target)!;
    expect(geometries(next).get(edge.target)!.x).toBeCloseTo(moved.geometry!.x + 40, 1);
    const digits = /-?\d+(\.\d+)?(E-?\d+)?/g;
    expect(next.replace(digits, "#")).toBe(source.replace(digits, "#"));
    expect(next.split("\n")).toHaveLength(source.split("\n").length);
  });

  it("keeps a yEd edge label on its line", () => {
    const node = (id: string, y: number) =>
      `<node id="${id}"><data key="n"><y:ShapeNode><y:Geometry x="0" y="${y}" width="100" height="40"/></y:ShapeNode></data></node>`;
    // Линия идёт от (50, 40) до (50, 240), подпись стоит на её середине.
    const source = '<graphml xmlns:y="http://www.yworks.com/xml/graphml"><graph edgedefault="directed">'
      + node("a", 0) + node("b", 240)
      + '<edge source="a" target="b"><data key="e"><y:PolyLineEdge>'
      + '<y:EdgeLabel x="-10" y="95" width="20" height="10">yes</y:EdgeLabel>'
      + "</y:PolyLineEdge></data></edge></graph></graphml>";
    for (const id of ["a", "b"]) {
      const after = parseGraphml(move(source, id, 120, -30));
      const route = layoutAbsolute(after).edge({ v: "a", w: "b", name: "e0" });
      const [start, end] = route.points;
      expect(route.labelPoint.x).toBeCloseTo((start.x + end.x) / 2, 1);
      expect(route.labelPoint.y).toBeCloseTo((start.y + end.y) / 2, 1);
    }
  });

  it("moves bends of a yEd table only through the table itself", () => {
    const source = errorProcessGraphml;
    const before = parseGraphml(source);
    const after = parseGraphml(move(source, "n0", 100, 10));
    before.edges.forEach((edge, index) => {
      edge.bends?.forEach((bend, at) => {
        expect(after.edges[index]!.bends![at]!.x).toBeCloseTo(bend.x + 100, 1);
        expect(after.edges[index]!.bends![at]!.y).toBeCloseTo(bend.y + 10, 1);
      });
    });
  });

  it("updates the embedded IR so that conversion sees the new place", () => {
    for (const includeYedGraphics of [false, true]) {
      const source = emitGraphmlFromIr(
        {
          version: 2,
          kind: "graph",
          direction: "TB",
          nodes: [
            { id: "a", label: 'A & "quoted"', groupId: "g", matchConfidence: 1 },
            { id: "b", label: "B", matchConfidence: 1 },
          ],
          edges: [{ id: "e", source: "a", target: "b", matchConfidence: 1 }],
          groups: [{ id: "g", label: "G" }],
          extras: {},
          metadata: { sourceFormat: "mermaid" },
        } as unknown as Parameters<typeof emitGraphmlFromIr>[0],
        { includeYedGraphics },
      );
      const old = geometries(source).get("a")!;
      const next = move(source, "g", 70, 30);
      expect(geometries(next).get("a")).toMatchObject({
        x: expect.closeTo(old.x + 70, 1) as number,
        y: expect.closeTo(old.y + 30, 1) as number,
      });
      const node = parseGraphmlToIr(next, "graphml").nodes.find((item) => item.id === "a");
      expect(node?.label).toBe('A & "quoted"');
      expect(node?.visual?.x).toBeCloseTo(old.x + 70, 1);
    }
  });
});
