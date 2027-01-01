/**
 * Связи GraphML по правилам PowerMapper: ломаная с обходом узлов,
 * якоря разнесены по граням, углы скруглены. Трассы, которые пришли
 * с файлом (изгибы и порты yEd), остаются авторскими.
 */
import type dagre from "dagre";
import {
  clipPolygon,
  edgeLabelSize,
  hasAbsoluteGeometry,
  layoutAbsolute,
  layoutGraph,
  shapeOutline,
} from "@/services/graphml/graphml-layout";
import type {
  GraphmlEdge,
  GraphmlEdgeAnchor,
  GraphmlGeometry,
  GraphmlNode,
  ParsedGraphml,
  PolyPoint,
} from "@/services/graphml/graphml-types";
import { dragRoutePoints } from "@/services/powermap-studio/layout/drag-route";
import {
  MIN_EDGE_STUB,
  OccupiedSegments,
  fixCardCrossings,
  fixLinkOverlaps,
  routeEchelon,
  routeEchelonBatch,
  type EchCard,
} from "@/services/powermap-studio/layout/echelons";
import { separateLinkLanes, type LaneRoute } from "@/services/powermap-studio/layout/lanes";
import type { Port } from "@/services/powermap-studio/layout/link";
import {
  assignPorts,
  portAt,
  type PortCard,
  type Side,
} from "@/services/powermap-studio/layout/ports";
import {
  balanceDoglegs,
  collapseRuns,
  straightenLinks,
} from "@/services/powermap-studio/layout/straighten";

const LINK_KIND = "influence";
const LINK_GAP = 12;
/** Зазор между подписью и линией. Если рядом тесно, пробуем отступить дальше. */
const LABEL_GAPS = [5, 15, 27, 41];
const LABEL_OVER_NODE_PENALTY = 1000;
const LABEL_OVER_LINE_PENALTY = 200;
const LABEL_OFF_MIDDLE_PENALTY = 12;
const SELF_LOOP_SIZE = 24;
/** Поиск обхода дорог на больших схемах: дальше рисуем ломаную без учёта соседей. */
const MAX_ROUTED_EDGES = 300;

export interface EdgeRoute {
  points: PolyPoint[];
  labelPoint?: PolyPoint;
  labelPinned: boolean;
  rounded: boolean;
}

/** Граф с координатами у каждого узла. Если их нет в файле, раскладывает dagre. */
export function placeGraph(graph: ParsedGraphml, direction = graph.direction): ParsedGraphml {
  if (hasAbsoluteGeometry(graph)) {
    return graph;
  }
  const layout = layoutGraph(graph, direction);
  return {
    ...graph,
    nodes: graph.nodes.map((node) => {
      const placed = layout.node(node.id);
      return {
        ...node,
        geometry: {
          x: placed.x - placed.width / 2,
          y: placed.y - placed.height / 2,
          width: placed.width,
          height: placed.height,
        },
      };
    }),
  };
}

/** yEd пишет нулевые смещения у каждой связи: это ещё не авторская трасса. */
export function hasOwnRoute(edge: GraphmlEdge): boolean {
  return Boolean(edge.bends?.length)
    || [edge.sourceOffset, edge.targetOffset].some((offset) => offset && (offset.x !== 0 || offset.y !== 0));
}

export function anchorAlong(box: GraphmlGeometry, anchor: GraphmlEdgeAnchor): number {
  return anchor.side === "top" || anchor.side === "bottom"
    ? box.x + box.width * anchor.ratio
    : box.y + box.height * anchor.ratio;
}

function toCard(node: GraphmlNode): PortCard {
  return { id: node.id, x: 0, y: 0, width: 0, height: 0, ...node.geometry };
}

function containerIds(nodes: GraphmlNode[]): Set<string> {
  return new Set(nodes.flatMap((node) => [
    ...(node.parentId ? [node.parentId] : []),
    ...(node.isGroup ? [node.id] : []),
  ]));
}

function isInside(nodes: Map<string, GraphmlNode>, id: string, ancestor: string): boolean {
  let parent = nodes.get(id)?.parentId;
  while (parent && parent !== ancestor) {
    parent = nodes.get(parent)?.parentId;
  }
  return parent === ancestor;
}

