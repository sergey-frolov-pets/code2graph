/** Жесты над картинкой GraphML: что показать, пока тянут элемент, и что записать в исходник. */
import {
  followNodes,
  moveGraphmlEdgeLabel,
  moveGraphmlNodes,
  routeGraphmlEdge,
  subtreeIds,
} from "@/services/graphml/graphml-move";
import { parseGraphml } from "@/services/graphml/graphml-parser";
import {
  edgeRoute,
  layoutPlacedGraph,
  leafCards,
  placeGraph,
  previewEdgeRoute,
  previewEnds,
  previewLabelPoint,
} from "@/services/graphml/graphml-routing";
import type {
  GraphmlEdge,
  GraphmlEdgeAnchor,
  GraphmlGeometry,
  ParsedGraphml,
  PolyPoint,
} from "@/services/graphml/graphml-types";
import {
  startEdgeDrag,
  stepEdgeDrag,
  type EdgeDragModel,
} from "@/services/powermap-studio/layout/edge-drag";
import { LINK_CORNER, roundedPath } from "@/services/powermap-studio/layout/link";
import type { Side } from "@/services/powermap-studio/layout/ports";
import { snapCard, type Guide } from "@/services/powermap-studio/layout/snap";

const SVG_NS = "http://www.w3.org/2000/svg";
const SELECTED_MARKER_ID = "graphml-selected-arrow";
const OVERLAY_CLASS = "graphml-overlay";
const HANDLE_RADIUS = 6;
const WAYPOINT_RADIUS = 5;
const HANDLE_HIT_RADIUS = 14;

/** Что схватили у выбранной связи: конец или изгиб с этим номером. */
export type EdgeHandle = "from" | "to" | number;

export interface Gesture {
  move(pointer: PolyPoint, free: boolean): void;
  /** Новый исходник. `null` — записывать нечего. */
  drop(): string | null;
  restore(): void;
}

export interface GraphmlScene {
  svg: SVGSVGElement;
  source: string;
  graph: ParsedGraphml;
  routes: (PolyPoint[] | undefined)[];
  origin: PolyPoint;
}

function readOrigin(svg: SVGSVGElement): PolyPoint {
  const [x = 0, y = 0] = (svg.dataset.graphOrigin ?? "").split(" ").map(Number);
  return { x, y };
}

export function readScene(svg: SVGSVGElement, source: string): GraphmlScene | null {
  try {
    const graph = placeGraph(parseGraphml(source));
    const layout = layoutPlacedGraph(graph);
    const routes = graph.edges.map((edge, index) => edgeRoute(layout, edge, index));
    return {
      svg,
      source,
      graph,
      routes: routes.map((route) => route?.points),
      origin: readOrigin(svg),
    };
  } catch {
    return null;
  }
}

/** Экранных пикселей на единицу диаграммы. */
function screenScale(svg: SVGSVGElement): number {
  return svg.getBoundingClientRect().width / (svg.viewBox.baseVal?.width || 1);
}

export function toScreen(svg: SVGSVGElement, point: PolyPoint): PolyPoint {
  const rect = svg.getBoundingClientRect();
  const origin = readOrigin(svg);
  const box = svg.viewBox.baseVal;
  const scale = screenScale(svg);
  return {
    x: rect.left + (point.x + origin.x - box.x) * scale,
    y: rect.top + (point.y + origin.y - box.y) * scale,
  };
}

export function toGraph(svg: SVGSVGElement, client: PolyPoint): PolyPoint {
  const zero = toScreen(svg, { x: 0, y: 0 });
  const scale = screenScale(svg);
  return { x: (client.x - zero.x) / scale, y: (client.y - zero.y) / scale };
}

function svgElement<Name extends keyof SVGElementTagNameMap>(
  name: Name,
  attributes: Record<string, string | number>,
): SVGElementTagNameMap[Name] {
  const element = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attributes)) {
    element.setAttribute(key, String(value));
  }
  return element;
}

