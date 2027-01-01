/**
 * Строит сцену GraphML из отрисованной диаграммы PlantUML или Mermaid.
 * Сначала разбирает то, что движок пометил сам (сущности, группы, связи),
 * потом собирает остальное по геометрии: линии со стрелками становятся рёбрами,
 * фигуры с текстом — узлами.
 */
import {
  area,
  borderDistance,
  type Box,
  boxDistance,
  boxOf,
  center,
  containsBox,
  containsPoint,
  distance,
  flatten,
  formatSegments,
  type Point,
  pointHalfway,
  polylineDistance,
  type Segment,
  unionBoxes,
} from "@/services/conversion/trace/geometry";
import type { GraphmlScene, SceneEdge, SceneNode } from "@/services/conversion/trace/scene";
import {
  computedFill,
  labelBackground,
  type Primitive,
  type ShapePrimitive,
  type TextPrimitive,
  withSvgPrimitives,
} from "@/services/conversion/trace/svg-primitives";
import { type DiagramIR, uniqueDiagramId } from "@/services/conversion/diagram-ir";
import { normalizeLabel } from "@/services/conversion/parse/parse-utils";
import type {
  GraphmlArrowKind,
  GraphmlCurve,
  GraphmlVector,
  TextRun,
  VectorItem,
} from "@/services/graphml/graphml-visual";

const NODE_SELECTOR = [
  "g.entity", "g.participant-head", "g.participant-tail", "g.title", "g.caption", "g.header",
  "g.footer", "g.legend", "g.node", 'g[data-et="participant"]', 'g[data-et="note"]',
  'g[data-et="control-structure"]', "g.actor-man", "g.person-man", "g.architecture-service",
  "g.mindmap-node", "g.timeline-node", "g.taskWrapper",
].join(",");
const GROUP_SELECTOR = "g.cluster, g.statediagram-cluster";
const EDGE_PATH_SELECTOR =
  'path[data-edge="true"], .edgePaths path, path.relation, path.transition, path.flowchart-link, path.relationshipLine, [data-et="message"]';
const MAX_ITEMS = 1500;
const ATTACH = 9;
const ARROW_MAX = 24;
const TITLE_BAND = 30;
const NUMBER_RADIUS = 11;
const NUMBER_FILL = "#333333";

type Shape = ShapePrimitive;

interface Draft {
  node: SceneNode;
  /** Контур для привязки линий: у человечка это вся фигура с подписью. */
  box: Box;
  role: "entity" | "group" | "loose" | "text" | "lifeline";
  order: number;
  items: Primitive[];
}

interface Line {
  segments: Segment[];
  points: Point[];
  color: string;
  width: number;
  dash: string;
  start: GraphmlArrowKind;
  end: GraphmlArrowKind;
  order: number;
  el: Element;
  texts: TextPrimitive[];
  from?: string;
  to?: string;
  kind?: string;
}

function channels(color: string): number[] {
  return [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16) || 0);
}

function lowest(color: string): number {
  return color === "none" ? 0 : Math.min(...channels(color));
}

function darker(color: string): string {
  const scale = 198 / lowest(color);
  return `#${channels(color).map((c) => Math.round(c * scale).toString(16).padStart(2, "0")).join("")}`;
}

/** Точки вдоль ломаной через равные доли каждого отрезка. */
function samples(points: Point[]): Point[] {
  return points.slice(1).flatMap((to, index) => {
    const from = points[index]!;
    return Array.from({ length: 9 }, (_, step) => {
      const t = step / 8;
      return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
    });
  });
}

function isShape(item: Primitive): item is Shape {
  return item.kind === "shape";
}

function isText(item: Primitive): item is TextPrimitive {
  return item.kind === "text";
}

function border(dash: string): "dashed" | "dotted" | undefined {
  if (!dash) {
    return undefined;
  }
  return Number.parseFloat(dash) <= 2 ? "dotted" : "dashed";
}

function corners(segments: Segment[]): Point[] {
  const points = segments.flatMap((s) => (s.type === "M" || s.type === "L" ? [s.to] : []));
  const first = points[0];
  const last = points[points.length - 1];
  return first && last && points.length > 1 && distance(first, last) < 0.5
    ? points.slice(0, -1)
    : points;
}

// ——— Текст ———

interface LabelLayout {
  label: string;
  runs: TextRun[];
}

const LINE_GAP = 2;

/** Строки подписи по высоте, куски одной строки — через табуляцию. */
function layoutTexts(texts: TextPrimitive[], origin: Point): LabelLayout {
  const rows: TextPrimitive[][] = [];
  for (const text of [...texts].sort((a, b) => a.baseline - b.baseline || a.x - b.x)) {
    const row = rows[rows.length - 1];
    if (row?.[0] && Math.abs(row[0].baseline - text.baseline) < Math.min(text.size, row[0].size) * 0.4) {
      row.push(text);
    } else {
      rows.push([text]);
    }
  }
  const middle = rows.length > 0 ? center(unionBoxes(texts.map((text) => text.box))).x : 0;
  const centered = rows.every((row) => {
    const box = unionBoxes(row.map((text) => text.box));
    return Math.abs(center(box).x - middle) < LINE_GAP;
  });
  const runs: TextRun[] = [];
  const label = rows
    .map((row) => {
      row.sort((a, b) => a.x - b.x);
      return row
        .map((text) => {
          const middled = centered && row.length === 1 && !text.rotate;
          runs.push({
            x: (middled ? center(text.box).x : text.x) - origin.x,
            y: text.baseline - origin.y,
            size: text.size,
            anchor: middled ? "middle" : "start",
            style: text.style,
            color: text.color === "none" ? "#000000" : text.color,
            rotate: text.rotate,
          });
          return text.text;
        })
        .join("\t");
    })
    .join("\n");
  return { label, runs };
}

/** Несколько подписей у одной линии: соседние строки одного столбца — одна подпись. */
function textBlocks(texts: TextPrimitive[]): TextPrimitive[][] {
  const blocks: TextPrimitive[][] = [];
  for (const text of texts) {
    const near = blocks.find((block) =>
      block.some(
        (other) =>
          Math.abs(other.baseline - text.baseline) < Math.max(other.size, text.size) * 1.6 &&
          text.x < other.x + other.width + text.size * 0.6 &&
          other.x < text.x + text.width + text.size * 0.6,
      ),
    );
    if (near) {
      near.push(text);
    } else {
      blocks.push([text]);
    }
  }
  return blocks;
}

function blockText(block: TextPrimitive[]): string {
  return layoutTexts(block, { x: 0, y: 0 }).label.replace(/\t/g, " ");
}

// ——— Фигуры ———

function toVector(items: Primitive[], box: Box): GraphmlVector {
  const out: VectorItem[] = [];
  for (const item of items) {
    if (isShape(item)) {
      out.push({
        type: "path",
        fill: item.fillAlpha,
        stroke: item.strokeAlpha,
        width: item.strokeWidth,
        dash: item.dash,
        d: formatSegments(item.segments, box),
      });
    } else if (item.kind === "image") {
      out.push({
        type: "image",
        x: item.box.x - box.x,
        y: item.box.y - box.y,
        width: item.box.width,
        height: item.box.height,
        href: item.href,
      });
    } else {
      out.push({
        type: "text",
        x: item.x + item.width / 2 - box.x,
        y: item.baseline - box.y,
        size: item.size,
        color: item.color,
        style: item.style,
        text: item.text,
      });
    }
  }
  return { width: Math.max(1, box.width), height: Math.max(1, box.height), items: out };
}

