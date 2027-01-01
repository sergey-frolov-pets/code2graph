/** Пишет сцену в GraphML: обычные ключи для всех программ и ключи оформления для Code2Graph. */
import { center, type Point } from "@/services/conversion/trace/geometry";
import type { GraphmlScene, SceneEdge, SceneNode } from "@/services/conversion/trace/scene";
import {
  encodeTextLayout,
  encodeVector,
  VISUAL_KEYS,
} from "@/services/graphml/graphml-visual";

const NODE_KEYS = [
  "label", "x", "y", "width", "height", "shape", "fill", "stroke", "kind", "stereotype",
  VISUAL_KEYS.radius, VISUAL_KEYS.strokeWidth, VISUAL_KEYS.borderStyle, VISUAL_KEYS.layer,
  VISUAL_KEYS.noLabel, VISUAL_KEYS.textLayout, VISUAL_KEYS.vector,
] as const;
const EDGE_KEYS = [
  "label", "sourceLabel", "targetLabel", "color", "kind", VISUAL_KEYS.borderStyle,
  VISUAL_KEYS.edgeWidth, VISUAL_KEYS.sourceArrow, VISUAL_KEYS.targetArrow, VISUAL_KEYS.curve,
  VISUAL_KEYS.bends, VISUAL_KEYS.sourcePort, VISUAL_KEYS.targetPort, VISUAL_KEYS.labelOffset,
  VISUAL_KEYS.sourceLabelOffset, VISUAL_KEYS.targetLabelOffset, VISUAL_KEYS.labelSize,
  VISUAL_KEYS.labelColor, VISUAL_KEYS.labelFill, VISUAL_KEYS.labelStyle,
] as const;
const DOUBLE_KEYS = new Set<string>(["x", "y", "width", "height", "radius", "strokeWidth", "labelSize"]);

type Values = Partial<Record<string, string | number>>;

function escapeXml(value: string): string {
  return value
    // Управляющие символы в XML 1.0 запрещены.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

function offset(point: Point | undefined, origin: Point | undefined): string | undefined {
  return point && origin ? `${round(point.x - origin.x)},${round(point.y - origin.y)}` : undefined;
}

function dataLines(prefix: string, keys: readonly string[], values: Values, indent: string): string[] {
  return keys.flatMap((key) => {
    const value = values[key];
    if (value === undefined || value === "") {
      return [];
    }
    const text = typeof value === "number" ? String(round(value)) : escapeXml(value);
    return [`${indent}<data key="${prefix}${key}">${text}</data>`];
  });
}

function nodeValues(node: SceneNode, origin: Point): Values {
  return {
    label: node.label,
    x: node.box.x - origin.x,
    y: node.box.y - origin.y,
    width: node.box.width,
    height: node.box.height,
    shape: node.shape,
    fill: node.fill,
    stroke: node.stroke,
    kind: node.kind,
    stereotype: node.stereotype,
    radius: node.shape === "rectangle" ? (node.radius ?? 0) : undefined,
    strokeWidth: node.strokeWidth,
    style: node.border,
    layer: node.back ? "back" : undefined,
    noLabel: node.label ? undefined : "true",
    textLayout: node.textLayout?.length ? encodeTextLayout(node.textLayout) : undefined,
    vector: node.vector?.items.length ? encodeVector(node.vector) : undefined,
  };
}

function edgeValues(edge: SceneEdge, nodes: Map<string, SceneNode>): Values {
  const source = nodes.get(edge.source);
  const target = nodes.get(edge.target);
  const first = edge.points[0];
  const last = edge.points[edge.points.length - 1];
  return {
    label: edge.label,
    sourceLabel: edge.sourceLabel,
    targetLabel: edge.targetLabel,
    color: edge.color,
    kind: edge.kind,
    style: edge.border,
    width: edge.width,
    sourceArrow: edge.sourceArrow,
    targetArrow: edge.targetArrow,
    curve: edge.curve,
    bends: edge.points.slice(1, -1).map((p) => `${round(p.x)},${round(p.y)}`).join(" "),
    sourcePort: source && offset(first, center(source.box)),
    targetPort: target && offset(last, center(target.box)),
    labelOffset: edge.label ? offset(edge.labelAt, first) : undefined,
    sourceLabelOffset: edge.sourceLabel ? offset(edge.sourceLabelAt, first) : undefined,
    targetLabelOffset: edge.targetLabel ? offset(edge.targetLabelAt, last) : undefined,
    labelSize: edge.labelSize,
    labelColor: edge.labelColor,
    labelFill: edge.labelFill,
    labelStyle: edge.labelStyle,
  };
}

export function emitGraphmlScene(
  scene: GraphmlScene,
  payload?: { key: string; json: string },
): string {
  const nodes = new Map(scene.nodes.map((node) => [node.id, node]));
  const children = new Map<string, SceneNode[]>();
  for (const node of scene.nodes) {
    const parent = node.parentId && nodes.has(node.parentId) ? node.parentId : "";
    children.set(parent, [...(children.get(parent) ?? []), node]);
  }

  const body: string[] = [];
  const write = (parent: string, origin: Point, indent: string): void => {
    for (const node of children.get(parent) ?? []) {
      body.push(`${indent}<node id="${escapeXml(node.id)}">`);
      body.push(...dataLines("n_", NODE_KEYS, nodeValues(node, origin), `${indent}  `));
      if (node.isGroup) {
        body.push(`${indent}  <graph id="${escapeXml(node.id)}_graph" edgedefault="directed">`);
        write(node.id, node.box, `${indent}    `);
        body.push(`${indent}  </graph>`);
      }
      body.push(`${indent}</node>`);
    }
  };
  write("", { x: 0, y: 0 }, "    ");

  scene.edges.forEach((edge, index) => {
    const directed = edge.sourceArrow !== "none" || edge.targetArrow !== "none";
    body.push(
      `    <edge id="e${index + 1}" source="${escapeXml(edge.source)}" target="${escapeXml(edge.target)}"${directed ? "" : ' directed="false"'}>`,
      ...dataLines("e_", EDGE_KEYS, edgeValues(edge, nodes), "      "),
      "    </edge>",
    );
  });

  const keyLine = (prefix: string, owner: string, name: string): string =>
    `  <key id="${prefix}${name}" for="${owner}" attr.name="${name}" attr.type="${DOUBLE_KEYS.has(name) ? "double" : "string"}"/>`;
  const text = body.join("\n");
  const used = (prefix: string, name: string): boolean => text.includes(`key="${prefix}${name}"`);
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<graphml xmlns="http://graphml.graphdrawing.org/xmlns">',
    ...NODE_KEYS.filter((name) => used("n_", name)).map((name) => keyLine("n_", "node", name)),
    ...EDGE_KEYS.filter((name) => used("e_", name)).map((name) => keyLine("e_", "edge", name)),
    ...(payload
      ? [`  <key id="g_ir" for="graph" attr.name="${payload.key}" attr.type="string"/>`]
      : []),
    ...(scene.title ? [`  <desc>${escapeXml(scene.title)}</desc>`] : []),
    '  <graph edgedefault="directed">',
    ...(payload ? [`    <data key="g_ir">${escapeXml(payload.json)}</data>`] : []),
    text,
    "  </graph>",
    "</graphml>",
  ].join("\n");
}
