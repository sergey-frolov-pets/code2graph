import { onUnmounted, ref, watch, type Ref } from "vue";
import { PREVIEW_DOUBLE_TAP_MS } from "@/constants/preview-pan-zoom";
import {
  addEdgeHits,
  clearOverlay,
  dragEdge,
  dragEdgeLabel,
  dragNode,
  readScene,
  removeWaypoint,
  showSelectedEdge,
  toGraph,
  toScreen,
  type EdgeHandle,
  type Gesture,
  type GraphmlScene,
} from "@/services/graphml/graphml-gestures";

/** Меньший сдвиг считаем щелчком. Палец дрожит сильнее мыши, а связь тоньше узла. */
const MOUSE_THRESHOLD_PX = 3;
const TOUCH_NODE_THRESHOLD_PX = 8;
const TOUCH_EDGE_THRESHOLD_PX = 12;

interface Point {
  x: number;
  y: number;
}

export interface UseGraphmlDragOptions {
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

interface Target {
  nodeId?: string;
  edgeIndex?: number;
  handle?: EdgeHandle;
  isLabel?: boolean;
}

interface DragState {
  event: PointerEvent;
  target: Target;
  svg: SVGSVGElement;
  gesture: Gesture | null;
  started: boolean;
}

function readHandle(value: string): EdgeHandle {
  return value === "from" || value === "to" ? value : Number(value);
}

/**
 * Перетаскивание в превью GraphML по правилам PowerMapper: узлы с притяжкой,
 * изгибы, концы и подписи связей. Результат записывается в исходник.
 */
export function useGraphmlDrag(options: UseGraphmlDragOptions) {
  const isDragging = ref(false);
  let drag: DragState | null = null;
  /** Исходник, который мы отдали и чья картинка ещё не пришла. */
  let pending: { gesture: Gesture | null; source: string } | null = null;
  let selectedEdge: number | null = null;
  let lastTap = { at: 0, key: "" };
  let sceneCache: GraphmlScene | null = null;

  function findSvg(): SVGSVGElement | null {
    return options.contentRef.value?.querySelector<SVGSVGElement>("svg[data-graph-origin]") ?? null;
  }

  function scene(svg: SVGSVGElement): GraphmlScene | null {
    const source = options.source.value ?? "";
    if (sceneCache?.svg !== svg || sceneCache.source !== source) {
      sceneCache = readScene(svg, source);
    }
    return sceneCache;
  }

  function select(index: number | null): void {
    const svg = findSvg();
    selectedEdge = index;
    if (!svg) {
      return;
    }
    const current = index === null ? null : scene(svg);
    if (index === null || !current || !showSelectedEdge(current, index)) {
      clearOverlay(svg);
      selectedEdge = null;
    }
  }

  function readTarget(element: Element): Target | null {
    const handle = element.closest<SVGElement>("[data-edge-handle]")?.dataset.edgeHandle;
    if (handle !== undefined && selectedEdge !== null) {
      return { edgeIndex: selectedEdge, handle: readHandle(handle) };
    }
    const nodeId = element.closest<SVGElement>("[data-node-id]")?.dataset.nodeId;
    if (nodeId) {
      return { nodeId };
    }
    const index = element.closest<SVGElement>("[data-edge-index]")?.dataset.edgeIndex;
    return index === undefined
      ? null
      : { edgeIndex: Number(index), isLabel: element.matches("rect, text, text *") };
  }

  function createGesture({ event, target, svg }: DragState): Gesture | null {
    const current = scene(svg);
    if (!current) {
      return null;
    }
    const start = toGraph(svg, { x: event.clientX, y: event.clientY });
    if (target.nodeId !== undefined) {
      return dragNode(current, target.nodeId, start);
    }
    if (target.edgeIndex === undefined) {
      return null;
    }
    return target.isLabel
      ? dragEdgeLabel(current, target.edgeIndex, start)
      : dragEdge(current, target.edgeIndex, target.handle, start);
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
    finish()?.gesture?.restore();
  }

  function onKeydown(event: KeyboardEvent): void {
    if (event.key === "Escape") {
      event.stopImmediatePropagation();
      event.preventDefault();
      cancel();
    }
  }

  /** Отдаёт новый исходник и держит диаграмму на месте, когда придёт его картинка. */
  function commit(source: string, svg: SVGSVGElement, gesture: Gesture | null): void {
    const before = toScreen(svg, { x: 0, y: 0 });
    options.keepViewOnNextMarkup(() => {
      const next = findSvg();
      if (!next) {
        return null;
      }
      const after = toScreen(next, { x: 0, y: 0 });
      return { x: before.x - after.x, y: before.y - after.y };
    });
    pending = { gesture, source };
    options.onSource(source);
  }

  function onTap({ target, svg }: DragState): void {
    const key = JSON.stringify(target);
    const now = Date.now();
    if (lastTap.key !== key || now - lastTap.at > PREVIEW_DOUBLE_TAP_MS) {
      lastTap = { at: now, key };
      return;
    }
    lastTap = { at: 0, key: "" };
    if (target.nodeId !== undefined) {
      options.onDoubleTap();
    } else if (target.edgeIndex !== undefined && typeof target.handle === "number") {
      const current = scene(svg);
      const next = current && removeWaypoint(current, target.edgeIndex, target.handle);
      if (next) {
        commit(next, svg, null);
      }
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

    const svg = findSvg();
    const viewport = options.viewportRef.value;
    const target = svg?.contains(event.target) ? readTarget(event.target) : null;
    const edgeIndex = target?.edgeIndex ?? null;
    if (edgeIndex !== selectedEdge) {
      select(edgeIndex);
    }
    if (!target || !svg || !viewport) {
      return false;
    }

    event.preventDefault();
    viewport.setPointerCapture(event.pointerId);
    window.addEventListener("keydown", onKeydown, true);
    drag = { event, target, svg, gesture: null, started: false };
    return true;
  }

  function threshold({ event, target }: DragState): number {
    if (event.pointerType === "mouse") {
      return MOUSE_THRESHOLD_PX;
    }
    return target.nodeId === undefined ? TOUCH_EDGE_THRESHOLD_PX : TOUCH_NODE_THRESHOLD_PX;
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
      if (distance < threshold(drag)) {
        return true;
      }
      drag.started = true;
      drag.gesture = createGesture(drag);
      isDragging.value = true;
    }
    drag.gesture?.move(toGraph(drag.svg, { x: event.clientX, y: event.clientY }), event.altKey);
    return true;
  }

  function onPointerUp(event: PointerEvent): boolean {
    if (!drag || event.pointerId !== drag.event.pointerId) {
      return false;
    }
    const state = drag;
    finish();
    if (!state.started) {
      onTap(state);
      return true;
    }

    const next = state.gesture?.drop() ?? null;
    if (next === null) {
      state.gesture?.restore();
    } else {
      commit(next, state.svg, state.gesture);
    }
    return true;
  }

  function onPointerCancel(event: PointerEvent): boolean {
    if (!drag || event.pointerId !== drag.event.pointerId) {
      return false;
    }
    cancel();
    return true;
  }

  // Новая картинка заменила элементы, за которые мы держались. Выбранная связь остаётся выбранной.
  watch(
    [options.markup, options.enabled, options.contentRef],
    () => {
      pending = null;
      cancel();
      const svg = findSvg();
      if (!svg) {
        return;
      }
      if (options.enabled.value) {
        addEdgeHits(svg);
        select(selectedEdge);
      } else {
        select(null);
      }
    },
    { flush: "post", immediate: true },
  );

  // Отмена или правка текста до перерисовки: сдвиг на экране уже не про этот исходник.
  watch(options.source, (source) => {
    if (pending && source !== pending.source) {
      pending.gesture?.restore();
      pending = null;
    }
  });

  onUnmounted(finish);

  return { isDragging, onPointerDown, onPointerMove, onPointerUp, onPointerCancel };
}