function diamondLike(points: Point[], box: Box): boolean {
  const middle = center(box);
  return points.length === 4 && points.every(
    (p) =>
      (Math.abs(p.x - middle.x) < 1.5 && borderDistance(box, p) < 1.5) ||
      (Math.abs(p.y - middle.y) < 1.5 && borderDistance(box, p) < 1.5),
  );
}

function plainRect(shape: Shape): boolean {
  const rounded = shape.form === "rect" && shape.segments.some((s) => s.type === "C");
  if (rounded) {
    // Повёрнутый прямоугольник не дотягивается прямыми сторонами до рамки.
    const ends = shape.segments.flatMap((s) => (s.type === "Z" ? [] : [s.to]));
    return ends.every((p) => borderDistance(shape.box, p) < 0.5);
  }
  const points = corners(shape.segments);
  return (
    !shape.segments.some((s) => s.type === "C") &&
    points.length === 4 &&
    points.every((p) => {
      const { x, y, width, height } = shape.box;
      return (
        Math.min(Math.abs(p.x - x), Math.abs(p.x - x - width)) < 0.5 &&
        Math.min(Math.abs(p.y - y), Math.abs(p.y - y - height)) < 0.5
      );
    })
  );
}

function sameBox(a: Box, b: Box, pad: number): boolean {
  return containsBox(a, b, pad) && containsBox(b, a, pad);
}

/** Одиночная буква в кружке (значок класса) — часть рисунка, а не подписи. */
function isIconLetter(text: TextPrimitive, shapes: Shape[]): boolean {
  return (
    text.text.length === 1 &&
    shapes.some(
      (shape) =>
        shape.form === "ellipse" &&
        shape.box.width < 40 &&
        containsPoint(shape.box, center(text.box)) &&
        text.size > shape.box.width * 0.5,
    )
  );
}

/** Рамка без заливки, под которой окрашена только часть (шапка составного состояния). */
function hasPartFill(frame: Shape, shapes: Shape[]): boolean {
  const under = frame.fill === "none"
    ? shapes.filter((item) => item.order < frame.order && item.fill !== "none")
    : [];
  return under.length > 0 && under.reduce((sum, item) => sum + area(item.box), 0) < area(frame.box) * 0.9;
}

interface FigureOptions {
  id: string;
  group?: boolean;
  fallbackLabel?: string;
}

function figure(items: Primitive[], options: FigureOptions): SceneNode {
  const shapes = items.filter(isShape);
  const letters = new Set<Primitive>(
    items.filter(isText).filter((text) => isIconLetter(text, shapes)),
  );
  const texts = items.filter(isText).filter((text) => !letters.has(text));
  const graphics = items.filter((item) => !isText(item) || letters.has(item));
  const whole = unionBoxes((graphics.length > 0 ? graphics : items).map((item) => item.box));
  const everything = unionBoxes(items.map((item) => item.box));
  const frame = shapes
    .filter((shape) => shape.closed && sameBox(shape.box, whole, 2.5))
    .find((shape) => {
      const points = corners(shape.segments);
      return plainRect(shape) || shape.form === "ellipse" || diamondLike(points, shape.box);
    });

  // Полупрозрачная подложка без подписи: залитый узел скрыл бы сетку под ней.
  const seeThrough = frame && texts.length === 0 && frame.fillAlpha.length > 7;
  const box = frame ? frame.box : everything;
  const body = seeThrough || (frame && hasPartFill(frame, shapes)) ? undefined : frame;
  const { label, runs } = layoutTexts(texts, box);
  // Составные состояния PlantUML: сначала заливка частями, потом пустая рамка поверх.
  const underlay = body?.fill === "none"
    ? shapes.filter((item) => item.order < body.order && item.fill !== "none" && containsBox(box, item.box, 1))
    : [];
  const fills = new Set(underlay.map((item) => item.fill));
  const covered = fills.size === 1 &&
    underlay.reduce((sum, item) => sum + area(item.box), 0) > area(box) * 0.9;
  const fill = covered ? [...fills][0]! : (body?.fill ?? "none");
  const rest = graphics.filter((item) => item !== body && !(covered && underlay.includes(item as Shape)));
  const shape: SceneNode["shape"] = !body
    ? "none"
    : plainRect(body)
      ? "rectangle"
      : body.form === "ellipse"
        ? "ellipse"
        : "diamond";
  return {
    id: options.id,
    label,
    box: { ...box, width: Math.max(1, box.width), height: Math.max(1, box.height) },
    shape,
    isGroup: Boolean(options.group),
    fill,
    stroke: body?.stroke ?? "none",
    strokeWidth: body?.strokeWidth,
    border: body ? border(body.dash) : undefined,
    radius: body?.radius,
    vector: rest.length > 0 ? toVector(rest, box) : undefined,
    textLayout: runs,
  };
}

// ——— Линии и стрелки ———

const MARKER_KINDS: Array<[RegExp, GraphmlArrowKind]> = [
  [/cross/i, "cross"],
  [/lollipop/i, "circleHollow"],
  [/circle/i, "circle"],
  [/extension|realization|inherit/i, "triangle"],
  [/composition/i, "diamond"],
  [/aggregation/i, "diamondHollow"],
  [/only_?one/i, "one"],
  [/zero_?or_?one/i, "zeroOne"],
  [/one_?or_?more/i, "oneMany"],
  [/zero_?or_?more/i, "zeroMany"],
  [/sequencenumber/i, "none"],
  [/requirement.*contains/i, "circleHollow"],
  [/requirement/i, "open"],
  [/filled-?head/i, "open"],
];

function markerKind(name: string): GraphmlArrowKind {
  if (!name) {
    return "none";
  }
  return MARKER_KINDS.find(([pattern]) => pattern.test(name))?.[1] ?? "arrowSolid";
}

/** Вид наконечника PlantUML по набору фигур у конца линии. */
function headKind(shapes: Shape[]): GraphmlArrowKind {
  const circles = shapes.filter((shape) => shape.form === "ellipse");
  const solid = shapes.find((shape) => shape.closed && shape.form !== "ellipse");
  if (solid) {
    const points = corners(solid.segments);
    if (points.length === 3) {
      return solid.fill === "none" || solid.fill === "#ffffff" ? "triangle" : "arrowSolid";
    }
    if (points.length === 4) {
      // Ромб выпуклый, стрелка PlantUML вогнутая.
      const turn = (i: number): number => {
        const a = points[i]!;
        const b = points[(i + 1) % 4]!;
        const c = points[(i + 2) % 4]!;
        return Math.sign((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x));
      };
      const convex = new Set([0, 1, 2, 3].map(turn)).size === 1;
      return !convex ? "arrow" : solid.fill === "none" || solid.fill === "#ffffff" ? "diamondHollow" : "diamond";
    }
    return "arrow";
  }
  const lines = shapes.filter((shape) => !shape.closed);
  if (lines.length === 0) {
    return circles.length > 0 ? (circles[0]!.fill === "none" ? "circleHollow" : "circle") : "none";
  }
  // «Воронья лапка»: три луча из одной точки.
  const starts = lines.flatMap((line) => [line.points[0]!, line.points[line.points.length - 1]!]);
  const fork = starts.some((p) => starts.filter((q) => distance(p, q) < 0.6).length >= 3);
  if (circles.length > 0) {
    return fork ? "zeroMany" : "zeroOne";
  }
  if (fork) {
    return lines.length > 3 ? "oneMany" : "many";
  }
  const [a, b] = lines;
  if (a && b && lines.length === 2) {
    const touching = [a.points[0]!, a.points[a.points.length - 1]!].some((p) =>
      [b.points[0]!, b.points[b.points.length - 1]!].some((q) => distance(p, q) < 0.6),
    );
    return touching ? "open" : "cross";
  }
  if (lines.length === 1) {
    return lines[0]!.points.length === 3 ? "open" : "none";
  }
  return "one";
}

