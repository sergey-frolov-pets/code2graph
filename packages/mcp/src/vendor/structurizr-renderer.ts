// Мост для mcp/src/render-image.ts: Structurizr DSL → PlantUML → Chrome-рендерер.
// build-vendor.mjs копирует чистые модули парсера/транслятора (vendor/structurizr/);
// здесь собираем их в один асинхронный рендер, как в PWA structurizr-engine.ts.
import { structurizrToPlantUml } from "./structurizr/to-plantuml.js";
import { parseStructurizr } from "./structurizr/parse-dsl.js";
import { stackDiagramSvgs } from "./stack-diagrams.js";
import { renderChromeSvg } from "../chrome-renderer.js";

const DIAGRAM_STACK_GAP_PX = 32;

/** Убирает wrapper-коды, которые добавляет движок C4-PlantUML. */
function unwrapStructurizrSource(source: string): string | null {
  const prepared = source.trim();
  return prepared ? prepared : null;
}

export async function renderStructurizrSvg(source: string): Promise<string> {
  const prepared = unwrapStructurizrSource(source);
  if (!prepared) {
    throw new Error("structurizr source is empty");
  }

  const diagrams = structurizrToPlantUml(parseStructurizr(prepared));
  const svgs: string[] = [];
  for (const diagram of diagrams) {
    svgs.push(await renderChromeSvg("plantuml", diagram));
  }
  if (svgs.length === 0) {
    throw new Error("structurizr source produced no diagrams");
  }
  return stackDiagramSvgs(svgs, DIAGRAM_STACK_GAP_PX);
}
