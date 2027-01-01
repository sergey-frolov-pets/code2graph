// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { convertDiagram } from "@/services/conversion/pipeline/convert-diagram";
import { getTargetKindOptions, isTargetFormatBlocked } from "@/services/conversion/conversion-route";
import { emitGraphmlScene } from "@/services/conversion/trace/emit-scene";
import { traceSvgScene } from "@/services/conversion/trace/trace-svg";
import { parseGraphml } from "@/services/graphml/graphml-engine";

const svg = (body: string, size = "0 0 400 300"): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${size}">${body}</svg>`;

/** Так PlantUML пишет два класса и наследование между ними. */
const PLANTUML = svg(`<g>
  <g class="title"><text x="80" y="15" font-size="14" font-weight="700">Схема</text></g>
  <g class="entity" data-qualified-name="Parent" id="ent1">
    <rect x="50" y="30" width="100" height="48" rx="3" fill="#F1F1F1" stroke="#181818"/>
    <text x="70" y="50" font-size="14">Parent</text>
    <line x1="51" y1="60" x2="149" y2="60" stroke="#181818"/>
  </g>
  <g class="entity" data-qualified-name="Child" id="ent2">
    <rect x="50" y="180" width="100" height="48" rx="3" fill="#FFCCDD" stroke="#181818"/>
    <text x="70" y="200" font-size="14">Child</text>
  </g>
  <g class="link" data-entity-1="ent1" data-entity-2="ent2" data-link-type="extension">
    <path d="M100,96 C100,120 100,150 100,180" fill="none" stroke="#181818"/>
    <polygon points="100,78 94,96 106,96 100,78" fill="none" stroke="#181818"/>
  </g></g>`);

describe("traceSvgScene", () => {
  it("keeps PlantUML entities, their look and the relation head", () => {
    const scene = traceSvgScene(PLANTUML)!;
    expect(scene.title).toBe("Схема");
    const parent = scene.nodes.find((node) => node.id === "Parent")!;
    const child = scene.nodes.find((node) => node.id === "Child")!;
    expect(parent).toMatchObject({ label: "Parent", shape: "rectangle", radius: 3, fill: "#f1f1f1" });
    expect(parent.box).toEqual({ x: 50, y: 30, width: 100, height: 48 });
    expect(parent.vector?.items).toHaveLength(1);
    expect(child.fill).toBe("#ffccdd");
    expect(scene.edges).toHaveLength(1);
    expect(scene.edges[0]).toMatchObject({
      source: "Parent",
      target: "Child",
      sourceArrow: "triangle",
      targetArrow: "none",
      curve: "bezier",
    });
  });

  it("joins loose lines and arrow heads into an edge with its label", () => {
    const scene = traceSvgScene(svg(`
      <rect x="20" y="20" width="80" height="40" fill="#eee" stroke="#000"/><text x="40" y="44">Start</text>
      <rect x="20" y="160" width="80" height="40" fill="#eee" stroke="#000"/><text x="40" y="184">Stop</text>
      <line x1="60" y1="60" x2="60" y2="158" stroke="#123456"/>
      <polygon points="56,150 60,160 64,150 60,154" fill="#123456" stroke="#123456"/>
      <text x="66" y="110">go</text>`))!;
    expect(scene.edges).toHaveLength(1);
    expect(scene.edges[0]).toMatchObject({
      source: "Start", target: "Stop", label: "go", color: "#123456", targetArrow: "arrow",
    });
  });

  it("keeps chart lines as decoration, not as links between bars", () => {
    const chart = svg(`
      <rect x="20" y="100" width="30" height="100" fill="#0000ff"/>
      <rect x="120" y="60" width="30" height="140" fill="#0000ff"/>
      <line x1="50" y1="150" x2="120" y2="150" stroke="#999999"/><text x="20" y="220">Q1</text>`);
    expect(traceSvgScene(chart, undefined, false)!.edges).toHaveLength(0);
    expect(traceSvgScene(chart, undefined, false)!.nodes.some((node) => node.kind === "decoration")).toBe(true);
    expect(traceSvgScene(chart, undefined, true)!.edges).toHaveLength(1);
  });

  it("ignores a picture with a syntax error", () => {
    expect(traceSvgScene(svg('<text x="5" y="20">[From textarea (line 3) ]</text>'))).toBeUndefined();
    expect(traceSvgScene("not svg")).toBeUndefined();
  });

  it("writes GraphML that the engine reads back with the same geometry", () => {
    const parsed = parseGraphml(emitGraphmlScene(traceSvgScene(PLANTUML)!));
    const child = parsed.nodes.find((node) => node.id === "Child")!;
    expect(child.geometry).toMatchObject({ x: 50, y: 180, width: 100, height: 48 });
    expect(parsed.edges[0]?.visual?.sourceArrow).toBe("triangle");
  });
});

describe("conversion to GraphML with a preview", () => {
  const GANTT = "gantt\n  title План\n  section A\n  Задача :a1, 2026-01-01, 3d";
  const GANTT_SVG = svg('<rect x="20" y="20" width="90" height="20" fill="#8a90dd" stroke="#534fbc"/><text x="30" y="35">Задача</text>');

  it("opens GraphML for charts only when there is a picture to trace", async () => {
    const PIE = 'pie\n  "A" : 40';
    expect(isTargetFormatBlocked(PIE, "mermaid", "graphml")).toBe(true);
    expect(isTargetFormatBlocked(PIE, "mermaid", "graphml", true)).toBe(false);
    const kinds = getTargetKindOptions(GANTT, "mermaid", "graphml").map((option) => option.kind);
    expect(kinds).not.toContain("gantt");
    expect(getTargetKindOptions(GANTT, "mermaid", "graphml", true)[0]?.kind).toBe("gantt");

    const input = { source: GANTT, sourceFormat: "mermaid", targetFormat: "graphml", locale: "ru" } as const;
    expect((await convertDiagram(input)).ok).toBe(false);
    const traced = await convertDiagram({ ...input, previewSvg: GANTT_SVG });
    expect(traced.ok).toBe(true);
    expect(traced.report.lossIds).toEqual(["loss.effects", "loss.chartSemantics"]);
    expect(parseGraphml(traced.targetSource!).nodes[0]?.label).toBe("Задача");
  });

  it("keeps the meaning for the way back", async () => {
    const source = "@startuml\nclass Parent\nclass Child\nParent <|-- Child\n@enduml";
    const traced = await convertDiagram({
      source, sourceFormat: "plantuml", targetFormat: "graphml", previewSvg: PLANTUML, locale: "ru",
    });
    const back = await convertDiagram({
      source: traced.targetSource!, sourceFormat: "graphml", targetFormat: "mermaid", locale: "ru",
    });
    expect(back.targetSource).toContain("Parent");
    expect(back.targetSource).toContain("Child");
  });
});