/** Якорь стоит на габаритном прямоугольнике. Доводим его до контура фигуры. */
function landOnShape(node: GraphmlNode, point: PolyPoint, normal: PolyPoint): PolyPoint {
  const box = node.geometry;
  if (!box || node.shape === "rectangle" || node.shape === "predefinedProcess") {
    return point;
  }
  if (node.shape === "ellipse") {
    const centerX = box.x + box.width / 2;
    const centerY = box.y + box.height / 2;
    const reach = (offset: number, radius: number): number =>
      Math.sqrt(Math.max(0, 1 - (offset / Math.max(radius, 1)) ** 2));
    return normal.x === 0
      ? { x: point.x, y: centerY + normal.y * (box.height / 2) * reach(point.x - centerX, box.width / 2) }
      : { x: centerX + normal.x * (box.width / 2) * reach(point.y - centerY, box.height / 2), y: point.y };
  }
  const outside = { x: point.x + normal.x, y: point.y + normal.y };
  const across = {
    x: point.x - normal.x * (box.width / 2),
    y: point.y - normal.y * (box.height / 2),
  };
  return clipPolygon(outside, across, shapeOutline(node.shape, box.x, box.y, box.width, box.height));
}

function normalFrom(end: PolyPoint, next: PolyPoint): PolyPoint {
  return Math.abs(next.x - end.x) > Math.abs(next.y - end.y)
    ? { x: Math.sign(next.x - end.x), y: 0 }
    : { x: 0, y: Math.sign(next.y - end.y) };
}

/** Убирает последний отрезок, который идёт вдоль рамки узла: линия уже дошла до него. */
function trimBorderRun(points: PolyPoint[], node: GraphmlNode): PolyPoint[] {
  const last = points[points.length - 1];
  const previous = points[points.length - 2];
  const box = node.geometry;
  if (points.length < 3 || !last || !previous || !box) {
    return points;
  }
  const near = (a: number, b: number): boolean => Math.abs(a - b) < 0.5;
  const within = (value: number, start: number, length: number): boolean => value > start && value < start + length;
  const alongX = near(last.y, previous.y)
    && (near(last.y, box.y) || near(last.y, box.y + box.height))
    && within(previous.x, box.x, box.width);
  const alongY = near(last.x, previous.x)
    && (near(last.x, box.x) || near(last.x, box.x + box.width))
    && within(previous.y, box.y, box.height);
  return alongX || alongY ? points.slice(0, -1) : points;
}

/**
 * Убирает доли пикселя между соседними точками и точки на прямой.
 * Скругление углов смотрит только на знак сдвига, и такая точка ломает линию.
 */
function tidyRoute(points: PolyPoint[]): PolyPoint[] {
  const result: PolyPoint[] = [];
  for (const point of points) {
    const previous = result[result.length - 1];
    const next = {
      x: previous && Math.abs(point.x - previous.x) < 0.5 ? previous.x : point.x,
      y: previous && Math.abs(point.y - previous.y) < 0.5 ? previous.y : point.y,
    };
    if (previous && next.x === previous.x && next.y === previous.y) {
      continue;
    }
    const before = result[result.length - 2];
    const goesOn = previous && before && (
      (before.x === previous.x && previous.x === next.x && (previous.y > before.y) === (next.y > previous.y))
      || (before.y === previous.y && previous.y === next.y && (previous.x > before.x) === (next.x > previous.x))
    );
    if (goesOn) {
      result.pop();
    }
    result.push(next);
  }
  return result.length > 1 ? result : points;
}

function landEnds(route: PolyPoint[], source: GraphmlNode, target: GraphmlNode): PolyPoint[] {
  const points = trimBorderRun(trimBorderRun(route, target).reverse(), source).reverse();
  const first = points[0];
  const second = points[1];
  const last = points[points.length - 1];
  const previous = points[points.length - 2];
  if (!first || !second || !last || !previous) {
    return points;
  }
  return tidyRoute([
    landOnShape(source, first, normalFrom(first, second)),
    ...points.slice(1, -1),
    landOnShape(target, last, normalFrom(last, previous)),
  ]);
}

