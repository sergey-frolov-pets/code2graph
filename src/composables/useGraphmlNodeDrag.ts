import { onUnmounted, ref, watch, type Ref } from "vue";
import { PREVIEW_DOUBLE_TAP_MS } from "@/constants/preview-pan-zoom";
import { moveGraphmlNode } from "@/services/graphml/graphml-move";

/** Меньший сдвиг считаем щелчком, а не перемещением. */
const DRAG_THRESHOLD_PX = 4;
const NODE_SELECTOR = "[data-node-id]";

interface Point {
  x: number;
  y: number;
}

export interface UseGraphmlNodeDragOptions {
  viewportRef: Ref<HTMLElement | null>;
  contentRef: Ref<HTMLElement | null>;
  markup: Ref<string>;
  source: Ref<string | undefined>;
  enabled: Ref<boolean>;
  isPanning: Ref<boolean>;
  keepViewOnNextMarkup: (measureShift: () => Point | null) => void;
  onSource: (source: string) => void;
  onDoubleTap: () => void;
  /** Второй палец: перемещение отменяется, оба касания отдаём масштабированию. */
  onPinch: (events: PointerEvent[]) => void;
}

interface EdgePreview {
  path: SVGPathElement;
  initialPath: string;
  labels: SVGElement[];
  movesSource: boolean;
  movesTarget: boolean;
}

interface DragState {
  event: PointerEvent;
  nodeId: string;
  node: SVGGraphicsElement;
  nodes: SVGElement[];
  edges: EdgePreview[];
  /** Экранных пикселей на единицу SVG. */
  scale: number;
  started: boolean;
}

const PATH_POINT_PATTERN = /(-?[\d.]+(?:e[+-]?\d+)?)[ ,]+(-?[\d.]+(?:e[+-]?\d+)?)/gi;

/** Сдвигает концы линии у перемещённых узлов, команды пути не трогает. */
function movedPath(edge: EdgePreview, delta: Point): string {
  const both = edge.movesSource && edge.movesTarget;
  const last = [...edge.initialPath.matchAll(PATH_POINT_PATTERN)].length - 1;
  let index = -1;
  return edge.initialPath.replace(PATH_POINT_PATTERN, (pair, x: string, y: string) => {
    index += 1;
    const moves = both
      || (edge.movesSource && index === 0)
      || (edge.movesTarget && index === last);
    return moves ? `${Number(x) + delta.x} ${Number(y) + delta.y}` : pair;
  });
}

