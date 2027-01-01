import type { DiagramFormat } from "@/constants/diagram-formats";
import {
  CONVERSION_MAX_EDGES,
  CONVERSION_MAX_NODES,
  LEGACY_SVG_METADATA_ID,
  SVG_METADATA_ID,
} from "@/constants/conversion-settings";
import type { AppLocale } from "@/constants/i18n";
import { classifyDiagramKind } from "@/services/conversion/classify-diagram-kind";
import { emitIrWithFramework } from "@/services/conversion/conversion-framework";
import {
  createConversionReport,
  type ConversionReport,
} from "@/services/conversion/conversion-report";
import type { DiagramIR, DiagramKind } from "@/services/conversion/diagram-ir";
import {
  getKindAwareRouteRule,
  getTracedRouteRule,
} from "@/services/conversion/kind-projection/kind-aware-route";
import { projectDiagramKind } from "@/services/conversion/kind-projection/project-diagram-kind";
import { GRAPHML_IR_PAYLOAD_ATTR_NAME } from "@/services/conversion/emit/emit-graphml";
import { emitGraphmlScene } from "@/services/conversion/trace/emit-scene";
import { traceSvgScene } from "@/services/conversion/trace/trace-svg";
import { wrapConvertedSource } from "@/services/conversion/emit/conversion-header";
import { readSvgMetadata } from "@/services/conversion/metadata/svg-metadata";
import { mergeDiagramIrWithVisualHints } from "@/services/conversion/merge/merge-diagram-ir";
import { safeParseSourceToIr } from "@/services/conversion/parse/parse-source-to-ir";
import { analyzeConversionLosses } from "@/services/conversion/rules/loss-analyzer";
import { extractVisualHintsFromSvg } from "@/services/conversion/visual/svg-extractor";
import { validateDiagramIr } from "@/services/conversion/validate-diagram-ir";

export type ConversionMode = "source" | "visual" | "combo" | "auto";

export interface ConvertDiagramInput {
  source: string;
  sourceFormat: DiagramFormat;
  targetFormat: DiagramFormat;
  /** Diagram kind to produce; defaults to the classified source kind. */
  targetKind?: DiagramKind;
  mode?: ConversionMode;
  previewSvg?: string;
  locale: AppLocale;
}

export interface ConvertDiagramResult {
  ok: boolean;
  blocked: boolean;
  targetSource?: string;
  report: ConversionReport;
  ir?: DiagramIR;
}

/** Графики и календари: линии в них не соединяют элементы. */
const UNCONNECTED_KINDS: ReadonlySet<DiagramKind> = new Set([
  "gantt", "timing", "pie", "journey", "timeline", "xychart", "quadrant", "sankey", "packet",
]);

export function canTraceToGraphml(
  input: Pick<ConvertDiagramInput, "sourceFormat" | "targetFormat" | "mode" | "previewSvg">,
): boolean {
  return (
    input.targetFormat === "graphml" &&
    (input.sourceFormat === "plantuml" || input.sourceFormat === "mermaid") &&
    input.mode !== "source" &&
    Boolean(input.previewSvg?.includes("<svg"))
  );
}

function resolveMode(input: ConvertDiagramInput): "source" | "visual" | "combo" | "metadata" {
  if (input.mode === "source") {
    return "source";
  }
  if (input.mode === "visual") {
    return "visual";
  }
  if (input.mode === "combo") {
    return "combo";
  }

  if (
    input.previewSvg?.includes(`id="${SVG_METADATA_ID}"`) ||
    input.previewSvg?.includes(`id="${LEGACY_SVG_METADATA_ID}"`)
  ) {
    return "metadata";
  }
  if (input.previewSvg) {
    return "combo";
  }
  return "source";
}

function emitIrToSource(ir: DiagramIR, targetFormat: DiagramFormat): string {
  return emitIrWithFramework(ir, targetFormat);
}

/**
 * Превью уже нарисовано движком языка, поэтому GraphML берёт из него все элементы,
 * координаты и стили. Разбор исходника остаётся запасным путём и смысловой нагрузкой.
 */