function reverse(segments: Segment[]): Segment[] {
  const drawn = segments.filter((s): s is Exclude<Segment, { type: "Z" }> => s.type !== "Z");
  const out: Segment[] = [];
  for (let i = drawn.length - 1; i >= 0; i -= 1) {
    const segment = drawn[i]!;
    if (i === drawn.length - 1) {
      out.push({ type: "M", to: segment.to });
    }
    const previous = drawn[i - 1];
    if (previous) {
      out.push(
        segment.type === "C"
          ? { type: "C", c1: segment.c2, c2: segment.c1, to: previous.to, corner: segment.corner }
          : { type: "L", to: previous.to },
      );
    }
  }
  return out;
}

function flip(line: Line): Line {
  const segments = reverse(line.segments);
  return {
    ...line,
    segments,
    points: [...line.points].reverse(),
    start: line.end,
    end: line.start,
    from: line.to,
    to: line.from,
  };
}

/** Опорные точки: ломаная, ломаная со скруглениями или цепочка кубических кривых. */
function controlPoints(segments: Segment[]): { points: Point[]; curve?: GraphmlCurve } {
  const drawn = segments.filter((s): s is Exclude<Segment, { type: "Z" }> => s.type !== "Z");
  const curves = drawn.filter((s) => s.type === "C");
  if (curves.length === 0) {
    return { points: simplify(drawn.map((s) => s.to)) };
  }
  if (curves.every((s) => s.type === "C" && s.corner && drawn.some((d) => d.type === "L"))) {
    const points: Point[] = [];
    drawn.forEach((s, index) => {
      if (s.type === "C") {
        points.pop();
        points.push(s.corner!);
      } else if (drawn[index + 1]?.type !== "C" || index === 0) {
        points.push(s.to);
      } else {
        points.push(s.to);
      }
    });
    const first = drawn[0]!.to;
    const last = drawn[drawn.length - 1]!.to;
    return { points: simplify([first, ...points.slice(distance(points[0]!, first) < 0.1 ? 1 : 0), last]), curve: "rounded" };
  }
  const points: Point[] = [];
  let at: Point | undefined;
  for (const s of drawn) {
    if (!at) {
      points.push(s.to);
    } else if (s.type === "C") {
      points.push(s.c1, s.c2, s.to);
    } else if (distance(at, s.to) > 0.01) {
      const from = at;
      const mix = (t: number): Point => ({ x: from.x + (s.to.x - from.x) * t, y: from.y + (s.to.y - from.y) * t });
      points.push(mix(1 / 3), mix(2 / 3), s.to);
    }
    at = s.to;
  }
  return { points, curve: "bezier" };
}

/** Убирает совпадающие точки и точки на прямой. */
function simplify(points: Point[]): Point[] {
  const out: Point[] = [];
  for (const point of points) {
    const last = out[out.length - 1];
    if (last && distance(last, point) < 0.3) {
      continue;
    }
    const before = out[out.length - 2];
    if (last && before && polylineDistance([before, point], last) < 0.15) {
      out.pop();
    }
    out.push(point);
  }
  const end = points[points.length - 1];
  if (out.length === 1 && end) {
    out.push(end);
  }
  return out;
}

function lineFrom(shape: Shape): Line {
  return {
    segments: shape.segments,
    points: shape.points,
    color: shape.stroke === "none" ? (shape.fill === "none" ? "#333333" : shape.fill) : shape.stroke,
    width: shape.strokeWidth || 1,
    dash: shape.dash,
    start: markerKind(shape.markerStart),
    end: markerKind(shape.markerEnd),
    order: shape.order,
    el: shape.el,
    texts: [],
  };
}

function moveEnd(line: Line, end: "first" | "last", to: Point): void {
  const drawn = line.segments;
  const index = end === "first" ? 0 : drawn.length - 1;
  const segment = drawn[index];
  if (segment && segment.type !== "Z") {
    line.segments = drawn.map((s, i) => (i === index ? { ...segment, to } : s));
    line.points = end === "first" ? [to, ...line.points.slice(1)] : [...line.points.slice(0, -1), to];
  }
}

// ——— Сборка ———

function cleanDomId(id: string): string {
  return id
    .replace(/^mermaid-[\w]*?-?\d+-/, "")
    .replace(/^(?:flowchart|state|classId|entity|stateDiagram|requirement|node)-/, "")
    .replace(/-\d+$/, "");
}

class Tracer {
  private readonly used = new Set<Primitive>();
  private readonly ids = new Set<string>();
  private readonly drafts: Draft[] = [];
  private readonly lines: Line[] = [];
  private readonly domIds = new Map<string, string>();
  private readonly byElement = new Map<Element, Primitive[]>();
  private title: string | undefined;
  private readonly sequence: boolean;

  constructor(
    private readonly root: SVGSVGElement,
    private readonly items: Primitive[],
    private readonly ir: DiagramIR | undefined,
    /** У графиков линии без стрелок — сетка и ряды, а не связи. */
    private readonly connected: boolean,
  ) {
    this.sequence = Boolean(
      root.querySelector('.participant-lifeline, line.actor-line, [data-et="life-line"]'),
    );
  }

  run(): GraphmlScene {
    this.dropInvisible();
    this.claimGroups();
    this.claimNodes();
    this.claimLifelines();
    this.claimNumbers();
    this.claimPlantUmlLinks();
    this.claimMarkedPaths();
    this.claimLoose();
    return this.finish();
  }

  /** На тёмном листе подписи в основном светлые. */
  private isDarkSheet(): boolean {
    const texts = this.items.filter(isText);
    const dark = texts.filter((text) => text.color !== "none" && lowest(text.color) < 128).length;
    return dark * 2 < texts.length;
  }

  /** Белое на белом листе не видно: такие обводки не переносим, светлые линии притемняем. */
  private dropInvisible(): void {
    if (this.isDarkSheet()) {
      return;
    }
    const filled: Shape[] = [];
    for (const item of this.items) {
      if (!isShape(item)) {
        continue;
      }
      if (item.fill !== "none") {
        filled.push(item);
      } else if (item.stroke !== "none" && lowest(item.stroke) > 200) {
        const covered = item.points.every((p) => filled.some((shape) => containsPoint(shape.box, p)));
        if (!covered && lowest(item.stroke) > 250) {
          this.used.add(item);
        } else if (!covered) {
          item.stroke = darker(item.stroke);
        }
      }
    }
  }

  private inside(el: Element): Primitive[] {
    const cached = this.byElement.get(el);
    if (cached) {
      return cached;
    }
    const found = this.items.filter((item) => el === item.el || el.contains(item.el));
    this.byElement.set(el, found);
    return found;
  }

  private free(el: Element): Primitive[] {
    return this.inside(el).filter((item) => !this.used.has(item));
  }

