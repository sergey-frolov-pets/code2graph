import { describe, expect, it } from "vitest";
import { useDiagramIrCache } from "@/composables/useDiagramIrCache";

describe("useDiagramIrCache", () => {
  it("gives the picture only for the text it was drawn from", () => {
    const { setRenderedDiagram, getRenderedSvg } = useDiagramIrCache();
    setRenderedDiagram({ source: "A", documentSource: "A", format: "plantuml", svg: "<svg/>" });
    expect(getRenderedSvg("A", "plantuml")).toBe("<svg/>");
    expect(getRenderedSvg("B", "plantuml")).toBe("");
    expect(getRenderedSvg("A", "mermaid")).toBe("");
    setRenderedDiagram(null);
    expect(getRenderedSvg("A", "plantuml")).toBe("");
  });
});
