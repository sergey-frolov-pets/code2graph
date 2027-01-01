import { onUnmounted, ref, watch, type Ref } from "vue";
import { PREVIEW_DOUBLE_TAP_MS } from "@/constants/preview-pan-zoom";
import {
  addEdgeHits,
  clearOverlay,
  dragEdge,
  dragEdgeLabel,
  dragFrame,
  dragNodes,
  markSelectedNodes,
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
  /** Протяжка по пустому месту рисует рамку. Без режима то же делает Shift. */
  frameMode: Ref<boolean>;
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
  isGroup?: boolean;
}

interface DragState {
  event: PointerEvent;
  /** `null` — пустое место: рамка или щелчок, который снимает выделение. */
  target: Target | null;
  isFrame: boolean;
  svg: SVGSVGElement;
  gesture: Gesture | null;
  started: boolean;
}

function readHandle(value: string): EdgeHandle {
  return value === "from" || value === "to" ? value : Number(value);
}

/**
 * Перетаскивание в превью GraphML по правилам PowerMapper: узлы с притяжкой,
 * изгибы, концы и подписи связей, выделение рамкой. Результат записывается в исходник.
 */
export function useGraphmlDrag(options: UseGraphmlDragOptions) {
  const isDragging = ref(false);
  let drag: DragState | null = null;
  /** Исходник, который мы отдали и чья картинка ещё не пришла. */
  let pending: { gesture: Gesture | null; source: string } | null = null;
  let selectedEdge: number | null = null;
  let selectedNodes: ReadonlySet<string> = new Set();
  /** Нажатие по пустому месту, которое отдали холсту. */
  let canvasPress: PointerEvent | null = null;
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

  function selectNodes(ids: Iterable<string>): void {
    selectedNodes = new Set(ids);
    const svg = findSvg();
    if (svg) {
      markSelectedNodes(svg, selectedNodes);
    }
    if (selectedNodes.size > 0 && selectedEdge !== null) {
      select(null);
    }
  }

  function clearSelection(): void {
    selectNodes([]);
    if (selectedEdge !== null) {
      select(null);
    }
  }

  function toggleNode(id: string): void {
    selectNodes(selectedNodes.has(id) ? [...selectedNodes].filter((item) => item !== id) : [...selectedNodes, id]);
  }

  function readTarget(element: Element): Target | null {
    const handle = element.closest<SVGElement>("[data-edge-handle]")?.dataset.edgeHandle;
    if (handle !== undefined && selectedEdge !== null) {
      return { edgeIndex: selectedEdge, handle: readHandle(handle) };
    }
    const node = element.closest<SVGElement>("[data-node-id]");
    if (node?.dataset.nodeId) {
      return { nodeId: node.dataset.nodeId, isGroup: node.matches(".graphml-group") };
    }
    const index = element.closest<SVGElement>("[data-edge-index]")?.dataset.edgeIndex;
    return index === undefined
      ? null
      : { edgeIndex: Number(index), isLabel: element.matches("rect, text, text *")
            && !element.closest("[data-edge-text=source], [data-edge-text=target]"),
        };
  }

  /** Рамку начинаем с пустого места, с фона группы и со связи, но не с того, что уже выбрано. */
  function startsFrame(event: PointerEvent, target: Target | null): boolean {
    if (!options.frameMode.value && !(event.shiftKey && event.pointerType === "mouse")) {
      return false;
    }
    if (!target) {
      return true;
    }
    return target.nodeId === undefined
      ? target.edgeIndex !== selectedEdge
      : Boolean(target.isGroup) && !selectedNodes.has(target.nodeId);
  }

  function createGesture({ event, target, isFrame, svg }: DragState): Gesture | null {
    const current = scene(svg);
    if (!current) {
      return null;
    }
    const start = toGraph(svg, { x: event.clientX, y: event.clientY });
    if (isFrame) {
      const before = event.shiftKey ? selectedNodes : new Set<string>();
      const initial = selectedNodes;
      return dragFrame(current, start, (ids) => selectNodes(ids ? [...before, ...ids] : initial));
    }
    if (target?.nodeId !== undefined) {
      if (!selectedNodes.has(target.nodeId)) {
        selectNodes([target.nodeId]);
      }
      return dragNodes(current, [...selectedNodes], start);
    }
    if (target?.edgeIndex === undefined) {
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

  function nodeIds(svg: SVGSVGElement): string {
    return [...svg.querySelectorAll<SVGElement>("[data-node-id]")].map((node) => node.dataset.nodeId).join("\n");
  }

  /** Держит диаграмму на месте, когда придёт следующая картинка. Другую диаграмму превью впишет заново. */
  function keepView(): void {
    const svg = findSvg();
    if (!svg) {
      return;
    }
    const before = toScreen(svg, { x: 0, y: 0 });
    const ids = nodeIds(svg);
    options.keepViewOnNextMarkup(() => {
      const next = findSvg();
      if (!next || nodeIds(next) !== ids) {
        return null;
      }
      const after = toScreen(next, { x: 0, y: 0 });
      return { x: before.x - after.x, y: before.y - after.y };
    });
  }

  /** Отдаёт новый исходник, а до его картинки оставляет на экране результат жеста. */
  function commit(source: string, gesture: Gesture | null): void {
    keepView();
    pending = { gesture, source };
    options.onSource(source);
  }

  function onTap({ event, target, svg }: DragState): void {
    if (!target) {
      clearSelection();
      return;
    }
    if (target.nodeId !== undefined) {
      if (options.frameMode.value || event.shiftKey || event.ctrlKey || event.metaKey) {
        toggleNode(target.nodeId);
        return;
      }
      selectNodes([target.nodeId]);
    } else if (target.edgeIndex !== undefined && target.edgeIndex !== selectedEdge) {
      selectNodes([]);
      select(target.edgeIndex);
    }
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
        commit(next, null);
      }
    }
  }

  function onPointerDown(event: PointerEvent): boolean {
    if (drag) {
      const first = drag.event;
      canvasPress = null;
      if (event.pointerId !== first.pointerId) {
        cancel();
        options.onPinch([first, event]);
      }
      return true;
    }
    if (canvasPress && canvasPress.pointerId !== event.pointerId) {
      canvasPress = null;
      return false;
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
    const isFrame = startsFrame(event, target);
    if (!svg || !viewport || (!target && !isFrame)) {
      canvasPress = event;
      return false;
    }
    if (!isFrame && target?.edgeIndex !== undefined && target.edgeIndex !== selectedEdge) {
      selectNodes([]);
      select(target.edgeIndex);
    }

    event.preventDefault();
    viewport.setPointerCapture(event.pointerId);
    window.addEventListener("keydown", onKeydown, true);
    drag = { event, target, isFrame, svg, gesture: null, started: false };
    return true;
  }

  function threshold({ event, target }: DragState): number {
    if (event.pointerType === "mouse") {
      return MOUSE_THRESHOLD_PX;
    }
    return target?.edgeIndex !== undefined ? TOUCH_EDGE_THRESHOLD_PX : TOUCH_NODE_THRESHOLD_PX;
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
    const press = canvasPress;
    canvasPress = null;
    if (press?.pointerId === event.pointerId
      && Math.hypot(event.clientX - press.clientX, event.clientY - press.clientY) < TOUCH_NODE_THRESHOLD_PX) {
      clearSelection();
    }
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
      if (!state.isFrame) {
        state.gesture?.restore();
      }
    } else {
      commit(next, state.gesture);
    }
    return true;
  }

  function onPointerCancel(event: PointerEvent): boolean {
    canvasPress = null;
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
        const ids = [...svg.querySelectorAll<SVGElement>("[data-node-id]")].map((node) => node.dataset.nodeId ?? "");
        selectNodes(ids.filter((id) => selectedNodes.has(id)));
      } else {
        clearSelection();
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

  return { isDragging, keepView, onPointerDown, onPointerMove, onPointerUp, onPointerCancel };
}
