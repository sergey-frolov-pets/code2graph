// Вход browser-bundle для chrome-renderer.ts (esbuild, IIFE, platform=browser).
// Ставит window.__render(type, source, dark) поверх PWA-движков:
// mermaid/d2 — напрямую, plantuml — через движок с offline-гвардом сети.
import { renderMermaidToSvg } from "@/services/mermaid/mermaid-engine";
import { renderD2ToSvg } from "@/services/d2/d2-engine";
import { renderPlantUmlToSvg } from "@/services/plantuml/plantuml-engine";
import { enMessages, formatMessage } from "@/locales/messages";
import { LocalizedAppError } from "@/utils/localized-app-error";
import { resolvePlantUmlIncludes } from "@/utils/plantuml-include";
import {
  migrateDeprecatedActivityColorSyntax,
  splitSourceLines,
  stripUnsupportedActivityDirection,
} from "@/utils/plantuml-source";

type RenderType = "mermaid" | "d2" | "plantuml";

declare global {
  interface Window {
    __render: (type: string, source: string, dark: boolean) => Promise<string>;
  }
}

/**
 * Шаги preparePlantUmlSource без `!pragma layout`: раскладку выбирает
 * исходник, а по умолчанию движок берёт Graphviz.
 */
async function preparePlantUml(source: string): Promise<string> {
  return resolvePlantUmlIncludes(
    stripUnsupportedActivityDirection(migrateDeprecatedActivityColorSyntax(source)),
  );
}

async function renderSource(type: string, source: string, dark: boolean): Promise<string> {
  switch (type as RenderType) {
    case "mermaid":
      return renderMermaidToSvg(source, { dark });
    case "d2":
      return renderD2ToSvg(source, { dark });
    case "plantuml":
      return renderPlantUmlToSvg(splitSourceLines(await preparePlantUml(source)), { dark });
    default:
      throw new Error(`unknown diagram type: ${type}`);
  }
}

/** У ошибок приложения message это ключ словаря, агенту нужен сам текст. */
async function render(type: string, source: string, dark: boolean): Promise<string> {
  try {
    return await renderSource(type, source, dark);
  } catch (error) {
    if (error instanceof LocalizedAppError) {
      const message = formatMessage(enMessages[error.messageKey], error.messageParams);
      // Адрес локального сервера страницы пользователю ничего не говорит.
      throw new Error(message.replaceAll(`${location.origin}/`, ""));
    }
    throw error;
  }
}

(globalThis as unknown as Window).__render = render;
