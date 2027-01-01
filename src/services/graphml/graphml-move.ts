import { hasAbsoluteGeometry } from "@/services/graphml/graphml-layout";
import { hasOwnRoute, withoutOwnRoute } from "@/services/graphml/graphml-edge-route";
import { escapeXml, parseGraphml } from "@/services/graphml/graphml-parser";
import { placeGraph } from "@/services/graphml/graphml-routing";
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
  AUTO_ROUTE,
  HEIGHT_ATTR_NAME,
  LABEL_AT_ATTR_NAME,
  ROUTE_ATTR_NAME,
  SOURCE_ANCHOR_ATTR_NAME,
  TARGET_ANCHOR_ATTR_NAME,
  VIA_ATTR_NAME,
  WIDTH_ATTR_NAME,
  X_ATTR_NAME,
  Y_ATTR_NAME,
  type GraphmlEdge,
  type GraphmlEdgeAnchor,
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
/** Ключи ручной трассы. Имена совпадают с константами `graphml-types`. */
const EDGE_ATTRS = [
  VIA_ATTR_NAME,
  SOURCE_ANCHOR_ATTR_NAME,
  TARGET_ANCHOR_ATTR_NAME,
  LABEL_AT_ATTR_NAME,
  ROUTE_ATTR_NAME,
] as const;
type EdgeAttr = (typeof EDGE_ATTRS)[number];
const COORDINATE_PRECISION = 100;
const ANCHOR_PRECISION = 10_000;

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

