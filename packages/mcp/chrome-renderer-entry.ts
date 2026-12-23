// Вход browser-bundle для chrome-renderer.ts (esbuild, IIFE, platform=browser).
// Ставит window.__render(type, source, dark) поверх PWA-движков:
// mermaid/d2 — напрямую, plantuml — через движок с offline-гвардом сети.
import { renderMermaidToSvg } from "@/services/mermaid/mermaid-engine";
import { renderD2ToSvg } from "@/services/d2/d2-engine";
import { renderPlantUmlToSvg } from "@/services/plantuml/plantuml-engine";
import { splitSourceLines } from "@/utils/plantuml-source";

type RenderType = "mermaid" | "d2" | "plantuml";

declare global {
  interface Window {
    __render: (type: string, source: string, dark: boolean) => Promise<string>;
  }
}

async function render(type: string, source: string, dark: boolean): Promise<string> {
  switch (type as RenderType) {
    case "mermaid":
      return renderMermaidToSvg(source, { dark });
    case "d2":
      return renderD2ToSvg(source, { dark });
    case "plantuml":
      return renderPlantUmlToSvg(splitSourceLines(source), { dark });
    default:
      throw new Error(`unknown diagram type: ${type}`);
  }
}

(globalThis as unknown as Window).__render = render;