function rectCenter(element: Element): Point {
  const rect = element.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

/** Перетаскивание узлов GraphML в превью с записью координат в исходник. */
export function useGraphmlNodeDrag(options: UseGraphmlNodeDragOptions) {
  const isDragging = ref(false);
  let drag: DragState | null = null;
  /** Исходник, который мы отдали и чья картинка ещё не пришла. */
  let pending: { drag: DragState; source: string } | null = null;
  let lastTapAt = 0;

  function findNode(nodeId: string): SVGGraphicsElement | undefined {
    const nodes = options.contentRef.value?.querySelectorAll<SVGGraphicsElement>(NODE_SELECTOR);
    return [...(nodes ?? [])].find((node) => node.dataset.nodeId === nodeId);
  }

  function collect(event: PointerEvent, node: SVGGraphicsElement): DragState | null {
    const svg = node.ownerSVGElement;
    const nodeId = node.dataset.nodeId;
    const viewBoxWidth = svg?.viewBox.baseVal?.width ?? 0;
    if (!svg || !nodeId || viewBoxWidth <= 0) {
      return null;
    }

    const ids = new Set([nodeId]);
    const nodes: SVGElement[] = [];
    // Вложенные группы идут в разметке после своих родителей, узлы — после всех групп.
    for (const element of svg.querySelectorAll<SVGElement>(NODE_SELECTOR)) {
      const id = element.dataset.nodeId ?? "";
      if (ids.has(id) || ids.has(element.dataset.nodeParent ?? "")) {
        ids.add(id);
        nodes.push(element);
      }
    }

    const edges: EdgePreview[] = [];
    for (const element of svg.querySelectorAll<SVGElement>(".graphml-edge")) {
      const movesSource = ids.has(element.dataset.edgeSource ?? "");
      const movesTarget = ids.has(element.dataset.edgeTarget ?? "");
      const path = element.querySelector("path");
      if (path && (movesSource || movesTarget)) {
        edges.push({
          path,
          initialPath: path.getAttribute("d") ?? "",
          labels: [...element.querySelectorAll<SVGElement>("rect, text")],
          movesSource,
          movesTarget,
        });
      }
    }

    return {
      event,
      nodeId,
      node,
      nodes,
      edges,
      scale: svg.getBoundingClientRect().width / viewBoxWidth,
      started: false,
    };
  }

  function paint(state: DragState, delta: Point): void {
    for (const node of state.nodes) {
      node.setAttribute("transform", `translate(${delta.x} ${delta.y})`);
    }
    for (const edge of state.edges) {
      edge.path.setAttribute("d", movedPath(edge, delta));
      const share = edge.movesSource && edge.movesTarget ? 1 : 0.5;
      for (const label of edge.labels) {
        label.setAttribute("transform", `translate(${delta.x * share} ${delta.y * share})`);
      }
    }
  }

  function restore(state: DragState): void {
    for (const node of state.nodes) {
      node.removeAttribute("transform");
    }
    for (const edge of state.edges) {
      edge.path.setAttribute("d", edge.initialPath);
      for (const label of edge.labels) {
        label.removeAttribute("transform");
      }
    }
  }

  function deltaFrom(state: DragState, event: PointerEvent): Point {
    return {
      x: (event.clientX - state.event.clientX) / state.scale,
      y: (event.clientY - state.event.clientY) / state.scale,
    };
  }

  function finish(): DragState | null {
    const state = drag;
    drag = null;
    isDragging.value = false;
    window.removeEventListener("keydown", onKeydown, true);
    const viewport = options.viewportRef.value;
    if (state && viewport?.hasPointerCapture(state.event.pointerId)) {
      viewport.releasePointerCapture(state.event.pointerId);
    }
    return state;
  }

  function cancel(): void {
    const state = finish();
    if (state) {
      restore(state);
    }
  }

  function onKeydown(event: KeyboardEvent): void {
    if (event.key === "Escape") {
      event.stopImmediatePropagation();
      event.preventDefault();
      cancel();
    }
  }

  function onPointerDown(event: PointerEvent): boolean {
    if (drag) {
      const first = drag.event;
      if (event.pointerId !== first.pointerId) {
        cancel();
        options.onPinch([first, event]);
      }
      return true;
    }
    if (
      !options.enabled.value
      || options.isPanning.value
      || pending
      || (event.pointerType === "mouse" && event.button !== 0)
      || !(event.target instanceof Element)
    ) {
      return false;
    }

    const node = event.target.closest<SVGGraphicsElement>(NODE_SELECTOR);
    const viewport = options.viewportRef.value;
    const state = node && viewport ? collect(event, node) : null;
    if (!state || !viewport) {
      return false;
    }

    event.preventDefault();
    viewport.setPointerCapture(event.pointerId);
    window.addEventListener("keydown", onKeydown, true);
    drag = state;
    return true;
  }

  function onPointerMove(event: PointerEvent): boolean {
    if (!drag || event.pointerId !== drag.event.pointerId) {
      return false;
    }
    if (!drag.started) {
      const distance = Math.hypot(
        event.clientX - drag.event.clientX,
        event.clientY - drag.event.clientY,
      );
      if (distance < DRAG_THRESHOLD_PX) {
        return true;
      }
      drag.started = true;
      isDragging.value = true;
    }
    paint(drag, deltaFrom(drag, event));
    return true;
  }

  function onPointerUp(event: PointerEvent): boolean {
    if (!drag || event.pointerId !== drag.event.pointerId) {
      return false;
    }
    const state = drag;
    finish();

    if (!state.started) {
      const now = Date.now();
      if (now - lastTapAt <= PREVIEW_DOUBLE_TAP_MS) {
        lastTapAt = 0;
        options.onDoubleTap();
      } else {
        lastTapAt = now;
      }
      return true;
    }

    const delta = deltaFrom(state, event);
    const next = moveGraphmlNode(options.source.value ?? "", state.nodeId, delta);
    if (next === null) {
      restore(state);
      return true;
    }

    paint(state, delta);
    const before = rectCenter(state.node);
    options.keepViewOnNextMarkup(() => {
      const node = findNode(state.nodeId);
      if (!node) {
        return null;
      }
      const after = rectCenter(node);
      return { x: before.x - after.x, y: before.y - after.y };
    });
    pending = { drag: state, source: next };
    options.onSource(next);
    return true;
  }

  function onPointerCancel(event: PointerEvent): boolean {
    if (!drag || event.pointerId !== drag.event.pointerId) {
      return false;
    }
    cancel();
    return true;
  }

  // Новая картинка заменила узлы, за которые мы держались.
  watch(options.markup, () => {
    pending = null;
    cancel();
  });

  // Отмена или правка текста до перерисовки: сдвиг на экране уже не про этот исходник.
  watch(options.source, (source) => {
    if (pending && source !== pending.source) {
      restore(pending.drag);
      pending = null;
    }
  });

  watch(options.enabled, (enabled) => {
    if (!enabled) {
      cancel();
    }
  });

  onUnmounted(finish);

  return { isDragging, onPointerDown, onPointerMove, onPointerUp, onPointerCancel };
}