function edgeElement(svg: SVGSVGElement, index: number): SVGGElement | null {
  return svg.querySelector<SVGGElement>(`.graphml-edge[data-edge-index="${index}"]`);
}

/** Служебный слой поверх картинки. В исходник и в экспорт он не попадает. */
function overlay(svg: SVGSVGElement): SVGGElement {
  const existing = svg.querySelector<SVGGElement>(`.${OVERLAY_CLASS}`);
  return existing ?? svg.appendChild(svgElement("g", { class: OVERLAY_CLASS }));
}

function pathOf(scene: GraphmlScene, points: PolyPoint[]): string {
  return roundedPath(
    points.map((point) => ({ x: point.x + scene.origin.x, y: point.y + scene.origin.y })),
    LINK_CORNER,
  );
}

/** Широкая невидимая линия поверх связи, чтобы за неё можно было взяться. */
export function addEdgeHits(svg: SVGSVGElement): void {
  for (const path of svg.querySelectorAll<SVGPathElement>(".graphml-edge > path:first-child")) {
    if (!path.parentElement?.querySelector(".graphml-edge-hit")) {
      path.after(svgElement("path", { class: "graphml-edge-hit", d: path.getAttribute("d") ?? "" }));
    }
  }
}

export function clearOverlay(svg: SVGSVGElement): void {
  svg.querySelector(`.${OVERLAY_CLASS}`)?.remove();
  for (const element of svg.querySelectorAll(".graphml-edge.is-selected")) {
    element.classList.remove("is-selected");
    element.querySelector("path")?.style.removeProperty("marker-end");
  }
}

function drawHandles(
  scene: GraphmlScene,
  points: PolyPoint[],
  via: PolyPoint[],
): void {
  const layer = overlay(scene.svg);
  layer.querySelectorAll("circle").forEach((circle) => circle.remove());
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last) {
    return;
  }
  const handles: [EdgeHandle, PolyPoint][] = [["from", first], ["to", last], ...via.entries()];
  for (const [handle, point] of handles) {
    const at = { cx: point.x + scene.origin.x, cy: point.y + scene.origin.y };
    layer.append(
      svgElement("circle", {
        ...at,
        r: typeof handle === "number" ? WAYPOINT_RADIUS : HANDLE_RADIUS,
        class: "graphml-edge-handle",
      }),
      svgElement("circle", {
        ...at,
        r: HANDLE_HIT_RADIUS,
        class: "graphml-edge-handle-hit",
        "data-edge-handle": handle,
      }),
    );
  }
}

/** Изгибы, за которые можно взяться: ручные или пришедшие с файлом. У кривой это опорные точки, не изгибы. */
function editableVia(edge: GraphmlEdge): PolyPoint[] {
  return edge.via ?? (edge.visual?.curve === "bezier" ? [] : edge.bends ?? []);
}

export function showSelectedEdge(scene: GraphmlScene, index: number): boolean {
  const edge = scene.graph.edges[index];
  const points = scene.routes[index];
  const element = edgeElement(scene.svg, index);
  const path = element?.querySelector("path");
  clearOverlay(scene.svg);
  if (!edge || !points || !element || !path) {
    return false;
  }
  element.classList.add("is-selected");
  const layer = overlay(scene.svg);
  if (path.hasAttribute("marker-end")) {
    const marker = svgElement("marker", {
      id: SELECTED_MARKER_ID,
      viewBox: "0 0 8 8",
      refX: 7,
      refY: 4,
      markerWidth: 5,
      markerHeight: 5,
      orient: "auto-start-reverse",
    });
    marker.append(svgElement("path", { d: "M 0 0 L 8 4 L 0 8 z", fill: "#0969da" }));
    layer.append(marker);
    path.style.setProperty("marker-end", `url(#${SELECTED_MARKER_ID})`);
  }
  if (edge.source !== edge.target) {
    drawHandles(scene, points, editableVia(edge));
  }
  return true;
}

