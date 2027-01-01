import type dagre from "dagre";
import { hasAbsoluteGeometry, layoutAbsolute, layoutGraph } from "@/services/graphml/graphml-layout";
import { escapeXml, parseGraphml } from "@/services/graphml/graphml-parser";
import {
  applySourceEdits,
  childrenNamed,
  descendantsNamed,
  elementText,
  readSourceTree,
  type SourceAttribute,
  type SourceEdit,
  type SourceElement,
} from "@/services/graphml/graphml-source-tree";
import {
  HEIGHT_ATTR_NAME,
  HIDDEN_FLAG,
  WIDTH_ATTR_NAME,
  X_ATTR_NAME,
  Y_ATTR_NAME,
  type GraphmlGeometry,
  type GraphmlNode,
  type ParsedGraphml,
  type PolyPoint,
} from "@/services/graphml/graphml-types";

/** Изгибы связи в ключе `data`: "x,y x,y" в координатах всей диаграммы. */
const BENDS_ATTR_NAME = "bends";
const IR_PAYLOAD_ATTR_NAME = "c2g_ir";
const GEOMETRY_ATTRS = [X_ATTR_NAME, Y_ATTR_NAME, WIDTH_ATTR_NAME, HEIGHT_ATTR_NAME] as const;
type GeometryAttr = (typeof GEOMETRY_ATTRS)[number];
const COORDINATE_PRECISION = 100;

interface SourceGraph {
  root: SourceElement;
  graph: SourceElement;
  nodes: Map<string, SourceElement>;
  /** В том же порядке, что и `ParsedGraphml.edges`. */
  edges: SourceElement[];
  keyNames: Map<string, string>;
}

function formatCoordinate(value: number): string {
  return String(Math.round(value * COORDINATE_PRECISION) / COORDINATE_PRECISION);
}