function selfLoop(node: GraphmlNode): PolyPoint[] {
  const { x, y, width, height } = toCard(node);
  const right = x + width;
  const top = y;
  return landEnds([
    { x: right, y: y + height / 2 },
    { x: right + SELF_LOOP_SIZE, y: y + height / 2 },
    { x: right + SELF_LOOP_SIZE, y: top - SELF_LOOP_SIZE },
    { x: x + width / 2, y: top - SELF_LOOP_SIZE },
    { x: x + width / 2, y: top },
  ], node, node);
}

/** Идёт ли отрезок через прямоугольник. Для наклонных отрезков это оценка по габариту. */
function crossesBox(a: PolyPoint, b: PolyPoint, box: GraphmlGeometry): boolean {
  return Math.max(a.x, b.x) > box.x && Math.min(a.x, b.x) < box.x + box.width
    && Math.max(a.y, b.y) > box.y && Math.min(a.y, b.y) < box.y + box.height;
}

function pairsOf(points: PolyPoint[]): [PolyPoint, PolyPoint][] {
  return points.slice(1).map((point, index) => [points[index] ?? point, point]);
}

/** Подпись стоит рядом с серединой трассы, не на узле и не на линии. */
function labelPointFor(
  edge: GraphmlEdge,
  points: PolyPoint[],
  cards: PortCard[],
  foreign: PolyPoint[][],
): PolyPoint | undefined {
  if (!edge.label || points.length < 2) {
    return undefined;
  }
  const size = edgeLabelSize(edge.label);
  const own = pairsOf(points);
  const lines = [...own, ...foreign.flatMap(pairsOf)];
  const middle = Math.floor((own.length - 1) / 2);
  let best: PolyPoint | undefined;
  let bestCost = Number.POSITIVE_INFINITY;
  own.forEach(([a, b], index) => {
    const isVertical = Math.abs(b.y - a.y) > Math.abs(b.x - a.x);
    for (const side of [-1, 1]) {
      for (const gap of LABEL_GAPS) {
        const reach = side * (gap + (isVertical ? size.width : size.height) / 2);
        const center = {
          x: (a.x + b.x) / 2 + (isVertical ? reach : 0),
          y: (a.y + b.y) / 2 + (isVertical ? 0 : reach),
        };
        const box = { ...size, x: center.x - size.width / 2, y: center.y - size.height / 2 };
        const cost = gap
          + Math.abs(index - middle) * LABEL_OFF_MIDDLE_PENALTY
          + cards.filter((card) => crossesBox(card, { x: card.x + card.width, y: card.y + card.height }, box)).length
            * LABEL_OVER_NODE_PENALTY
          + lines.filter(([from, to]) => crossesBox(from, to, box)).length * LABEL_OVER_LINE_PENALTY;
        if (cost < bestCost) {
          bestCost = cost;
          best = center;
        }
      }
    }
  });
  return best;
}

/** Место подписи для трассы, которую сейчас тянут. Чужие линии при этом не учитываем. */
export function previewLabelPoint(
  graph: ParsedGraphml,
  edge: GraphmlEdge,
  points: PolyPoint[],
): PolyPoint | undefined {
  return edge.labelAt ?? labelPointFor(edge, points, leafCards(graph), []);
}

/** Узлы без вложенных: их обходят связи и к ним притягиваются соседи. */
export function leafCards(graph: ParsedGraphml): PortCard[] {
  const containers = containerIds(graph.nodes);
  return graph.nodes.filter((node) => !containers.has(node.id)).map(toCard);
}

/** Якоря всех связей: концы одной грани разнесены, закреплённые стоят на месте. */
function edgePorts(graph: ParsedGraphml): Map<number, { from: Port; to: Port }> {
  const cards = new Map(graph.nodes.map((node) => [node.id, toCard(node)]));
  const links = graph.edges.flatMap((edge, index) => {
    const source = cards.get(edge.source);
    const target = cards.get(edge.target);
    if (!source || !target || source === target || hasOwnRoute(edge)) {
      return [];
    }
    return [{
      id: String(index),
      fromId: edge.source,
      toId: edge.target,
      kind: LINK_KIND,
      via: edge.via,
      fromSide: edge.sourceAnchor?.side,
      toSide: edge.targetAnchor?.side,
      fromAlong: edge.sourceAnchor && anchorAlong(source, edge.sourceAnchor),
      toAlong: edge.targetAnchor && anchorAlong(target, edge.targetAnchor),
    }];
  });
  return new Map([...assignPorts(links, cards)].map(([id, ends]) => [Number(id), ends]));
}

