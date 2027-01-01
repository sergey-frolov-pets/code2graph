// Вход browser-bundle для chrome-renderer.ts, собирает scripts/build.mjs.
// Ставит window.__render(type, source, dark) поверх PWA-движков. Движки
// подключаются через import(): страница грузит только тот, который ей нужен.
import { LAYOUT_ENGINES } from "@/constants";
import { enMessages } from "@/locales/en";
import { formatMessage } from "@/locales/messages";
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

let plantUmlTail: Promise<unknown> = Promise.resolve();

/**
 * The PlantUML engine tries the kind of the previous diagram first, so
 * `A0 -> A1` drawn after a component diagram stops being a sequence. A tiny
 * sequence before each diagram resets that; the queue keeps the pair together.
 */
function withCleanPlantUml<T>(task: () => Promise<T>): Promise<T> {
  const run = plantUmlTail.then(async () => {
    const { renderPlantUmlToSvg } = await import("@/services/plantuml/plantuml-engine");
    await renderPlantUmlToSvg(["@startuml", "A -> B", "@enduml"]);
    return task();
  });
  plantUmlTail = run.catch(() => undefined);
  return run;
}

async function render(type: string, source: string, dark: boolean): Promise<string> {
  switch (type as RenderType) {
    case "mermaid": {
      const { renderMermaidToSvg } = await import("@/services/mermaid/mermaid-engine");
      return renderMermaidToSvg(source, { dark });
    }
    case "d2": {
      const { renderD2ToSvg } = await import("@/services/d2/d2-engine");
      return renderD2ToSvg(source, { dark });
    }
    case "plantuml": {
      // Как preparePlantUmlSource в редакторе, но без навязанного `!pragma layout`:
      // раскладку выбирает автор исходника.
      const prepared = await resolvePlantUmlIncludes(
        stripUnsupportedActivityDirection(migrateDeprecatedActivityColorSyntax(source)),
      );
      const { renderPlantUmlToSvg } = await import("@/services/plantuml/plantuml-engine");
      return withCleanPlantUml(() => renderPlantUmlToSvg(splitSourceLines(prepared), { dark }));
    }
    case "structurizr": {
      const { renderStructurizrToSvg } = await import(
        "@/services/structurizr/structurizr-engine"
      );
      return withCleanPlantUml(() =>
        renderStructurizrToSvg(source, { dark, layout: LAYOUT_ENGINES.dot }),
      );
    }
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
    const message = formatMessage(enMessages[error.messageKey], error.messageParams);
    // The address of the local page server means nothing to the caller.
    return message.replaceAll(`${location.origin}/`, "");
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