  private claim(items: readonly Primitive[]): void {
    items.forEach((item) => this.used.add(item));
  }

  private nameFor(el: Element | undefined, label: string, fallback: string): string {
    const qualified = el?.getAttribute("data-qualified-name")?.split(".").pop() ?? "";
    const dataId = el?.getAttribute("data-id") ?? "";
    const mermaid = el?.id ? cleanDomId(el.id) : "";
    const known = this.ir?.nodes.find(
      (node) => normalizeLabel(node.label) === normalizeLabel(label.split(/[\n\t]/)[0] ?? ""),
    )?.id;
    const candidates = [
      /^[\w$-]+$/.test(qualified) && !/^GMN\d+$/.test(qualified) ? qualified : "",
      el?.classList.contains("node") ? mermaid : "",
      dataId,
      known ?? "",
      label.split(/[\n\t]/)[0] ?? "",
      fallback,
    ];
    return uniqueDiagramId(candidates.find((value) => value.trim()) ?? fallback, this.ids);
  }

  private addDraft(
    items: Primitive[],
    role: Draft["role"],
    el: Element | undefined,
    fallback: string,
    group = false,
  ): Draft | undefined {
    if (items.length === 0) {
      return undefined;
    }
    const node = figure(items, { id: "", group });
    node.id = this.nameFor(el, node.label, fallback);
    const draft: Draft = { node, box: node.box, role, order: items[0]!.order, items };
    this.claim(items);
    this.drafts.push(draft);
    return draft;
  }

  private claimGroups(): void {
    for (const el of Array.from(this.root.querySelectorAll(GROUP_SELECTOR))) {
      const items = this.free(el).filter(
        (item) => item.el.closest(`${GROUP_SELECTOR},${NODE_SELECTOR}`) === el,
      );
      const draft = this.addDraft(items, "group", el, "group", true);
      if (draft) {
        draft.node.kind = "group";
        if (el.id) {
          this.domIds.set(el.id, draft.node.id);
        }
      }
    }
  }

  private claimNodes(): void {
    for (const el of Array.from(this.root.querySelectorAll(NODE_SELECTOR))) {
      const names = el.classList;
      const outer = el.parentElement?.closest(NODE_SELECTOR);
      const composite = names.contains("entity");
      if (outer && !(composite && outer.classList.contains("entity"))) {
        continue;
      }
      // Составное состояние PlantUML — сущность, внутри которой лежат другие.
      const holds = composite && Boolean(el.querySelector("g.entity"));
      const items = this.free(el).filter(
        (item) =>
          !composite ||
          (item.el.closest(NODE_SELECTOR) === el && !item.el.closest("g.link, g.cluster g.link")),
      );
      const qualified = el.getAttribute("data-qualified-name") ?? "";
      if (/^GMN\d+$/.test(qualified) && this.claimNote(items)) {
        continue;
      }
      const role = names.contains("title") ? "text" : holds ? "group" : "entity";
      const draft = this.addDraft(items, role, el, "node", holds);
      if (!draft) {
        continue;
      }
      if (el.id) {
        this.domIds.set(el.id, draft.node.id);
      }
      const uid = el.getAttribute("data-entity-uid");
      if (uid && names.contains("participant-head")) {
        this.domIds.set(uid, draft.node.id);
      } else if (uid) {
        this.domIds.set(`${uid}-tail`, draft.node.id);
      }
      if (names.contains("title")) {
        this.title = draft.node.label;
        draft.node.kind = "title";
      }
      if (el.getAttribute("data-et") === "control-structure") {
        draft.node.kind = "fragment";
        draft.role = "lifeline";
        draft.order = Math.max(...items.map((item) => item.order));
      }
      if (names.contains("legend") || names.contains("header") || names.contains("footer") || names.contains("caption")) {
        draft.role = "text";
      }
    }
  }

  /** Заметка PlantUML с «хвостиком»: хвостик превращаем в связь с узлом. */
  private claimNote(items: Primitive[]): boolean {
    const body = items.find((item): item is Shape => isShape(item) && item.closed);
    const texts = items.filter(isText);
    if (!body || texts.length === 0) {
      return false;
    }
    const textBox = unionBoxes(texts.map((text) => text.box));
    const points = corners(body.segments);
    // Поля заметки PlantUML: 6 px слева, 5 сверху и снизу, справа место под уголок.
    const near = points.filter(
      (p) =>
        p.x > textBox.x - 8 && p.x < textBox.x + textBox.width + 22 &&
        p.y > textBox.y - 10 && p.y < textBox.y + textBox.height + 10,
    );
    const frame = boxOf(near);
    const tip = points
      .filter((p) => boxDistance(frame, p) > 2)
      .sort((a, b) => boxDistance(frame, b) - boxDistance(frame, a))[0];
    const draft = this.addDraft(items, "entity", undefined, "note");
    if (!draft) {
      return false;
    }
    const { label, runs } = layoutTexts(texts, tip ? frame : body.box);
    draft.node = {
      ...draft.node,
      label,
      textLayout: runs,
      shape: "note",
      box: tip ? frame : body.box,
      fill: body.fill,
      stroke: body.stroke,
      strokeWidth: body.strokeWidth,
      vector: undefined,
      kind: "note",
    };
    draft.box = draft.node.box;
    if (tip) {
      const box = draft.box;
      const start = {
        x: Math.max(box.x, Math.min(box.x + box.width, tip.x)),
        y: Math.max(box.y, Math.min(box.y + box.height, tip.y)),
      };
      const segments: Segment[] = [{ type: "M", to: start }, { type: "L", to: tip }];
      this.lines.push({
        segments,
        points: flatten(segments),
        color: body.stroke === "none" ? "#181818" : body.stroke,
        width: body.strokeWidth,
        dash: "4 4",
        start: "none",
        end: "none",
        order: body.order,
        el: body.el,
        texts: [],
        from: draft.node.id,
        kind: "note",
      });
    }
    return true;
  }

  private claimLifelines(): void {
    for (const el of Array.from(
      this.root.querySelectorAll('.participant-lifeline, line.actor-line, [data-et="life-line"]'),
    )) {
      const shape = this.free(el).filter(isShape).find((item) => !item.closed);
      if (!shape) {
        continue;
      }
      this.claim([shape]);
      const name = el.getAttribute("data-entity-uid") ?? el.getAttribute("name") ?? el.getAttribute("data-id") ?? "";
      const line = lineFrom(shape);
      const top = line.points[0]!;
      const bottom = line.points[line.points.length - 1]!;
      const at = (p: Point): Draft | undefined =>
        this.drafts
          .filter((d) => d.role === "entity" && Math.abs(center(d.box).x - p.x) < 12)
          .sort((a, b) => boxDistance(a.box, p) - boxDistance(b.box, p))[0];
      const head = this.domIds.get(name) ?? at(top)?.node.id;
      // Нижние плашки Mermaid ничем не помечены: собираем их здесь.
      if (!this.domIds.get(`${name}-tail`)) {
        const plate = this.items.find(
          (item): item is Shape =>
            isShape(item) && !this.used.has(item) && item.closed &&
            Math.abs(center(item.box).x - bottom.x) < 3 && Math.abs(item.box.y - bottom.y) < 20,
        );
        const host = plate?.el.parentElement;
        if (plate && host) {
          const tail = this.addDraft(
            this.free(host).filter((item) => containsPoint(plate.box, center(item.box), 30)),
            "entity",
            undefined,
            `${name}_end`,
          );
          if (tail) {
            this.domIds.set(`${name}-tail`, tail.node.id);
          }
        }
      }
      const tail = this.domIds.get(`${name}-tail`) ?? at(bottom)?.node.id;
      if (head) {
        line.from = head;
        line.to = tail && tail !== head ? tail : undefined;
        line.kind = "lifeline";
        this.lines.push(line);
      }
    }
  }

