import { d2SampleCatalog } from "@/constants/d2-sample-diagrams";
import type { DiagramFormat } from "@/constants/diagram-format-ids";
import { graphmlSampleCatalog } from "@/constants/graphml-sample-diagrams";
import { mermaidSampleCatalog } from "@/constants/mermaid-sample-diagrams";
import { plantUmlSampleCatalog } from "@/constants/plantuml-sample-diagrams";
import { structurizrSampleCatalog } from "@/constants/structurizr-sample-diagrams";
import { wiremarkSampleCatalog } from "@/constants/wiremark-sample-diagrams";
import type { SampleCatalog } from "@/languages/sample-catalog";

/**
 * Каталоги примеров лежат отдельно от модулей языков: это сотни килобайт
 * текста на девяти языках, а нужны они только редактору. Лендинг и страницы
 * языков импортируют реестр языков и примеры вместе с ним не качают.
 */
export const SAMPLE_CATALOGS: Record<DiagramFormat, SampleCatalog | null> = {
  plantuml: plantUmlSampleCatalog,
  mermaid: mermaidSampleCatalog,
  graphml: graphmlSampleCatalog,
  wiremark: wiremarkSampleCatalog,
  d2: d2SampleCatalog,
  structurizr: structurizrSampleCatalog,
};