function readNumber(value: string | undefined): number | undefined {
  if (!value?.trim()) {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function readSourceGraph(source: string): SourceGraph | undefined {
  const root = readSourceTree(source);
  const graph = root && childrenNamed(root, "graph")[0];
  if (!root || !graph) {
    return undefined;
  }

  const nodes = new Map<string, SourceElement>();
  const edges: SourceElement[] = [];
  const collect = (parent: SourceElement): void => {
    for (const child of parent.children) {
      if (child.name === "node") {
        const id = child.attributes.get("id")?.value;
        if (!id) {
          continue;
        }
        if (!nodes.has(id)) {
          nodes.set(id, child);
        }
        const nested = childrenNamed(child, "graph")[0];
        if (nested) {
          collect(nested);
        }
      } else if (
        child.name === "edge"
        && child.attributes.get("source")?.value
        && child.attributes.get("target")?.value
      ) {
        edges.push(child);
      }
    }
  };
  collect(graph);

  const keyNames = new Map<string, string>();
  for (const key of childrenNamed(root, "key")) {
    const id = key.attributes.get("id")?.value;
    const name = key.attributes.get("attr.name")?.value;
    if (id && name) {
      keyNames.set(id, name);
    }
  }

  return { root, graph, nodes, edges, keyNames };
}

function dataNamed(graph: SourceGraph, element: SourceElement, name: string): SourceElement | undefined {
  return childrenNamed(element, "data").find(
    (data) => graph.keyNames.get(data.attributes.get("key")?.value ?? "") === name,
  );
}

function replaceAttribute(attribute: SourceAttribute, value: number): SourceEdit {
  return {
    start: attribute.valueStart,
    end: attribute.valueEnd,
    text: formatCoordinate(value),
  };
}

function shiftAttributes(element: SourceElement, delta: PolyPoint): SourceEdit[] {
  return ([X_ATTR_NAME, Y_ATTR_NAME] as const).flatMap((axis) => {
    const attribute = element.attributes.get(axis);
    const value = readNumber(attribute?.value);
    return attribute && value !== undefined
      ? [replaceAttribute(attribute, value + delta[axis])]
      : [];
  });
}

function replaceText(element: SourceElement, text: string): SourceEdit {
  return { start: element.openEnd, end: element.closeStart, text };
}

function shiftNode(source: string, graph: SourceGraph, node: SourceElement, delta: PolyPoint): SourceEdit[] {
  const edits = childrenNamed(node, "data")
    .flatMap((data) => descendantsNamed(data, "Geometry"))
    .flatMap((geometry) => shiftAttributes(geometry, delta));
  for (const axis of [X_ATTR_NAME, Y_ATTR_NAME] as const) {
    const data = dataNamed(graph, node, axis);
    const value = data && readNumber(elementText(source, data));
    if (data && value !== undefined) {
      edits.push(replaceText(data, formatCoordinate(value + delta[axis])));
    }
  }
  return edits;
}

/** Узел и всё, что лежит внутри него. */
function subtreeIds(nodes: GraphmlNode[], rootId: string): Set<string> {
  const ids = new Set([rootId]);
  for (const node of nodes) {
    if (node.parentId && ids.has(node.parentId)) {
      ids.add(node.id);
    }
  }
  return ids;
}

function shiftPointList(value: string, delta: PolyPoint): string {
  return value.replace(
    /(-?[\d.]+),(-?[\d.]+)/g,
    (_pair, x: string, y: string) =>
      `${formatCoordinate(Number(x) + delta.x)},${formatCoordinate(Number(y) + delta.y)}`,
  );
}

/**
 * Изгибы yEd внутри группы хранятся от угла этой группы и едут с ней сами.
 * Остальные связи между двумя сдвинутыми узлами надо сдвинуть явно.
 */
function shiftInnerBends(
  source: string,
  parsed: ParsedGraphml,
  graph: SourceGraph,
  moved: Set<string>,
  delta: PolyPoint,
): SourceEdit[] {
  const parents = new Map(parsed.nodes.map((node) => [node.id, node.parentId]));
  return parsed.edges.flatMap((edge, index) => {
    const element = graph.edges[index];
    if (!element || !moved.has(edge.source) || !moved.has(edge.target)) {
      return [];
    }
    const bends = dataNamed(graph, element, BENDS_ATTR_NAME);
    const absolute = bends
      ? [replaceText(bends, shiftPointList(elementText(source, bends), delta))]
      : [];
    const parent = parents.get(edge.source);
    if (parent && parent === parents.get(edge.target) && moved.has(parent)) {
      return absolute;
    }
    const yed = descendantsNamed(element, "Path")
      .flatMap((path) => childrenNamed(path, "Point"))
      .flatMap((point) => shiftAttributes(point, delta));
    return [...absolute, ...yed];
  });
}

interface RoutePosition {
  ratio: number;
  offset: PolyPoint;
}

function segmentLengths(points: PolyPoint[]): number[] {
  return points.slice(1).map((point, index) => {
    const start = points[index] ?? point;
    return Math.hypot(point.x - start.x, point.y - start.y);
  });
}

function nearestOnRoute(points: PolyPoint[], target: PolyPoint): RoutePosition {
  const lengths = segmentLengths(points);
  const total = lengths.reduce((sum, length) => sum + length, 0);
  let passed = 0;
  let best: RoutePosition = { ratio: 0, offset: { x: 0, y: 0 } };
  let bestDistance = Number.POSITIVE_INFINITY;
  lengths.forEach((length, index) => {
    const start = points[index];
    const end = points[index + 1];
    if (start && end && length > 0) {
      const dot = (target.x - start.x) * (end.x - start.x) + (target.y - start.y) * (end.y - start.y);
      const t = Math.min(1, Math.max(0, dot / (length * length)));
      const offset = {
        x: target.x - (start.x + (end.x - start.x) * t),
        y: target.y - (start.y + (end.y - start.y) * t),
      };
      const distance = Math.hypot(offset.x, offset.y);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = { ratio: (passed + length * t) / total, offset };
      }
    }
    passed += length;
  });
  return best;
}

function pointOnRoute(points: PolyPoint[], ratio: number): PolyPoint {
  const lengths = segmentLengths(points);
  let rest = ratio * lengths.reduce((sum, length) => sum + length, 0);
  for (const [index, length] of lengths.entries()) {
    const start = points[index];
    const end = points[index + 1];
    if (start && end && length > 0 && (rest <= length || index === lengths.length - 1)) {
      const t = Math.min(1, rest / length);
      return { x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t };
    }
    rest -= length;
  }
  return points[0] ?? { x: 0, y: 0 };
}

interface RoutedEdge {
  points?: PolyPoint[];
  labelPoint?: PolyPoint;
}

function routedEdge(
  layout: dagre.graphlib.Graph,
  edge: ParsedGraphml["edges"][number],
  index: number,
): RoutedEdge | undefined {
  return layout.edge({ v: edge.source, w: edge.target, name: `e${index}` }) as RoutedEdge | undefined;
}

/** yEd хранит подпись от начала линии. Возвращаем её на то же место новой линии. */
function followEdgeLabels(before: ParsedGraphml, source: string, moved: Set<string>): string {
  const after = parseGraphml(source);
  const graph = readSourceGraph(source);
  if (!graph) {
    return source;
  }

  const oldLayout = layoutAbsolute(before);
  const newLayout = layoutAbsolute(after);
  const edits = before.edges.flatMap((edge, index) => {
    const box = edge.labelBox;
    const element = graph.edges[index];
    if (!box || !element || moved.has(edge.source) === moved.has(edge.target)) {
      return [];
    }

    const oldRoute = routedEdge(oldLayout, edge, index);
    const newRoute = routedEdge(newLayout, edge, index);
    const start = newRoute?.points?.[0];
    const label = descendantsNamed(element, "EdgeLabel").find(
      (item) =>
        item.attributes.get("visible")?.value !== HIDDEN_FLAG && elementText(source, item),
    );
    const x = label?.attributes.get("x");
    const y = label?.attributes.get("y");
    if (!oldRoute?.points || !oldRoute.labelPoint || !newRoute?.points || !start || !x || !y) {
      return [];
    }

    const position = nearestOnRoute(oldRoute.points, oldRoute.labelPoint);
    const anchor = pointOnRoute(newRoute.points, position.ratio);
    return [
      replaceAttribute(x, anchor.x + position.offset.x - start.x - box.width / 2),
      replaceAttribute(y, anchor.y + position.offset.y - start.y - box.height / 2),
    ];
  });
  return applySourceEdits(source, edits);
}

function lineIndent(source: string, position: number): string | undefined {
  const lineStart = source.lastIndexOf("\n", position - 1) + 1;
  const indent = source.slice(lineStart, position);
  return lineStart > 0 && /^[ \t]*$/.test(indent) ? indent : undefined;
}

/** Вставка строкой с тем же отступом, а в однострочном файле — без переноса. */
function onOwnLines(items: string[], indent: string | undefined): string {
  return items.map((item) => (indent === undefined ? item : `\n${indent}${item}`)).join("");
}

function pinNode(
  source: string,
  graph: SourceGraph,
  node: SourceElement,
  geometry: GraphmlGeometry,
  keys: Record<GeometryAttr, string>,
): SourceEdit[] {
  const edits: SourceEdit[] = [];
  const yedGeometry = childrenNamed(node, "data").flatMap((data) => descendantsNamed(data, "Geometry"));
  for (const element of yedGeometry) {
    const present = GEOMETRY_ATTRS.filter((name) => element.attributes.has(name));
    for (const name of present) {
      const attribute = element.attributes.get(name);
      if (attribute) {
        edits.push(replaceAttribute(attribute, geometry[name]));
      }
    }
    const missing = GEOMETRY_ATTRS.filter((name) => !element.attributes.has(name));
    if (missing.length > 0) {
      const at = element.openEnd - (element.selfClosing ? 2 : 1);
      edits.push({
        start: at,
        end: at,
        text: missing.map((name) => ` ${name}="${formatCoordinate(geometry[name])}"`).join(""),
      });
    }
  }

  const added: string[] = [];
  for (const name of GEOMETRY_ATTRS) {
    const data = dataNamed(graph, node, name);
    const text = formatCoordinate(geometry[name]);
    const markup = `<data key="${escapeXml(keys[name])}">${text}</data>`;
    if (!data) {
      if (yedGeometry.length === 0) {
        added.push(markup);
      }
    } else if (data.selfClosing) {
      edits.push({ start: data.start, end: data.end, text: markup });
    } else {
      edits.push(replaceText(data, text));
    }
  }
  if (added.length === 0) {
    return edits;
  }

  const nodeIndent = lineIndent(source, node.start);
  if (node.selfClosing) {
    const innerIndent = nodeIndent === undefined ? undefined : `${nodeIndent}  `;
    edits.push({
      start: node.end - 2,
      end: node.end,
      text: `>${onOwnLines(added, innerIndent)}${onOwnLines(["</node>"], nodeIndent)}`,
    });
    return edits;
  }

  const lastData = childrenNamed(node, "data").pop();
  const at = lastData?.end ?? node.openEnd;
  const firstChild = node.children[0];
  const indent = firstChild
    ? lineIndent(source, firstChild.start)
    : nodeIndent === undefined ? undefined : `${nodeIndent}  `;
  const isBlank = !firstChild && !source.slice(at, node.closeStart).trim();
  const closing = isBlank ? onOwnLines([""], nodeIndent) : "";
  edits.push({
    start: at,
    end: isBlank ? node.closeStart : at,
    text: `${onOwnLines(added, indent)}${closing}`,
  });
  return edits;
}

function geometryKeys(graph: SourceGraph): { keys: Record<GeometryAttr, string>; declarations: string[] } {
  const keyElements = childrenNamed(graph.root, "key");
  const usedIds = new Set(keyElements.map((key) => key.attributes.get("id")?.value));
  const declarations: string[] = [];
  const keys = {} as Record<GeometryAttr, string>;
  for (const name of GEOMETRY_ATTRS) {
    const existing = keyElements.find(
      (key) =>
        key.attributes.get("attr.name")?.value === name
        && ["node", "all", undefined].includes(key.attributes.get("for")?.value),
    )?.attributes.get("id")?.value;
    if (existing) {
      keys[name] = existing;
      continue;
    }
    let id: string = name;
    for (let suffix = 2; usedIds.has(id); suffix += 1) {
      id = `${name}${suffix}`;
    }
    usedIds.add(id);
    keys[name] = id;
    declarations.push(`<key id="${id}" for="node" attr.name="${name}" attr.type="double"/>`);
  }
  return { keys, declarations };
}

/**
 * Файл без координат раскладывает dagre. Перед первым перемещением
 * записываем в него текущую раскладку, иначе остальные узлы уедут.
 */
function pinAutoLayout(source: string, parsed: ParsedGraphml): string | null {
  const graph = readSourceGraph(source);
  if (!graph) {
    return null;
  }

  const layout = layoutGraph(parsed, parsed.direction);
  const boxes = new Map<string, GraphmlGeometry>();
  for (const node of parsed.nodes) {
    const placed = layout.node(node.id);
    boxes.set(node.id, {
      x: placed.x - placed.width / 2,
      y: placed.y - placed.height / 2,
      width: placed.width,
      height: placed.height,
    });
  }

  const { keys, declarations } = geometryKeys(graph);
  const edits: SourceEdit[] = [];
  if (declarations.length > 0) {
    const lastKey = childrenNamed(graph.root, "key").pop();
    const at = lastKey?.end ?? graph.root.openEnd;
    edits.push({
      start: at,
      end: at,
      text: onOwnLines(declarations, lineIndent(source, (lastKey ?? graph.graph).start)),
    });
  }
  for (const node of parsed.nodes) {
    const element = graph.nodes.get(node.id);
    const box = boxes.get(node.id);
    if (!element || !box) {
      continue;
    }
    const origin = node.parentId ? boxes.get(node.parentId) : undefined;
    edits.push(...pinNode(source, graph, element, {
      ...box,
      x: box.x - (origin?.x ?? 0),
      y: box.y - (origin?.y ?? 0),
    }, keys));
  }
  return applySourceEdits(source, edits);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Конвертер читает координаты из вложенного IR, поэтому он едет вместе с узлами. */
function syncIrPayload(source: string, moved: Set<string>): string {
  const graph = readSourceGraph(source);
  const data = graph && dataNamed(graph, graph.graph, IR_PAYLOAD_ATTR_NAME);
  if (!data) {
    return source;
  }

  let payload: unknown;
  try {
    payload = JSON.parse(elementText(source, data));
  } catch {
    return source;
  }
  if (!isRecord(payload) || !Array.isArray(payload.nodes)) {
    return source;
  }

  const boxes = new Map(parseGraphml(source).nodes.map((node) => [node.id, node.geometry]));
  for (const node of payload.nodes as unknown[]) {
    if (!isRecord(node) || typeof node.id !== "string" || !moved.has(node.id)) {
      continue;
    }
    const box = boxes.get(node.id);
    if (box) {
      node.visual = { ...(isRecord(node.visual) ? node.visual : {}), x: box.x, y: box.y };
    }
  }
  return applySourceEdits(source, [replaceText(data, escapeXml(JSON.stringify(payload)))]);
}

/**
 * Сдвигает узел вместе с вложенными и возвращает новый исходник GraphML.
 * `null` — исходник не разбирается, такого узла нет или сдвиг нулевой.
 */
export function moveGraphmlNode(source: string, nodeId: string, delta: PolyPoint): string | null {
  const shift = {
    x: Math.round(delta.x * COORDINATE_PRECISION) / COORDINATE_PRECISION,
    y: Math.round(delta.y * COORDINATE_PRECISION) / COORDINATE_PRECISION,
  };
  if (!Number.isFinite(shift.x) || !Number.isFinite(shift.y) || (shift.x === 0 && shift.y === 0)) {
    return null;
  }

  try {
    let parsed = parseGraphml(source);
    if (!parsed.nodes.some((node) => node.id === nodeId)) {
      return null;
    }

    let current = source;
    if (!hasAbsoluteGeometry(parsed)) {
      const pinned = pinAutoLayout(source, parsed);
      if (pinned === null) {
        return null;
      }
      current = pinned;
      parsed = parseGraphml(current);
    }

    const graph = readSourceGraph(current);
    const element = graph?.nodes.get(nodeId);
    if (!graph || !element) {
      return null;
    }

    const moved = subtreeIds(parsed.nodes, nodeId);
    const shifted = applySourceEdits(current, [
      ...shiftNode(current, graph, element, shift),
      ...shiftInnerBends(current, parsed, graph, moved, shift),
    ]);
    return syncIrPayload(followEdgeLabels(parsed, shifted, moved), moved);
  } catch {
    return null;
  }
}