  /** Номер сообщения Mermaid: цифра и кружок, который нарисован маркером линии нулевой длины. */
  private claimNumbers(): void {
    const disc = computedFill(this.root.querySelector('marker[id$="sequencenumber"] circle'));
    for (const el of Array.from(this.root.querySelectorAll("text.sequenceNumber"))) {
      const items = this.free(el).filter(isText);
      const draft = this.addDraft(items, "lifeline", undefined, "number");
      const text = items[0];
      if (!draft || !text) {
        continue;
      }
      const at = center(text.box);
      const mark = this.items.find(
        (item): item is Shape =>
          isShape(item) && /sequencenumber/i.test(item.markerStart) &&
          distance(item.points[0]!, at) < NUMBER_RADIUS,
      );
      if (mark) {
        this.claim([mark]);
      }
      const spot = mark?.points[0] ?? at;
      const box = {
        x: spot.x - NUMBER_RADIUS,
        y: spot.y - NUMBER_RADIUS,
        width: NUMBER_RADIUS * 2,
        height: NUMBER_RADIUS * 2,
      };
      draft.node = {
        ...draft.node,
        box,
        shape: "ellipse",
        fill: disc === "none" ? NUMBER_FILL : disc,
        kind: "number",
        textLayout: layoutTexts(items, box).runs,
      };
      draft.box = box;
    }
  }

  private claimPlantUmlLinks(): void {
    for (const el of Array.from(this.root.querySelectorAll("g.link"))) {
      const items = this.free(el);
      const shapes = items.filter(isShape);
      const path = shapes
        .filter((shape) => shape.form === "path" && !shape.closed)
        .sort((a, b) => b.box.width + b.box.height - a.box.width - a.box.height)[0];
      if (!path) {
        continue;
      }
      let line = lineFrom(path);
      line.start = "none";
      line.end = "none";
      const first = line.points[0]!;
      const last = line.points[line.points.length - 1]!;
      const heads = { first: [] as Shape[], last: [] as Shape[] };
      const leftover: Primitive[] = [];
      for (const shape of shapes) {
        if (shape === path) {
          continue;
        }
        const size = Math.max(shape.box.width, shape.box.height);
        const toFirst = boxDistance(shape.box, first);
        const toLast = boxDistance(shape.box, last);
        if (size <= ARROW_MAX && Math.min(toFirst, toLast) < ARROW_MAX) {
          (toFirst <= toLast ? heads.first : heads.last).push(shape);
        } else {
          leftover.push(shape);
        }
      }
      for (const end of ["first", "last"] as const) {
        const group = heads[end];
        if (group.length === 0) {
          continue;
        }
        const at = end === "first" ? first : last;
        const inner = end === "first" ? line.points[Math.min(2, line.points.length - 1)]! : line.points[Math.max(0, line.points.length - 3)]!;
        const tip = group
          .flatMap((shape) => shape.points)
          .filter((p) => distance(p, inner) > distance(at, inner) - 0.5)
          .sort((a, b) => distance(b, inner) - distance(a, inner))[0];
        if (end === "first") {
          line.start = headKind(group);
        } else {
          line.end = headKind(group);
        }
        // Лучи «лапки» расходятся в стороны: конец линии — их середина.
        const kind = end === "first" ? line.start : line.end;
        if (tip && !/^(?:many|oneMany|zeroMany|one|zeroOne|cross)$/.test(kind)) {
          moveEnd(line, end, tip);
        } else if (tip) {
          const length = Math.max(0, distance(tip, inner) - distance(at, inner) - 1);
          const reach = distance(at, inner) || 1;
          moveEnd(line, end, {
            x: at.x + ((at.x - inner.x) / reach) * length,
            y: at.y + ((at.y - inner.y) / reach) * length,
          });
        }
      }
      line.texts = items.filter(isText);
      const one = this.domIds.get(el.getAttribute("data-entity-1") ?? "");
      const two = this.domIds.get(el.getAttribute("data-entity-2") ?? "");
      line.from = one;
      line.to = two;
      const oneBox = this.drafts.find((d) => d.node.id === one)?.box;
      const twoBox = this.drafts.find((d) => d.node.id === two)?.box;
      if (oneBox && twoBox) {
        const start = line.points[0]!;
        const end = line.points[line.points.length - 1]!;
        const straight = boxDistance(oneBox, start) + boxDistance(twoBox, end);
        const crossed = boxDistance(oneBox, end) + boxDistance(twoBox, start);
        if (crossed < straight - 0.5) {
          line = { ...flip({ ...line, from: two, to: one }) };
        }
      }
      line.kind = el.getAttribute("data-link-type") ?? undefined;
      this.claim([path, ...heads.first, ...heads.last, ...line.texts]);
      this.lines.push(line);
      if (leftover.length > 0) {
        this.addDraft(leftover, "text", undefined, "mark");
      }
    }
  }

  private claimMarkedPaths(): void {
    const byDataId = new Map<string, Line>();
    for (const el of Array.from(this.root.querySelectorAll(EDGE_PATH_SELECTOR))) {
      const shape = this.free(el).find(isShape);
      if (!shape || shape.closed) {
        continue;
      }
      this.claim([shape]);
      const line = lineFrom(shape);
      this.restoreEnds(line, el.getAttribute("data-points"));
      const from = el.getAttribute("data-from");
      const to = el.getAttribute("data-to");
      if (from && to) {
        line.from = this.participant(from);
        line.to = this.participant(to);
        line.kind = "message";
      }
      const dataId = el.getAttribute("data-id");
      if (dataId) {
        byDataId.set(dataId, line);
      }
      this.lines.push(line);
    }

    for (const el of Array.from(this.root.querySelectorAll("g.edgeLabel, g.edgeTerminals"))) {
      const texts = this.free(el).filter(isText);
      const items = this.free(el);
      if (texts.length === 0) {
        this.claim(items);
        continue;
      }
      const id = el.querySelector("[data-id]")?.getAttribute("data-id") ?? "";
      const at = center(unionBoxes(texts.map((text) => text.box)));
      const line = byDataId.get(id) ?? this.nearestLine(at, this.lines, 60);
      if (line) {
        line.texts.push(...texts);
        this.claim(items);
      }
    }
  }

  private participant(name: string): string | undefined {
    const el = Array.from(this.root.querySelectorAll('[data-et="participant"]')).find(
      (item) => item.getAttribute("data-id") === name,
    );
    const items = el ? this.inside(el) : [];
    return this.drafts.find((draft) => items.some((item) => draft.items.includes(item)))?.node.id;
  }