function traceToGraphml(
  input: ConvertDiagramInput,
  ir: DiagramIR,
  trusted: boolean,
  kind: DiagramKind,
): string | undefined {
  const scene = traceSvgScene(input.previewSvg ?? "", trusted ? ir : undefined, trusted && isConnectedKind(kind));
  if (!scene) {
    return undefined;
  }
  // Негодный разбор в файл не кладём: обратная конвертация взяла бы его вместо узлов.
  return emitGraphmlScene(
    scene,
    trusted ? { key: GRAPHML_IR_PAYLOAD_ATTR_NAME, json: JSON.stringify(ir) } : undefined,
  );
}

function isConnectedKind(kind: DiagramKind): boolean {
  return !UNCONNECTED_KINDS.has(kind);
}

/** Расширения Mermaid (waterfall, powermap) парсер принимает за граф: смысла в таком разборе нет. */
function understandsSource(input: ConvertDiagramInput, kind: DiagramKind): boolean {
  if (kind === "unknown") {
    return false;
  }
  return !(
    input.sourceFormat === "mermaid" &&
    kind === "activity" &&
    !/^\s*(?:flowchart|graph)\b/im.test(input.source)
  );
}

interface LimitResult {
  ir: DiagramIR;
  truncatedNodes: number;
  truncatedEdges: number;
}

function enforceLimits(ir: DiagramIR): LimitResult {
  const truncatedNodes = Math.max(0, ir.nodes.length - CONVERSION_MAX_NODES);
  const truncatedEdges = Math.max(0, ir.edges.length - CONVERSION_MAX_EDGES);

  return {
    ir: {
      ...ir,
      nodes: ir.nodes.slice(0, CONVERSION_MAX_NODES),
      edges: ir.edges.slice(0, CONVERSION_MAX_EDGES),
    },
    truncatedNodes,
    truncatedEdges,
  };
}

export function buildDiagramIrForCache(
  source: string,
  sourceFormat: DiagramFormat,
  previewSvg?: string,
): DiagramIR {
  const kind = classifyDiagramKind(source, sourceFormat);
  const parsed = safeParseSourceToIr(source, sourceFormat);
  let semantic =
    parsed.ir ??
    ({
      version: 1,
      kind,
      nodes: [],
      edges: [],
      groups: [],
      metadata: { sourceFormat },
    } satisfies DiagramIR);
  semantic = enforceLimits({ ...semantic, kind }).ir;

  if (!previewSvg) {
    return semantic;
  }

  const visual = extractVisualHintsFromSvg(previewSvg, sourceFormat);
  return mergeDiagramIrWithVisualHints(semantic, visual).ir;
}