/** Подпись самой связи, без подписей у её концов. */
const LABEL_SELECTOR = ":scope > rect, :scope > text, :scope > [data-edge-text=label]";

function labelCenter(scene: GraphmlScene, index: number): PolyPoint | undefined {
  const label = edgeElement(scene.svg, index)?.querySelector<SVGGraphicsElement>(LABEL_SELECTOR);
  const box = label?.getBBox();
  return box && { x: box.x + box.width / 2 - scene.origin.x, y: box.y + box.height / 2 - scene.origin.y };
}

/** Картинка одной связи на время жеста. */
function edgePainter(scene: GraphmlScene, index: number) {
  const element = edgeElement(scene.svg, index);
  const paths = [...(element?.querySelectorAll("path") ?? [])];
  const initial = paths[0]?.getAttribute("d") ?? "";
  const labels = [...(element?.querySelectorAll<SVGElement>(LABEL_SELECTOR) ?? [])];
  const labelAt = labelCenter(scene, index);
  const initialPoints = scene.routes[index] ?? [];
  const endTexts = (["source", "target"] as const).flatMap((end) => {
    const text = element?.querySelector(`[data-edge-text=${end}]`);
    return text ? [{ text, at: end === "source" ? 0 : -1 }] : [];
  });
  return {
    translate(delta: PolyPoint): void {
      element?.setAttribute("transform", `translate(${delta.x} ${delta.y})`);
    },
    route(points: PolyPoint[], label: PolyPoint | undefined): void {
      const d = pathOf(scene, points);
      paths.forEach((path) => path.setAttribute("d", d));
      for (const { text, at } of endTexts) {
        const before = initialPoints.at(at);
        const after = points.at(at);
        if (before && after) {
          text.setAttribute("transform", `translate(${after.x - before.x} ${after.y - before.y})`);
        }
      }
      if (label && labelAt) {
        this.shiftLabel({ x: label.x - labelAt.x, y: label.y - labelAt.y });
      }
    },
    shiftLabel(delta: PolyPoint): void {
      labels.forEach((item) => item.setAttribute("transform", `translate(${delta.x} ${delta.y})`));
    },
    restore(): void {
      element?.removeAttribute("transform");
      paths.forEach((path) => path.setAttribute("d", initial));
      [...labels, ...endTexts.map(({ text }) => text)].forEach((item) => item.removeAttribute("transform"));
    },
  };
}

function drawGuides(scene: GraphmlScene, guides: Guide[]): void {
  const layer = overlay(scene.svg);
  layer.querySelectorAll("line").forEach((line) => line.remove());
  const { x, y } = scene.origin;
  for (const { axis, at, from, to } of guides) {
    layer.append(svgElement("line", axis === "x"
      ? { class: "graphml-guide", x1: at + x, x2: at + x, y1: from + y, y2: to + y }
      : { class: "graphml-guide", x1: from + x, x2: to + x, y1: at + y, y2: at + y }));
  }
}