  /** Mermaid укорачивает линию под наконечник; настоящие концы лежат в data-points. */
  private restoreEnds(line: Line, raw: string | null): void {
    const first = line.points[0]!;
    const last = line.points[line.points.length - 1]!;
    const shiftTo = (point: Point, end: "first" | "last"): void => {
      if (distance(point, end === "first" ? first : last) < ARROW_MAX) {
        moveEnd(line, end, point);
      }
    };
    if (raw) {
      try {
        const points = JSON.parse(atob(raw)) as Point[];
        const a = points[0];
        const b = points[points.length - 1];
        // Точки записаны в координатах слоя: сдвиг слоя узнаём по исходному началу пути.
        const own = line.el.getAttribute("d");
        const numbers = (own?.match(/-?\d+(?:\.\d+)?/g) ?? []).slice(0, 2).map(Number);
        const dx = first.x - (numbers[0] ?? first.x);
        const dy = first.y - (numbers[1] ?? first.y);
        if (a && b) {
          shiftTo({ x: a.x + dx, y: a.y + dy }, "first");
          shiftTo({ x: b.x + dx, y: b.y + dy }, "last");
        }
      } catch {
        // Без data-points остаётся видимая линия.
      }
    }
  }

  private nearestLine(at: Point, lines: Line[], limit: number): Line | undefined {
    let best: Line | undefined;
    let bestDistance = limit;
    for (const line of lines) {
      const d = polylineDistance(line.points, at);
      if (d < bestDistance) {
        best = line;
        bestDistance = d;
      }
    }
    return best;
  }

  private isArrowHead(shape: Shape): boolean {
    if (!shape.closed || shape.form === "rect" || shape.fill === "none") {
      return false;
    }
    const size = Math.max(shape.box.width, shape.box.height);
    const points = corners(shape.segments);
    return size <= 16 && points.length >= 3 && points.length <= 5 &&
      !shape.segments.some((s) => s.type === "C");
  }

  private claimLoose(): void {
    const free = this.items.filter((item) => !this.used.has(item));
    const shapes = free.filter(isShape);
    const heads = shapes.filter((shape) => this.isArrowHead(shape));
    const open = shapes.filter((shape) => !shape.closed && !heads.includes(shape));
    const closed = shapes.filter((shape) => shape.closed && !heads.includes(shape));
    const images = free.filter((item) => item.kind === "image");
    const texts = new Set(free.filter(isText));

    const connectors = this.chain(open, heads);
    const figures = this.looseFigures(closed, images, texts);
    const decor: Shape[] = [];
    for (const line of connectors.lines) {
      const arrow = line.start !== "none" || line.end !== "none";
      const a = this.attach(line.points[0]!, figures);
      const b = this.attach(line.points[line.points.length - 1]!, figures);
      const inFrame = !arrow && figures.some((draft) => this.isGridLine(draft.box, line));
      if (arrow || (this.connected && a && b && a !== b && !inFrame)) {
        this.lines.push(line);
      } else {
        decor.push(...(connectors.parts.get(line) ?? []));
      }
    }
    const orphanHeads = heads.filter((head) => !this.used.has(head));
    this.looseTexts(texts, figures);
    this.decoration([...decor, ...orphanHeads]);
  }

  /** Линия таблицы: лежит внутри рамки и упирается в её край. */
  private isGridLine(frame: Box, line: Line): boolean {
    const ends = [line.points[0]!, line.points[line.points.length - 1]!];
    return (containsBox(frame, boxOf(line.points), 1.5) &&
      ends.some((p) => borderDistance(frame, p) < 1.5)) ||
      borderDistance(frame, pointHalfway(line.points)) < 1;
  }

  /** Склеивает соседние отрезки в ломаную и находит наконечники у её концов. */
  private chain(open: Shape[], heads: Shape[]): { lines: Line[]; parts: Map<Line, Shape[]> } {
    const lines: Line[] = [];
    const parts = new Map<Line, Shape[]>();
    const touchesHead = (p: Point): boolean =>
      heads.some((head) => boxDistance(head.box, p) < 1.5);
    for (const shape of open) {
      const line = lineFrom(shape);
      const previous = lines[lines.length - 1];
      const first = line.points[0]!;
      const last = previous?.points[previous.points.length - 1];
      const joins =
        previous && last && previous.color === line.color && previous.width === line.width &&
        previous.dash === line.dash && previous.end === "none" && line.start === "none" &&
        shape.form === "line" && distance(last, first) < 0.6 && !touchesHead(last);
      if (joins) {
        previous.segments = [...previous.segments, ...line.segments.slice(1)];
        previous.points = [...previous.points, ...line.points.slice(1)];
        previous.end = line.end;
        parts.get(previous)!.push(shape);
      } else {
        lines.push(line);
        parts.set(line, [shape]);
      }
    }
    for (const head of heads) {
      let best: { line: Line; end: "first" | "last"; d: number } | undefined;
      for (const line of lines) {
        for (const end of ["first", "last"] as const) {
          const p = end === "first" ? line.points[0]! : line.points[line.points.length - 1]!;
          const d = boxDistance(head.box, p);
          if (d < 3 && (!best || d < best.d)) {
            best = { line, end, d };
          }
        }
      }
      if (!best) {
        continue;
      }
      const { line, end } = best;
      const inner = end === "first" ? line.points[1]! : line.points[line.points.length - 2]!;
      const at = end === "first" ? line.points[0]! : line.points[line.points.length - 1]!;
      const tip = corners(head.segments).sort((a, b) => distance(b, inner) - distance(a, inner))[0]!;
      if (distance(tip, inner) > distance(at, inner)) {
        moveEnd(line, end, tip);
      }
      if (end === "first") {
        line.start = headKind([head]);
      } else {
        line.end = headKind([head]);
      }
      this.used.add(head);
    }
    return { lines, parts };
  }

