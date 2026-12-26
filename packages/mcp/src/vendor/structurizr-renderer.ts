// Мост для mcp/src/render-image.ts: Structurizr DSL → PlantUML → Chrome-рендерер.
// build-vendor.mjs копирует чистые модули парсера/транслятора (vendor/structurizr/);
// здесь собираем их в один асинхронный рендер, как в PWA structurizr-engine.ts.
import { structurizrToPlantUml } from "./structurizr/to-plantuml.js";
import { parseStructurizr } from "./structurizr/parse-dsl.js";
import { stackDiagramSvgs } from "./structurizr/stack-diagrams.js";
import { unwrapStructurizrSource } from "../../../shared/src/structurizr-source.js";
import { renderChromeSvg } from "../chrome-renderer.js";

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
  return stackDiagramSvgs(svgs);
}
