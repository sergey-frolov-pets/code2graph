import type { DiagramFormat } from "@/constants/diagram-format-ids";
import type { DiagramIR } from "@/services/conversion/diagram-ir";

/** Вход последней удачной отрисовки: из него IR собирается при экспорте. */
export interface RenderedDiagramInput {
  source: string;
  format: DiagramFormat;
  svg: string;
}

let lastInput: RenderedDiagramInput | null = null;
let lastIr: Promise<DiagramIR | null> | null = null;

async function buildIr(input: RenderedDiagramInput): Promise<DiagramIR | null> {
  try {
    const { buildDiagramIrForCache } = await import(
      "@/services/conversion/pipeline/convert-diagram"
    );
    return buildDiagramIrForCache(input.source, input.format, input.svg);
  } catch (error) {
    // Метаданные в SVG необязательны: файл отдаём и без них.
    console.warn("[code2graph] diagram metadata skipped:", error);
    return null;
  }
}

/**
 * Разбор диаграммы нужен только метаданным экспортируемого SVG.
 * Раньше он шёл после каждой отрисовки, теперь один раз по запросу.
 */
export function useDiagramIrCache() {
  function setRenderedDiagram(input: RenderedDiagramInput | null): void {
    lastInput = input;
    lastIr = null;
  }

  function getLastDiagramIr(): Promise<DiagramIR | null> {
    if (!lastInput) {
      return Promise.resolve(null);
    }
    lastIr ??= buildIr(lastInput);
    return lastIr;
  }

  return { setRenderedDiagram, getLastDiagramIr };
}