  private looseFigures(
    closed: Shape[],
    images: Primitive[],
    texts: Set<TextPrimitive>,
  ): Draft[] {
    const made: Draft[] = [];
    // Совпадающие и вложенные мелкие фигуры (двойной круг, крышка цилиндра) — один узел.
    const clusters: Shape[][] = [];
    for (const shape of closed) {
      const host = clusters.find((cluster) => {
        const box = unionBoxes(cluster.map((item) => item.box));
        const near = Math.abs((cluster[cluster.length - 1]?.order ?? 0) - shape.order) <= 3;
        const concentric = distance(center(box), center(shape.box)) < 1.5 &&
          (sameBox(box, shape.box, 8) || (shape.form === "ellipse" && box.width < 40));
        return near && concentric;
      });
      if (host) {
        host.push(shape);
      } else {
        clusters.push([shape]);
      }
    }
    for (const cluster of clusters) {
      this.claim(cluster);
      const node = figure(cluster, { id: "" });
      made.push({ node, box: node.box, role: "loose", order: cluster[0]!.order, items: [...cluster] });
    }
    for (const image of images) {
      const host = made
        .filter((draft) => containsPoint(draft.box, center(image.box)))
        .sort((a, b) => area(a.box) - area(b.box))[0];
      this.claim([image]);
      if (host && area(host.box) < area(image.box) * 30) {
        host.items.push(image);
      } else {
        const node = figure([image], { id: "" });
        made.push({ node, box: node.box, role: "loose", order: image.order, items: [image] });
      }
    }

    const holdsOthers = (draft: Draft): boolean =>
      [...made, ...this.drafts].some(
        (other) =>
          other !== draft && other.role !== "text" && other.role !== "lifeline" &&
          area(other.box) > 30 && area(other.box) < area(draft.box) * 0.9 &&
          containsBox(draft.box, other.box),
      );
    for (const text of texts) {
      const at = center(text.box);
      const host = made
        .filter(
          (draft) =>
            containsPoint(draft.box, at) &&
            text.box.width <= draft.box.width + 8 &&
            draft.box.height > text.size * 0.6,
        )
        .sort((a, b) => area(a.box) - area(b.box))[0];
      if (!host) {
        continue;
      }
      const container = holdsOthers(host);
      if (container && text.box.y > host.box.y + TITLE_BAND) {
        continue;
      }
      if (container && this.nearestLine(at, this.lines, 10)) {
        continue;
      }
      // Поверх хозяина уже легла другая фигура: вместе с ним подпись ушла бы под неё.
      const buried = container && made.some(
        (draft) =>
          draft !== host && draft.order > host.order && draft.order < text.order &&
          draft.box.x < text.box.x + text.box.width && draft.box.x + draft.box.width > text.box.x &&
          draft.box.y < text.box.y + text.box.height && draft.box.y + draft.box.height > text.box.y,
      );
      if (buried) {
        continue;
      }
      host.items.push(text);
      texts.delete(text);
      this.claim([text]);
    }

    this.mergeTabs(made);
    for (const draft of made) {
      const ordered = [...draft.items].sort((a, b) => a.order - b.order);
      const node = figure(ordered, { id: "" });
      draft.node = { ...node, id: this.nameFor(undefined, node.label, node.label ? "node" : "shape") };
      draft.box = draft.node.box;
      const container = holdsOthers(draft);
      const hollow = draft.node.fill === "none" && draft.node.shape === "rectangle";
      if (hollow && this.sequence) {
        // Рамка alt/loop пустая: рисуем поверх линий, чтобы ярлык остался виден.
        draft.node.kind = "fragment";
        draft.role = "lifeline";
        draft.order = Math.max(...draft.items.map((item) => item.order));
      } else if (container) {
        draft.node.back = true;
        if (container && !this.sequence && draft.node.shape === "rectangle") {
          draft.node.isGroup = true;
          draft.role = "group";
        } else {
          draft.role = "lifeline";
        }
      }
      if (this.sequence && !hollow && !draft.node.label && draft.box.width > 16 && draft.box.height > 20) {
        // Подсветка «rect» Mermaid: сообщения идут поверх неё.
        draft.node.back = true;
        draft.role = "lifeline";
      }
      if (this.sequence && !draft.node.label && draft.node.shape === "rectangle" && draft.box.width <= 16) {
        draft.node.kind = "activation";
        draft.role = "lifeline";
      }
      this.drafts.push(draft);
    }
    return made;
  }

  /** Ярлык фрагмента PlantUML («alt», «loop») сидит в левом верхнем углу рамки: это один узел. */
  private mergeTabs(made: Draft[]): void {
    for (const tab of [...made]) {
      const frame = made.find(
        (draft) =>
          draft !== tab &&
          area(draft.box) > area(tab.box) * 2 &&
          draft.node.fill === "none" &&
          Math.abs(draft.box.x - tab.box.x) < 2.5 &&
          Math.abs(draft.box.y - tab.box.y) < 2.5 &&
          tab.box.height < 32,
      );
      if (frame && tab.items.some(isText)) {
        frame.items.push(...tab.items);
        made.splice(made.indexOf(tab), 1);
      }
    }
  }

  private looseTexts(texts: Set<TextPrimitive>, figures: Draft[]): void {
    const pending = [...texts];
    const turned = pending.filter((text) => text.rotate).map((text) => [text]);
    const blocks = [...textBlocks(pending.filter((text) => !text.rotate)), ...turned];
    for (const block of blocks) {
      const box = unionBoxes(block.map((text) => text.box));
      const at = center(box);
      const line = block[0]?.rotate ? undefined : this.labelLine(box, at);
      if (line) {
        line.texts.push(...block);
        this.claim(block);
        continue;
      }
      // Подпись под или над фигурой без собственного текста (участник, значок).
      const neighbour = figures.find(
        (draft) =>
          !draft.node.label && !draft.node.isGroup && draft.role === "loose" &&
          Math.abs(center(draft.box).x - at.x) < 6 &&
          boxDistance(draft.box, { x: center(draft.box).x, y: at.y }) < 16,
      );
      if (neighbour) {
        neighbour.items.push(...block);
        this.claim(block);
        const id = neighbour.node.id;
        neighbour.node = { ...figure(neighbour.items, { id }), back: neighbour.node.back };
        neighbour.box = neighbour.node.box;
        neighbour.order = Math.max(...block.map((text) => text.order));
        continue;
      }
      const draft = this.addDraft(block, "text", undefined, "text");
      if (draft) {
        draft.node.kind = "text";
      }
    }
  }

  private labelLine(box: Box, at: Point): Line | undefined {
    if (!this.connected && !this.sequence) {
      return undefined;
    }
    // Подпись внутри фигуры, из которой линия только выходит, принадлежит фигуре.
    const holders = this.drafts.filter(
      (draft) => draft.role !== "text" && draft.role !== "lifeline" && containsBox(draft.box, box, 1),
    );
    const candidates = this.lines.filter(
      (line) =>
        line.kind !== "lifeline" && line.kind !== "note" &&
        holders.every((draft) => containsPoint(draft.box, pointHalfway(line.points))),
    );
    if (this.sequence) {
      // Подпись сообщения стоит над своей стрелкой и в её пределах.
      return candidates
        .filter((line) => {
          const lineBox = boxOf(line.points);
          const gap = lineBox.y - (box.y + box.height);
          return line.texts.length === 0 && gap > -8 && gap < 22 &&
            at.x > lineBox.x - 30 && at.x < lineBox.x + Math.max(lineBox.width, box.width) + 30;
        })
        .sort((a, b) => boxOf(a.points).y - boxOf(b.points).y)[0];
    }
    const near = Math.max(box.height, 10) * 0.5 + 9;
    const reach = (line: Line): number =>
      Math.min(
        polylineDistance(line.points, at) - box.height / 2,
        polylineDistance(line.points, { x: box.x, y: at.y }),
        polylineDistance(line.points, { x: box.x + box.width, y: at.y }),
      );
    return candidates
      .filter((line) => reach(line) < near)
      .sort((a, b) => reach(a) - reach(b))[0];
  }

  /** Линии без концов у узлов (сетка, разделители) собираем по цвету в один фоновый рисунок. */
  private decoration(shapes: Shape[]): void {
    const groups = new Map<string, Shape[]>();
    for (const shape of shapes) {
      // Медиана ящика или спица радара нарисованы поверх фигуры и должны там остаться.
      const front = this.drafts.some(
        (draft) =>
          draft.order < shape.order && (draft.node.fill !== "none" || Boolean(draft.node.vector)) && !draft.node.isGroup && !draft.node.back &&
          samples(shape.points).some((p) => containsPoint(draft.box, p)),
      );
      const key = `${shape.stroke}|${shape.dash}|${shape.strokeWidth}|${front ? shape.order : ""}`;
      groups.set(key, [...(groups.get(key) ?? []), shape]);
    }
    for (const [key, group] of groups) {
      const draft = this.addDraft(group, "text", undefined, "lines");
      if (draft) {
        draft.node.back = key.endsWith("|");
        draft.node.kind = "decoration";
        draft.order = Math.max(...group.map((shape) => shape.order));
      }
    }
  }