function portSide({ normal }: Port): Side {
  if (normal.x === 0) {
    return normal.y > 0 ? "bottom" : "top";
  }
  return normal.x > 0 ? "right" : "left";
}

/** Концы связей на их местах, пока тянут узел: трассы одной пары не сливаются. */
export function previewEnds(graph: ParsedGraphml): Map<number, DraggedEnds> {
  return new Map([...edgePorts(graph)].map(([index, { from, to }]) => {
    const sourceSide = portSide(from);
    const targetSide = portSide(to);
    const along = (side: Side, point: PolyPoint): number =>
      side === "top" || side === "bottom" ? point.x : point.y;
    return [index, {
      sourceSide,
      targetSide,
      sourceAlong: along(sourceSide, from.point),
      targetAlong: along(targetSide, to.point),
      via: graph.edges[index]?.via ?? [],
    }];
  }));
}

function routePairs(graph: ParsedGraphml): Map<number, PolyPoint[]> {
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const containers = containerIds(graph.nodes);
  const cards = new Map(graph.nodes.map((node) => [node.id, toCard(node)]));
  const leaves = leafCards(graph);
  const result = new Map<number, PolyPoint[]>();
  const pairs = graph.edges.flatMap((edge, index) => {
    const source = nodes.get(edge.source);
    const target = nodes.get(edge.target);
    if (!source || !target || hasOwnRoute(edge)) {
      return [];
    }
    if (source === target) {
      result.set(index, selfLoop(source));
      return [];
    }
    return [{ id: String(index), index, edge, source, target }];
  });

  const ports = edgePorts(graph);
  const batch: { id: string; fromId: string; toId: string; from: Port; to: Port; via?: PolyPoint[] }[] = [];
  const toGroups: typeof batch = [];
  for (const { id, index, edge } of pairs) {
    const ends = ports.get(index);
    if (!ends) {
      continue;
    }
    const item = { id, fromId: edge.source, toId: edge.target, from: ends.from, to: ends.to, via: edge.via };
    (containers.has(edge.source) || containers.has(edge.target) ? toGroups : batch).push(item);
  }

  const paths = new Map<string, PolyPoint[]>();
  if (pairs.length > MAX_ROUTED_EDGES) {
    for (const item of batch) {
      const ends = [cards.get(item.fromId), cards.get(item.toId)].filter((card) => card !== undefined);
      paths.set(item.id, routeEchelon({ ...item, cards: ends, gap: LINK_GAP, stubLen: MIN_EDGE_STUB }));
    }
  } else {
    for (const [id, points] of routeEchelonBatch(batch, leaves, LINK_GAP)) {
      paths.set(id, points);
    }
    polishRoutes(batch, paths, leaves);
  }

  // Рамка группы не преграда для чужих связей, поэтому её связи идут отдельно.
  const occupied = new OccupiedSegments();
  for (const points of paths.values()) {
    occupied.addPath(points);
  }
  for (const item of toGroups) {
    const ends = [item.fromId, item.toId];
    const obstacles = leaves.filter(
      (card) => !ends.includes(card.id) && !ends.some((id) => isInside(nodes, card.id, id)),
    );
    const own = ends.flatMap((id) => cards.get(id) ?? []);
    const nested = isInside(nodes, item.fromId, item.toId) || isInside(nodes, item.toId, item.fromId);
    const points = nested
      ? [item.from.point, item.to.point]
      : routeEchelon({ ...item, cards: [...own, ...obstacles], gap: LINK_GAP, stubLen: MIN_EDGE_STUB, occupied });
    occupied.addPath(points);
    paths.set(item.id, points);
  }

  for (const { id, index, source, target } of pairs) {
    const points = paths.get(id);
    if (points) {
      result.set(index, landEnds(points, source, target));
    }
  }
  return result;
}

