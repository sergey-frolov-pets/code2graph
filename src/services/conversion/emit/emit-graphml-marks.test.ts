// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { convertDiagram } from "@/services/conversion/pipeline/convert-diagram";
import { parseGraphml } from "@/services/graphml/graphml-engine";

async function toGraphml(source: string) {
  const result = await convertDiagram({
    source, sourceFormat: "mermaid", targetFormat: "graphml", mode: "source", locale: "en",
  });
  return parseGraphml(result.targetSource!);
}

describe("GraphML from source only", () => {
  it("draws start, end and fork marks of a state diagram", async () => {
    const graph = await toGraphml(
      "stateDiagram-v2\n  state f <<fork>>\n  [*] --> f\n  f --> A\n  f --> B\n  A --> [*]\n  B --> [*]",
    );
    const size = (id: string) => graph.nodes.find((node) => node.id === id)?.geometry;
    expect(size("start")).toMatchObject({ width: 20, height: 20 });
    expect(size("end")).toMatchObject({ width: 22, height: 22 });
    expect(size("f")?.height).toBe(8);
    expect(graph.edges.filter((edge) => edge.target === "end")).toHaveLength(2);
  });

  it("shows ER cardinality with edge ends instead of text", async () => {
    const graph = await toGraphml("erDiagram\n  A ||--o{ B : has");
    expect(graph.edges[0]).toMatchObject({
      label: "has",
      visual: { sourceArrow: "one", targetArrow: "zeroMany" },
    });
  });

  it("shows UML relation heads", async () => {
    const graph = await toGraphml("classDiagram\n  class A\n  class B\n  A *-- B : owns\n  B --|> A");
    expect(graph.edges[0]?.visual?.sourceArrow).toBe("diamond");
    expect(graph.edges[1]?.visual?.targetArrow).toBe("triangle");
  });
});
