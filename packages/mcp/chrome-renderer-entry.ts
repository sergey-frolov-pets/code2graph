// Вход browser-bundle для chrome-renderer.ts (esbuild, IIFE, platform=browser).
// Ставит window.__render(type, source, dark) поверх PWA-движков.
import { LAYOUT_ENGINES } from "@/constants";
import { renderD2ToSvg } from "@/services/d2/d2-engine";
import { renderMermaidToSvg } from "@/services/mermaid/mermaid-engine";
import { renderPlantUmlToSvg } from "@/services/plantuml/plantuml-engine";
import { renderStructurizrToSvg } from "@/services/structurizr/structurizr-engine";
import { LocalizedAppError } from "@/utils/localized-app-error";
import { stripOffDeviceSvgResources } from "@/utils/offline-render-network";
import { resolvePlantUmlIncludes } from "@/utils/plantuml-include";
import {
  migrateDeprecatedActivityColorSyntax,
  splitSourceLines,
  stripUnsupportedActivityDirection,
} from "@/utils/plantuml-source";

type RenderType = "mermaid" | "d2" | "plantuml" | "structurizr";

/** Errors cross the CDP boundary as plain text, so the reason travels as data. */
type RenderOutcome = { svg: string } | { error: string };

declare global {
  interface Window {
    __render: (type: string, source: string, dark: boolean) => Promise<RenderOutcome>;
  }
}

async function render(type: string, source: string, dark: boolean): Promise<string> {
  switch (type as RenderType) {
    case "mermaid":
      return renderMermaidToSvg(source, { dark });
    case "d2":
      return renderD2ToSvg(source, { dark });
    case "plantuml": {
      // Как preparePlantUmlSource в редакторе, но без навязанного `!pragma layout`:
      // раскладку выбирает автор исходника.
      const prepared = await resolvePlantUmlIncludes(
        stripUnsupportedActivityDirection(migrateDeprecatedActivityColorSyntax(source)),
      );
      return renderPlantUmlToSvg(splitSourceLines(prepared), { dark });
    }
    case "structurizr":
      return renderStructurizrToSvg(source, { dark, layout: LAYOUT_ENGINES.dot });
    default:
      throw new Error(`unknown diagram type: ${type}`);
  }
}

/**
 * Mermaid returns label HTML as is (`<br>`, `<img>`), which is not valid XML:
 * such a file opens neither as an image nor in an editor.
 */
function toWellFormedSvg(svg: string): string {
  const parser = new DOMParser();
  if (!parser.parseFromString(svg, "image/svg+xml").querySelector("parsererror")) {
    return svg;
  }
  const root = parser.parseFromString(svg, "text/html").querySelector("svg");
  return root ? new XMLSerializer().serializeToString(root) : svg;
}

function describeError(error: unknown): string {
  if (error instanceof LocalizedAppError) {
    const params = Object.values(error.messageParams ?? {}).join(", ");
    return params ? `${error.messageKey}: ${params}` : error.messageKey;
  }
  return error instanceof Error ? error.message : String(error);
}

(globalThis as unknown as Window).__render = async (type, source, dark) => {
  try {
    const svg = await render(type, source, dark);
    return { svg: stripOffDeviceSvgResources(toWellFormedSvg(svg)) };
  } catch (error) {
    return { error: describeError(error) };
  }
};