export function dragNodes(scene: GraphmlScene, nodeIds: string[], start: PolyPoint): Gesture {
  const { graph, svg } = scene;
  const moved = subtreeIds(graph.nodes, nodeIds);
  const cards = leafCards(graph);
  // К соседям притягивается только одиночный узел, как в PowerMapper.
  const box = nodeIds.length === 1 ? cards.find((card) => card.id === nodeIds[0]) : undefined;
  const elements = [...svg.querySelectorAll<SVGElement>("[data-node-id]")]
    .filter((element) => moved.has(element.dataset.nodeId ?? ""));
  const edges = graph.edges.flatMap((edge, index) =>
    moved.has(edge.source) || moved.has(edge.target)
      ? [{ index, inner: moved.has(edge.source) && moved.has(edge.target), painter: edgePainter(scene, index) }]
      : []);
  let delta: PolyPoint = { x: 0, y: 0 };

  return {
    move(pointer, free) {
      delta = { x: pointer.x - start.x, y: pointer.y - start.y };
      let guides: Guide[] = [];
      if (box && !free) {
        const snapped = snapCard(cards, box.id, box.x + delta.x, box.y + delta.y, box.width, box.height);
        delta = { x: snapped.x - box.x, y: snapped.y - box.y };
        guides = snapped.guides;
      }
      drawGuides(scene, guides);
      for (const element of elements) {
        element.setAttribute("transform", `translate(${delta.x} ${delta.y})`);
      }
      const shifted: ParsedGraphml = {
        ...graph,
        nodes: graph.nodes.map((item) => (moved.has(item.id) && item.geometry
          ? { ...item, geometry: { ...item.geometry, x: item.geometry.x + delta.x, y: item.geometry.y + delta.y } }
          : item)),
        edges: graph.edges.map((edge) => followNodes(edge, moved, delta)),
      };
      const ends = previewEnds(shifted);
      for (const { index, inner, painter } of edges) {
        if (inner) {
          painter.translate(delta);
          continue;
        }
        const edge = shifted.edges[index];
        const edgeEnds = ends.get(index);
        if (edge && edgeEnds) {
          const points = previewEdgeRoute(shifted, edge, edgeEnds);
          painter.route(points, previewLabelPoint(shifted, edge, points));
        }
      }
    },
    drop() {
      drawGuides(scene, []);
      return moveGraphmlNodes(scene.source, nodeIds, delta);
    },
    restore() {
      drawGuides(scene, []);
      elements.forEach((element) => element.removeAttribute("transform"));
      edges.forEach(({ painter }) => painter.restore());
    },
  };
}

export function markSelectedNodes(svg: SVGSVGElement, ids: ReadonlySet<string>): void {
  for (const element of svg.querySelectorAll<SVGElement>("[data-node-id]")) {
    element.classList.toggle("is-selected", ids.has(element.dataset.nodeId ?? ""));
  }
}

/** Узлы, которых рамка коснулась, и группы, которые попали в неё целиком. */
function nodesInFrame(graph: ParsedGraphml, frame: GraphmlGeometry): string[] {
  const leaves = new Set(leafCards(graph).map((card) => card.id));
  const right = frame.x + frame.width;
  const bottom = frame.y + frame.height;
  return graph.nodes.flatMap(({ id, geometry: box }) => {
    if (!box) {
      return [];
    }
    const inside = leaves.has(id)
      ? box.x < right && box.x + box.width > frame.x && box.y < bottom && box.y + box.height > frame.y
      : box.x >= frame.x && box.x + box.width <= right && box.y >= frame.y && box.y + box.height <= bottom;
    return inside ? [id] : [];
  });
}

/** Рамка выделения. Исходник не меняет, найденные узлы отдаёт по ходу движения. */
export function dragFrame(
  scene: GraphmlScene,
  start: PolyPoint,
  onNodes: (ids: string[] | null) => void,
): Gesture {
  const rect = svgElement("rect", { class: "graphml-frame" });
  overlay(scene.svg).append(rect);
  return {
    move(pointer) {
      const frame = {
        x: Math.min(start.x, pointer.x),
        y: Math.min(start.y, pointer.y),
        width: Math.abs(pointer.x - start.x),
        height: Math.abs(pointer.y - start.y),
      };
      rect.setAttribute("x", String(frame.x + scene.origin.x));
      rect.setAttribute("y", String(frame.y + scene.origin.y));
      rect.setAttribute("width", String(frame.width));
      rect.setAttribute("height", String(frame.height));
      onNodes(nodesInFrame(scene.graph, frame));
    },
    drop() {
      rect.remove();
      return null;
    },
    restore() {
      rect.remove();
      onNodes(null);
    },
  };
}

/** Грань, из которой выходит линия. */
function leavingSide(end: PolyPoint, next: PolyPoint): Side {
  const dx = next.x - end.x;
  const dy = next.y - end.y;
  if (Math.abs(dx) > Math.abs(dy)) {
    return dx > 0 ? "right" : "left";
  }
  return dy > 0 ? "bottom" : "top";
}