  private attach(p: Point, pool: Draft[] = this.drafts, limit = ATTACH): Draft | undefined {
    let best: Draft | undefined;
    let bestScore = limit;
    for (const draft of pool) {
      if (draft.role === "text" || draft.role === "lifeline") {
        continue;
      }
      const group = draft.node.isGroup;
      const d = group ? borderDistance(draft.box, p) : boxDistance(draft.box, p);
      // При равенстве выигрывает меньшая фигура, группа — в последнюю очередь.
      const score = d + (group ? 1.5 : 0) + Math.min(1, area(draft.box) / 1e6);
      if (score < bestScore) {
        best = draft;
        bestScore = score;
      }
    }
    return best;
  }

  private lifelineOwner(p: Point): string | undefined {
    const line = this.lines
      .filter((item) => item.kind === "lifeline" && item.from)
      .sort((a, b) => Math.abs(a.points[0]!.x - p.x) - Math.abs(b.points[0]!.x - p.x))[0];
    return line && Math.abs(line.points[0]!.x - p.x) < 24 ? line.from : undefined;
  }

  private anchor(p: Point, limit: number): string {
    const found = (this.sequence ? this.lifelineOwner(p) : undefined) ?? this.attach(p, this.drafts, limit)?.node.id;
    if (found) {
      return found;
    }
    // Линия упирается в другую линию или в пустоту: ставим невидимую точку.
    const existing = this.drafts.find((d) => d.node.kind === "junction" && distance(center(d.box), p) < 1);
    if (existing) {
      return existing.node.id;
    }
    const id = uniqueDiagramId("point", this.ids);
    const box = { x: p.x - 0.5, y: p.y - 0.5, width: 1, height: 1 };
    this.drafts.push({
      node: { id, label: "", box, shape: "none", isGroup: false, fill: "none", stroke: "none", kind: "junction" },
      box,
      role: "text",
      order: Number.MAX_SAFE_INTEGER,
      items: [],
    });
    return id;
  }

  private nest(): void {
    const groups = this.drafts.filter((draft) => draft.node.isGroup);
    for (const draft of this.drafts) {
      const parent = groups
        .filter(
          (group) =>
            group !== draft &&
            containsBox(group.box, draft.box, 2) &&
            (area(group.box) > area(draft.box) + 1 || (!draft.node.isGroup && area(group.box) >= area(draft.box))),
        )
        .sort((a, b) => area(a.box) - area(b.box))[0];
      draft.node.parentId = parent?.node.id;
    }
  }

  private annotate(): void {
    const byLabel = new Map(this.ir?.nodes.map((node) => [normalizeLabel(node.label), node]) ?? []);
    const byId = new Map(this.ir?.nodes.map((node) => [node.id, node]) ?? []);
    for (const { node } of this.drafts) {
      const known = byId.get(node.id) ??
        node.label.split(/[\n\t]/).map((line) => byLabel.get(normalizeLabel(line))).find(Boolean);
      if (!known || node.isGroup) {
        continue;
      }
      if (!node.kind && known.kind && known.kind !== "default") {
        node.kind = known.kind;
      }
      const stereotype = known.semantic?.stereotype;
      if (stereotype) {
        node.stereotype = String(stereotype);
      }
    }
  }

  private toEdge(line: Line): SceneEdge {
    const first = line.points[0]!;
    const last = line.points[line.points.length - 1]!;
    const limit = line.kind ? 20 : ATTACH * 2;
    const source = line.from ?? this.anchor(first, limit);
    const target = line.to ?? this.anchor(last, line.kind === "note" ? 40 : limit);
    const { points, curve } = controlPoints(line.segments);
    const edge: SceneEdge = {
      source,
      target,
      points,
      curve,
      color: line.color,
      width: line.width,
      border: border(line.dash),
      sourceArrow: line.start,
      targetArrow: line.end,
      kind: line.kind,
    };
    this.placeTexts(edge, line);
    return edge;
  }

  private placeTexts(edge: SceneEdge, line: Line): void {
    if (line.texts.length === 0) {
      return;
    }
    const middle = pointHalfway(line.points);
    const first = line.points[0]!;
    const last = line.points[line.points.length - 1]!;
    const blocks = textBlocks(line.texts).map((texts) => ({
      text: blockText(texts),
      styles: layoutTexts(texts, first).runs.map((run) => run.style),
      at: center(unionBoxes(texts.map((text) => text.box))),
      sample: texts[0]!,
      end: Boolean(texts[0]!.el.closest(".edgeTerminals")),
    }));
    blocks.sort((a, b) => Number(a.end) - Number(b.end) || distance(a.at, middle) - distance(b.at, middle));
    const main = blocks[0]?.end ? undefined : blocks.shift();
    if (main) {
      edge.label = main.text;
      edge.labelAt = main.at;
    }
    const style = (main ?? blocks[0])!.sample;
    edge.labelSize = style.size;
    edge.labelColor = style.color === "none" ? undefined : style.color;
    const styles = main?.styles ?? [];
    edge.labelStyle = styles.some(Boolean) ? styles.map((item) => item || "-").join(";") : undefined;
    const chip = style.el.closest(".labelBkg, .edgeLabel");
    edge.labelFill = chip && main && style.el.closest("foreignObject")
      ? labelBackground(style.el, this.isDarkSheet()) ?? "none"
      : "none";
    for (const block of blocks) {
      const atStart = distance(block.at, first) <= distance(block.at, last);
      const side = atStart && !edge.sourceLabel ? "source" : !edge.targetLabel ? "target" : "source";
      if (side === "source") {
        edge.sourceLabel = edge.sourceLabel ? `${edge.sourceLabel} ${block.text}` : block.text;
        edge.sourceLabelAt ??= block.at;
      } else {
        edge.targetLabel = block.text;
        edge.targetLabelAt = block.at;
      }
    }
  }

  /** Фон рисуется раньше узлов: всё безымянное, что лежало под ним, тоже уходит в фон. */
  private sinkUnderlays(): void {
    const ordered = [...this.drafts].sort((a, b) => b.order - a.order);
    const backs: Box[] = [];
    for (const draft of ordered) {
      const { box, node } = draft;
      const under = !node.label && !node.isGroup && draft.items.length > 0 && backs.some(
        (back) =>
          back.x < box.x + box.width && back.x + back.width > box.x &&
          back.y < box.y + box.height && back.y + back.height > box.y,
      );
      if (under) {
        node.back = true;
      }
      if (node.back || node.isGroup) {
        backs.push(box);
      }
    }
  }

  private finish(): GraphmlScene {
    this.sinkUnderlays();
    const edges = [...this.lines].sort((a, b) => a.order - b.order).map((line) => this.toEdge(line));
    this.nest();
    this.annotate();
    const nodes = [...this.drafts].sort((a, b) => a.order - b.order).map((draft) => draft.node);
    return { title: this.title, nodes, edges };
  }
}

/** Вместо диаграммы движок нарисовал сообщение об ошибке. */
function isErrorPicture(root: Element, items: Primitive[]): boolean {
  return Boolean(root.querySelector(".error-icon, .error-text")) ||
    items.some((item) => isText(item) && /^\[From .+ \(line \d+\) ?\]$/.test(item.text));
}

export function traceSvgScene(
  svg: string,
  ir?: DiagramIR,
  connected = true,
): GraphmlScene | undefined {
  const scene = withSvgPrimitives(svg, ({ root, primitives }) =>
    isErrorPicture(root, primitives)
      ? undefined
      : new Tracer(root, primitives, ir, connected).run(),
  );
  if (!scene || scene.nodes.length === 0 || scene.nodes.length > MAX_ITEMS || scene.edges.length > MAX_ITEMS) {
    return undefined;
  }
  return scene;
}