/** Узлы и всё, что лежит внутри них. */
export function subtreeIds(nodes: GraphmlNode[], rootIds: Iterable<string>): Set<string> {
  const ids = new Set(rootIds);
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

function lineIndent(source: string, position: number): string | undefined {
  const lineStart = source.lastIndexOf("\n", position - 1) + 1;
  const indent = source.slice(lineStart, position);
  return lineStart > 0 && /^[ \t]*$/.test(indent) ? indent : undefined;
}

/** Вставка строкой с тем же отступом, а в однострочном файле — без переноса. */
function onOwnLines(items: string[], indent: string | undefined): string {
  return items.map((item) => (indent === undefined ? item : `\n${indent}${item}`)).join("");
}

/** Дописывает `data` в узел или связь после уже имеющихся. */
function appendData(source: string, element: SourceElement, items: string[]): SourceEdit {
  const ownIndent = lineIndent(source, element.start);
  const innerIndent = ownIndent === undefined ? undefined : `${ownIndent}  `;
  if (element.selfClosing) {
    return {
      start: element.end - 2,
      end: element.end,
      text: `>${onOwnLines(items, innerIndent)}${onOwnLines([`</${element.name}>`], ownIndent)}`,
    };
  }

  const at = childrenNamed(element, "data").pop()?.end ?? element.openEnd;
  const firstChild = element.children[0];
  const isBlank = !firstChild && !source.slice(at, element.closeStart).trim();
  const closing = isBlank ? onOwnLines([""], ownIndent) : "";
  return {
    start: at,
    end: isBlank ? element.closeStart : at,
    text: `${onOwnLines(items, firstChild ? lineIndent(source, firstChild.start) : innerIndent)}${closing}`,
  };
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

  edits.push(appendData(source, node, added));
  return edits;
}

/** Ключи `data` по именам. Недостающие объявляются рядом с остальными. */
function declareKeys<Name extends string>(
  source: string,
  graph: SourceGraph,
  scope: "node" | "edge",
  type: "double" | "string",
  names: readonly Name[],
): { keys: Record<Name, string>; edits: SourceEdit[] } {
  const keyElements = childrenNamed(graph.root, "key");
  const usedIds = new Set(keyElements.map((key) => key.attributes.get("id")?.value));
  const declarations: string[] = [];
  const keys = {} as Record<Name, string>;
  for (const name of names) {
    const existing = keyElements.find(
      (key) =>
        key.attributes.get("attr.name")?.value === name
        && [scope, "all", undefined].includes(key.attributes.get("for")?.value),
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
    declarations.push(`<key id="${id}" for="${scope}" attr.name="${name}" attr.type="${type}"/>`);
  }
  if (declarations.length === 0) {
    return { keys, edits: [] };
  }
  const lastKey = keyElements.pop();
  const at = lastKey?.end ?? graph.root.openEnd;
  const indent = lineIndent(source, (lastKey ?? graph.graph).start);
  return { keys, edits: [{ start: at, end: at, text: onOwnLines(declarations, indent) }] };
}

/** `null` убирает значение. */
type EdgeData = Partial<Record<EdgeAttr, string | null>>;

function writeEdgeData(source: string, graph: SourceGraph, changes: Map<number, EdgeData>): SourceEdit[] {
  const names = EDGE_ATTRS.filter((name) => [...changes.values()].some((data) => data[name]));
  const { keys, edits } = declareKeys(source, graph, "edge", "string", names);
  for (const [index, values] of changes) {
    const element = graph.edges[index];
    if (!element) {
      continue;
    }
    const added: string[] = [];
    for (const name of EDGE_ATTRS) {
      const value = values[name];
      const data = dataNamed(graph, element, name);
      if (value === undefined) {
        continue;
      }
      if (value === null) {
        if (data) {
          const indent = lineIndent(source, data.start);
          edits.push({
            start: data.start - (indent === undefined ? 0 : indent.length + 1),
            end: data.end,
            text: "",
          });
        }
      } else if (data && !data.selfClosing) {
        edits.push(replaceText(data, value));
      } else {
        const markup = `<data key="${escapeXml(keys[name])}">${value}</data>`;
        if (data) {
          edits.push({ start: data.start, end: data.end, text: markup });
        } else {
          added.push(markup);
        }
      }
    }
    if (added.length > 0) {
      edits.push(appendData(source, element, added));
    }
  }
  return edits;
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

  const boxes = new Map(placeGraph(parsed).nodes.map((node) => [node.id, node.geometry]));
  const { keys, edits } = declareKeys(source, graph, "node", "double", GEOMETRY_ATTRS);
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

interface EditableSource {
  source: string;
  parsed: ParsedGraphml;
  graph: SourceGraph;
}

/** Исходник, где у каждого узла уже есть координаты. */
function openForEdit(source: string): EditableSource | null {
  const parsed = parseGraphml(source);
  const pinned = hasAbsoluteGeometry(parsed) ? source : pinAutoLayout(source, parsed);
  const graph = pinned === null ? undefined : readSourceGraph(pinned);
  return pinned !== null && graph
    ? { source: pinned, parsed: pinned === source ? parsed : parseGraphml(pinned), graph }
    : null;
}

function formatPoints(points: PolyPoint[]): string {
  return points.map((point) => `${formatCoordinate(point.x)},${formatCoordinate(point.y)}`).join(" ");
}

/** Изгибы и подписи, поставленные вручную, едут за узлами. Авторская трасса уступает автоматической. */
export function followNodes(edge: GraphmlEdge, moved: Set<string>, delta: PolyPoint): GraphmlEdge {
  const movesSource = moved.has(edge.source);
  const movesTarget = moved.has(edge.target);
  if (!movesSource && !movesTarget) {
    return edge;
  }
  const shift = (point: PolyPoint): PolyPoint => ({ x: point.x + delta.x, y: point.y + delta.y });
  return {
    ...(movesSource && movesTarget ? edge : withoutOwnRoute(edge)),
    via: edge.via?.map(shift),
    labelAt: edge.labelAt && shift(edge.labelAt),
  };
}

function edgesAfterMove(parsed: ParsedGraphml, moved: Set<string>, delta: PolyPoint): Map<number, EdgeData> {
  const changes = new Map<number, EdgeData>();
  for (const [index, edge] of parsed.edges.entries()) {
    const next = followNodes(edge, moved, delta);
    const data: EdgeData = {
      ...(next.via ? { via: formatPoints(next.via) } : {}),
      ...(next.labelAt ? { labelAt: formatPoints([next.labelAt]) } : {}),
      ...(hasOwnRoute(edge) && !hasOwnRoute(next) ? { route: AUTO_ROUTE } : {}),
    };
    if (next !== edge && Object.keys(data).length > 0) {
      changes.set(index, data);
    }
  }
  return changes;
}

function editEdge(
  source: string,
  index: number,
  change: (edge: GraphmlEdge) => EdgeData,
): string | null {
  try {
    const open = openForEdit(source);
    const edge = open?.parsed.edges[index];
    if (!open || !edge) {
      return null;
    }
    const next = applySourceEdits(
      open.source,
      writeEdgeData(open.source, open.graph, new Map([[index, change(edge)]])),
    );
    return next === source ? null : next;
  } catch {
    return null;
  }
}

export interface EdgeRouteChange {
  via: PolyPoint[];
  sourceAnchor?: GraphmlEdgeAnchor;
  targetAnchor?: GraphmlEdgeAnchor;
}

function formatAnchor(anchor: GraphmlEdgeAnchor): string {
  return `${anchor.side} ${Math.round(anchor.ratio * ANCHOR_PRECISION) / ANCHOR_PRECISION}`;
}

/** Записывает изгибы и закреплённые концы связи. Номер связи — как в `ParsedGraphml.edges`. */
export function routeGraphmlEdge(source: string, index: number, route: EdgeRouteChange): string | null {
  return editEdge(source, index, (edge) => ({
    via: route.via.length > 0 ? formatPoints(route.via) : null,
    ...(route.sourceAnchor ? { sourceAnchor: formatAnchor(route.sourceAnchor) } : {}),
    ...(route.targetAnchor ? { targetAnchor: formatAnchor(route.targetAnchor) } : {}),
    ...(hasOwnRoute(edge) ? { route: AUTO_ROUTE } : {}),
  }));
}

export function moveGraphmlEdgeLabel(source: string, index: number, center: PolyPoint): string | null {
  return editEdge(source, index, () => ({ labelAt: formatPoints([center]) }));
}

/**
 * Сдвигает узлы вместе с вложенными и возвращает новый исходник GraphML.
 * `null` — исходник не разбирается, таких узлов нет или сдвиг нулевой.
 */
export function moveGraphmlNodes(source: string, nodeIds: string[], delta: PolyPoint): string | null {
  const shift = {
    x: Math.round(delta.x * COORDINATE_PRECISION) / COORDINATE_PRECISION,
    y: Math.round(delta.y * COORDINATE_PRECISION) / COORDINATE_PRECISION,
  };
  if (!Number.isFinite(shift.x) || !Number.isFinite(shift.y) || (shift.x === 0 && shift.y === 0)) {
    return null;
  }

  try {
    const open = openForEdit(source);
    if (!open) {
      return null;
    }

    const { source: current, parsed, graph } = open;
    const known = parsed.nodes.filter((node) => nodeIds.includes(node.id));
    const moved = subtreeIds(parsed.nodes, known.map((node) => node.id));
    // Координаты вложенных узлов отсчитываются от группы: они едут вместе с ней.
    const elements = known
      .filter((node) => !node.parentId || !moved.has(node.parentId))
      .flatMap((node) => graph.nodes.get(node.id) ?? []);
    if (elements.length === 0) {
      return null;
    }
    const shifted = applySourceEdits(current, [
      ...elements.flatMap((element) => shiftNode(current, graph, element, shift)),
      ...shiftInnerBends(current, parsed, graph, moved, shift),
      ...writeEdgeData(current, graph, edgesAfterMove(parsed, moved, shift)),
    ]);
    return syncIrPayload(shifted, moved);
  } catch {
    return null;
  }
}