export async function convertDiagram(
  input: ConvertDiagramInput,
): Promise<ConvertDiagramResult> {
  const mode = resolveMode(input);
  const kind = classifyDiagramKind(input.source, input.sourceFormat);
  const requestedKind = input.targetKind ?? kind;
  const traceable = canTraceToGraphml(input) && requestedKind === kind;
  const metadataIr = input.previewSvg
    ? await readSvgMetadata(input.previewSvg)
    : null;

  const preliminaryReport = analyzeConversionLosses({
    kind,
    targetKind: requestedKind,
    sourceFormat: input.sourceFormat,
    targetFormat: input.targetFormat,
    mode: mode === "metadata" ? "metadata" : mode,
    visualOnly: mode === "visual",
    metadataPresent: Boolean(metadataIr),
  });

  if (
    !traceable &&
    (preliminaryReport.blocked ||
      getKindAwareRouteRule(kind, input.sourceFormat, input.targetFormat, requestedKind).blocked ||
      (mode === "visual" && kind === "sequence"))
  ) {
    return {
      ok: false,
      blocked: true,
      report: preliminaryReport,
    };
  }

  let semantic: DiagramIR;
  let parseError: string | null = null;
  let truncatedNodes = 0;
  let truncatedEdges = 0;

  if (metadataIr && (mode === "metadata" || mode === "combo")) {
    semantic = metadataIr;
  } else if (mode === "visual" && input.previewSvg) {
    const hints = extractVisualHintsFromSvg(input.previewSvg, input.sourceFormat);
    semantic = {
      version: 1,
      kind,
      nodes: hints.nodes.map((node, index) => ({
        id: node.semanticId ?? `n${index + 1}`,
        label: node.label,
        visual: {
          x: node.bbox.x,
          y: node.bbox.y,
          width: node.bbox.width,
          height: node.bbox.height,
          fill: node.fill,
          stroke: node.stroke,
          shape: node.shape,
        },
        matchConfidence: 0.4,
      })),
      edges: [],
      groups: [],
      metadata: { sourceFormat: input.sourceFormat, conversionMode: "visual" },
    };
  } else {
    const parsed = safeParseSourceToIr(input.source, input.sourceFormat);
    if (!parsed.ir) {
      parseError = parsed.error ?? "conversion.error.parseFailed";
      semantic = {
        version: 1,
        kind,
        nodes: [],
        edges: [],
        groups: [],
        metadata: { sourceFormat: input.sourceFormat },
      };
    } else {
      semantic = parsed.ir;
    }
  }

  const limited = enforceLimits(semantic);
  semantic = limited.ir;
  truncatedNodes += limited.truncatedNodes;
  truncatedEdges += limited.truncatedEdges;

  let unmatchedVisualNodes = 0;
  let mergedVisualEdges = 0;

  if ((mode === "combo" || mode === "metadata") && input.previewSvg) {
    const visual = extractVisualHintsFromSvg(input.previewSvg, input.sourceFormat);
    const merged = mergeDiagramIrWithVisualHints(semantic, visual);
    semantic = merged.ir;
    unmatchedVisualNodes = merged.unmatchedVisualNodes;
    mergedVisualEdges = merged.mergedVisualEdges;
  }

  const sourceKind = semantic.kind;
  const targetKind = input.targetKind ?? sourceKind;
  if (targetKind !== sourceKind) {
    semantic = projectDiagramKind(semantic, targetKind).ir;
  }

  const validation = validateDiagramIr(semantic);
  const traced = traceable
    ? traceToGraphml(
        input,
        semantic,
        !parseError && validation.valid && semantic.nodes.length > 0 && understandsSource(input, kind),
        kind,
      )
    : undefined;
  if (traced) {
    const rule = getTracedRouteRule(kind, input.sourceFormat);
    const tracedReport = createConversionReport({
      sourceFormat: input.sourceFormat,
      targetFormat: input.targetFormat,
      kind: sourceKind,
      targetKind,
      level: rule.level,
      blocked: false,
      lossIds: [...rule.lossIds],
      mode: mode === "metadata" ? "metadata" : mode,
    });
    return {
      ok: true,
      blocked: false,
      targetSource: wrapConvertedSource(traced, input.targetFormat, tracedReport, input.locale),
      report: tracedReport,
      ir: semantic,
    };
  }

  const report = analyzeConversionLosses({
    kind: sourceKind,
    targetKind,
    sourceFormat: input.sourceFormat,
    targetFormat: input.targetFormat,
    mode: mode === "metadata" ? "metadata" : mode,
    sourceIr: semantic,
    visualOnly: mode === "visual",
    metadataPresent: Boolean(metadataIr),
    unmatchedVisualNodes,
    mergedVisualEdges,
    truncatedNodes,
    truncatedEdges,
    parseError,
    validationErrors: validation.errors,
  });

  if (parseError || !validation.valid || report.blocked) {
    return {
      ok: false,
      blocked: true,
      report,
      ir: semantic,
    };
  }

  const rawTarget = emitIrToSource(semantic, input.targetFormat);
  if (!rawTarget.trim()) {
    return {
      ok: false,
      blocked: true,
      report,
      ir: semantic,
    };
  }

  const targetSource = wrapConvertedSource(
    rawTarget,
    input.targetFormat,
    report,
    input.locale,
  );

  return {
    ok: true,
    blocked: false,
    targetSource,
    report,
    ir: semantic,
  };
}
