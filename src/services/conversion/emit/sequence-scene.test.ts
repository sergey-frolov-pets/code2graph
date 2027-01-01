import { describe, expect, it } from "vitest";
import type { DiagramIR } from "@/services/conversion/diagram-ir";
import { buildSequenceScene } from "@/services/conversion/emit/sequence-scene";
import { parseSequenceMermaid } from "@/services/conversion/parse/parse-mermaid-behavioral";
import { parseSequencePlantUml } from "@/services/conversion/parse/parse-plantuml-behavioral";

const PLANTUML = `@startuml
autonumber
actor User as U
participant "Web App" as W
database БД as D
== Вход ==
U -> W ++ : login
W -[#red]>x D : select
W-->U -- : ok
alt Успех
  U <- W : 200
else Ошибка
  W ->> W : retry
end
note over U, W : общая
@enduml`;

function kinds(ir: DiagramIR, kind: string): number {
  return buildSequenceScene(ir).nodes.filter((node) => node.kind === kind).length;
}

describe("sequence scene without a preview", () => {
  it("reads PlantUML arrows, activations and frames", () => {
    const ir = parseSequencePlantUml(PLANTUML, "plantuml");
    expect(ir.nodes.map((node) => node.label)).toEqual(["User", "Web App", "БД"]);
    expect(ir.edges.map((edge) => `${edge.source}>${edge.target}:${edge.label}`)).toEqual([
      "U>W:login", "W>D:select", "W>U:ok", "W>U:200", "W>W:retry",
    ]);
    expect(ir.edges[1]).toMatchObject({ color: "#red", semantic: { head: "cross", dashed: false } });
    expect(ir.edges[2]?.semantic?.dashed).toBe(true);
    expect(ir.extras?.sequenceEvents?.map((event) => `${event.type}@${event.at}`)).toEqual([
      "divider@0", "activate@1", "deactivate@3", "open@3", "split@4", "close@5", "note@5",
    ]);
  });

  it("does not invent participants from Mermaid dashed arrows", () => {
    const ir = parseSequenceMermaid(
      "sequenceDiagram\n  App->>+API: get\n  API-->>-App: 200\n  A-b->>App: имя с дефисом",
      "mermaid",
    );
    expect(ir.nodes.map((node) => node.id)).toEqual(["App", "API", "A-b"]);
    expect(ir.edges[1]).toMatchObject({ source: "API", target: "App", semantic: { dashed: true } });
  });

  it("draws lifelines, frames, notes, dividers and activation bars in order", () => {
    const ir = parseSequencePlantUml(PLANTUML, "plantuml");
    const scene = buildSequenceScene(ir);
    expect(kinds(ir, "fragment")).toBe(1);
    expect(kinds(ir, "activation")).toBe(1);
    expect(kinds(ir, "divider")).toBe(1);
    expect(kinds(ir, "note")).toBe(1);
    expect(scene.edges.filter((edge) => edge.kind === "lifeline")).toHaveLength(3);

    const messages = scene.edges.filter((edge) => edge.kind === "message");
    const tops = messages.map((edge) => edge.points[0]!.y);
    expect(tops).toEqual([...tops].sort((a, b) => a - b));
    expect(messages[0]?.label).toBe("1. login");

    const frame = scene.nodes.find((node) => node.kind === "fragment")!;
    for (const message of messages.slice(3)) {
      expect(message.points[0]!.y).toBeGreaterThan(frame.box.y);
      expect(message.points[0]!.y).toBeLessThan(frame.box.y + frame.box.height);
    }
  });
});