/** Доводка трасс в том же порядке, что и в `computeLayout` PowerMapper. */
function polishRoutes(
  batch: { id: string; fromId: string; toId: string; via?: PolyPoint[] }[],
  paths: Map<string, PolyPoint[]>,
  cards: EchCard[],
): void {
  const routes: (LaneRoute & { id: string })[] = batch.map((item) => ({
    id: item.id,
    points: (paths.get(item.id) ?? []).map((point) => ({ ...point })),
    shape: "elbow",
    kind: LINK_KIND,
    fromId: item.fromId,
    toId: item.toId,
    via: item.via,
  }));
  separateLinkLanes(routes, cards, [], new Set(batch.map((item) => item.id)));

  const fixed = new Map(routes.map((route) => [route.id, route.points]));
  fixCardCrossings(fixed, routes.map((route) => route.id), cards);
  for (const route of routes) {
    route.points = fixed.get(route.id) ?? route.points;
  }
  const spread = fixLinkOverlaps(
    routes.map((route) => ({
      id: route.id,
      points: route.points,
      fromNode: route.fromId,
      toNode: route.toId,
      via: route.via,
    })),
    cards,
  );
  for (const route of routes) {
    route.points = spread.get(route.id) ?? route.points;
  }
  collapseRuns(routes);
  straightenLinks(routes, cards);
  balanceDoglegs(routes, cards);
  for (const route of routes) {
    paths.set(route.id, route.points);
  }
}

/** Раскладка для рисования: узлы на своих местах, у каждой связи готовая трасса. */
export function layoutPlacedGraph(graph: ParsedGraphml): dagre.graphlib.Graph {
  const layout = layoutAbsolute(graph);
  const routes = routePairs(graph);
  const cards = leafCards(graph);
  for (const [index, edge] of graph.edges.entries()) {
    const key = { v: edge.source, w: edge.target, name: `e${index}` };
    const own = layout.edge(key) as unknown as EdgeRoute | undefined;
    if (!own) {
      continue;
    }
    const points = routes.get(index);
    const foreign = [...routes].flatMap(([other, path]) => (other === index ? [] : [path]));
    const route: EdgeRoute = points
      ? { points, labelPoint: labelPointFor(edge, points, cards, foreign), labelPinned: false, rounded: true }
      : { ...own, rounded: false };
    if (edge.label && edge.labelAt) {
      route.labelPoint = edge.labelAt;
      route.labelPinned = true;
    }
    layout.setEdge(edge.source, edge.target, route, key.name);
  }
  return layout;
}

export function edgeRoute(
  layout: dagre.graphlib.Graph,
  edge: GraphmlEdge,
  index: number,
): EdgeRoute | undefined {
  return layout.edge({ v: edge.source, w: edge.target, name: `e${index}` }) as unknown as EdgeRoute | undefined;
}

export interface DraggedEnds {
  sourceSide: Side;
  targetSide: Side;
  sourceAlong: number;
  targetAlong: number;
  via: PolyPoint[];
}

/**
 * Трасса одной связи, пока её или её узел тянут. Узлы в `graph` уже сдвинуты.
 * `neighbours` — трассы остальных связей; без них обходим только свои концы.
 */
export function previewEdgeRoute(
  graph: ParsedGraphml,
  edge: GraphmlEdge,
  ends: DraggedEnds,
  neighbours?: PolyPoint[][],
): PolyPoint[] {
  const source = graph.nodes.find((node) => node.id === edge.source);
  const target = graph.nodes.find((node) => node.id === edge.target);
  if (!source || !target) {
    return [];
  }
  if (source === target) {
    return selfLoop(source);
  }
  const from = toCard(source);
  const to = toCard(target);
  let cards: PortCard[] = [from, to];
  let occupied: OccupiedSegments | null = null;
  if (neighbours) {
    cards = [from, to, ...leafCards(graph).filter((card) => card.id !== from.id && card.id !== to.id)];
    occupied = new OccupiedSegments();
    for (const points of neighbours) {
      occupied.addPath(points);
    }
  }
  const points = dragRoutePoints(
    portAt(from, ends.sourceSide, ends.sourceAlong).point,
    portAt(to, ends.targetSide, ends.targetAlong).point,
    ends.sourceSide,
    ends.targetSide,
    ends.via,
    undefined,
    cards,
    { fromId: edge.source, toId: edge.target, occupied },
  );
  return landEnds(points, source, target);
}