export function dragEdge(
  scene: GraphmlScene,
  index: number,
  handle: EdgeHandle | undefined,
  start: PolyPoint,
): Gesture | null {
  const { graph } = scene;
  const edge = graph.edges[index];
  const points = scene.routes[index];
  const from = graph.nodes.find((node) => node.id === edge?.source);
  const to = graph.nodes.find((node) => node.id === edge?.target);
  const [first, second] = points ?? [];
  const [previous, last] = points?.slice(-2) ?? [];
  if (!edge || !points || !from?.geometry || !to?.geometry || from === to
    || !first || !second || !previous || !last) {
    return null;
  }
  const cards = {
    from: { id: from.id, ...from.geometry },
    to: { id: to.id, ...to.geometry },
  };
  const painter = edgePainter(scene, index);
  const neighbours = scene.routes.flatMap((route, other) => (route && other !== index ? [route] : []));
  const via = editableVia(edge);
  let model: EdgeDragModel | null = null;

  function anchor(end: "from" | "to"): GraphmlEdgeAnchor | undefined {
    const side = end === "from" ? model?.fromSide : model?.toSide;
    const along = end === "from" ? model?.fromAlong : model?.toAlong;
    if (!side || along === undefined) {
      return undefined;
    }
    const box = cards[end];
    const ratio = side === "top" || side === "bottom"
      ? (along - box.x) / box.width
      : (along - box.y) / box.height;
    return { side, ratio: Math.min(1, Math.max(0, ratio)) };
  }

  return {
    move(pointer) {
      model = stepEdgeDrag(
        model ?? startEdgeDrag({
          pointer: start,
          from: first,
          to: last,
          via,
          fromSide: edge.sourceAnchor?.side ?? leavingSide(first, second),
          toSide: edge.targetAnchor?.side ?? leavingSide(last, previous),
          straight: false,
          existingViaIndex: typeof handle === "number" ? handle : undefined,
          forceEnd: typeof handle === "string" ? handle : undefined,
        }),
        cards,
        pointer,
      );
      const next = previewEdgeRoute(graph, edge, {
        sourceSide: model.fromSide,
        targetSide: model.toSide,
        sourceAlong: model.fromAlong ?? (model.fromSide === "top" || model.fromSide === "bottom" ? first.x : first.y),
        targetAlong: model.toAlong ?? (model.toSide === "top" || model.toSide === "bottom" ? last.x : last.y),
        via: model.via,
      }, neighbours);
      painter.route(next, previewLabelPoint(graph, edge, next));
      drawHandles(scene, next, model.via);
    },
    drop() {
      if (!model) {
        return null;
      }
      const moved = model.phase === "anchor" ? model.end : undefined;
      return routeGraphmlEdge(scene.source, index, {
        via: model.via,
        sourceAnchor: moved === "from" ? anchor("from") : undefined,
        targetAnchor: moved === "to" ? anchor("to") : undefined,
      });
    },
    restore() {
      painter.restore();
      drawHandles(scene, points, via);
    },
  };
}

export function dragEdgeLabel(scene: GraphmlScene, index: number, start: PolyPoint): Gesture | null {
  const center = labelCenter(scene, index);
  if (!center) {
    return null;
  }
  const painter = edgePainter(scene, index);
  let delta: PolyPoint = { x: 0, y: 0 };
  return {
    move(pointer) {
      delta = { x: pointer.x - start.x, y: pointer.y - start.y };
      painter.shiftLabel(delta);
    },
    drop: () => moveGraphmlEdgeLabel(scene.source, index, { x: center.x + delta.x, y: center.y + delta.y }),
    restore: painter.restore,
  };
}

export function removeWaypoint(scene: GraphmlScene, index: number, waypoint: number): string | null {
  const edge = scene.graph.edges[index];
  return edge
    ? routeGraphmlEdge(scene.source, index, { via: editableVia(edge).filter((_, at) => at !== waypoint) })
    : null;
}
