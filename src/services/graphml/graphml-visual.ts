/**
 * Дополнительное оформление GraphML: то, чего нет в базовых ключах
 * (скругления, вектор поверх фигуры, разметка строк, концы стрелок, кривые).
 * Все ключи необязательны: без них диаграмма рисуется по-старому.
 */
import type { DataEntry, PolyPoint } from "@/services/graphml/graphml-types";

export const VISUAL_KEYS = {
  radius: "radius",
  strokeWidth: "strokeWidth",
  borderStyle: "style",
  vector: "vector",
  textLayout: "textLayout",
  noLabel: "noLabel",
  layer: "layer",
  bends: "bends",
  curve: "curve",
  sourcePort: "sourcePort",
  targetPort: "targetPort",
  sourceArrow: "sourceArrow",
  targetArrow: "targetArrow",
  edgeWidth: "width",
  labelOffset: "labelOffset",
  sourceLabelOffset: "sourceLabelOffset",
  targetLabelOffset: "targetLabelOffset",
  labelSize: "labelSize",
  labelColor: "labelColor",
  labelFill: "labelFill",
  labelStyle: "labelStyle",
} as const;

export const ARROW_KINDS = [
  "none",
  "arrow",
  "arrowSolid",
  "open",
  "triangle",
  "diamond",
  "diamondHollow",
  "circle",
  "circleHollow",
  "cross",
  "one",
  "zeroOne",
  "many",
  "oneMany",
  "zeroMany",
] as const;
export type GraphmlArrowKind = (typeof ARROW_KINDS)[number];

export type GraphmlCurve = "bezier" | "rounded";
export type TextAnchor = "start" | "middle" | "end";

export interface VectorPath {
  type: "path";
  fill: string;
  stroke: string;
  width: number;
  dash: string;
  d: string;
}

export interface VectorText {
  type: "text";
  x: number;
  y: number;
  size: number;
  color: string;
  style: string;
  text: string;
}

export interface VectorImage {
  type: "image";
  x: number;
  y: number;
  width: number;
  height: number;
  href: string;
}

export type VectorItem = VectorPath | VectorText | VectorImage;

export interface GraphmlVector {
  width: number;
  height: number;
  items: VectorItem[];
}

export interface TextRun {
  /** Координаты относительно левого верхнего угла узла; y — базовая линия. */
  x: number;
  y: number;
  size: number;
  anchor: TextAnchor;
  style: string;
  color: string;
  rotate: number;
}

export interface GraphmlNodeVisual {
  radius?: number;
  strokeWidth?: number;
  dash?: string;
  noFill: boolean;
  noStroke: boolean;
  noLabel: boolean;
  back: boolean;
  vector?: GraphmlVector;
  textLayout?: TextRun[];
}

export interface GraphmlEdgeVisual {
  curve?: GraphmlCurve;
  sourceArrow?: GraphmlArrowKind;
  targetArrow?: GraphmlArrowKind;
  width?: number;
  dash?: string;
  sourceLabel?: string;
  targetLabel?: string;
  labelOffset?: PolyPoint;
  sourceLabelOffset?: PolyPoint;
  targetLabelOffset?: PolyPoint;
  labelSize?: number;
  labelColor?: string;
  labelFill?: string;
  labelStyles?: string[];
}

const COLOR = /^(?:none|#[0-9a-f]{6})$/i;
/** В векторе цвет может быть полупрозрачным: #rrggbbaa. */
const VECTOR_COLOR = /^(?:none|#[0-9a-f]{6}(?:[0-9a-f]{2})?)$/i;
const PATH_DATA = /^[MLCZ0-9 ,.-]+$/;
const DASH = /^[0-9., ]+$/;
const IMAGE_DATA = /^data:image\/(?:png|jpeg|gif|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/;
const FIELD = "|";
const ANCHORS: Record<string, TextAnchor> = { s: "start", m: "middle", e: "end" };
const DASH_PATTERNS: Record<string, string> = { dashed: "6 4", dotted: "2 3" };
const VISUAL_FONT = "sans-serif";
const LINE_HEIGHT = 1.25;
const CHAR_WIDTH = 0.56;
const CORNER_RADIUS = 6;
const MAX_VECTOR_ITEMS = 4000;

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function num(value: string | undefined, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function round(value: number): string {
  return String(Math.round(value * 100) / 100);
}

function color(value: string | undefined): string {
  return value && COLOR.test(value) ? value.toLowerCase() : "none";
}

function vectorColor(value: string | undefined): string {
  return value && VECTOR_COLOR.test(value) ? value.toLowerCase() : "none";
}

function reader(entries: DataEntry[]): (name: string) => string | undefined {
  return (name) => entries.find((entry) => entry.name === name)?.value;
}

function readPoint(value: string | undefined): PolyPoint | undefined {
  const [x, y] = (value ?? "").split(",").map(Number);
  return x !== undefined && y !== undefined && Number.isFinite(x) && Number.isFinite(y)
    ? { x, y }
    : undefined;
}

export function readBendsKey(entries: DataEntry[]): PolyPoint[] | undefined {
  const raw = reader(entries)(VISUAL_KEYS.bends);
  return raw
    ?.split(/\s+/)
    .map(readPoint)
    .filter((point): point is PolyPoint => point !== undefined);
}

export function readPorts(entries: DataEntry[]): { source?: PolyPoint; target?: PolyPoint } {
  const read = reader(entries);
  return {
    source: readPoint(read(VISUAL_KEYS.sourcePort)),
    target: readPoint(read(VISUAL_KEYS.targetPort)),
  };
}

// ——— Текстовая запись вектора и разметки строк ———

export function encodeVector(vector: GraphmlVector): string {
  const rows = [`@${round(vector.width)} ${round(vector.height)}`];
  for (const item of vector.items) {
    if (item.type === "path") {
      rows.push(["P", item.fill, item.stroke, round(item.width), item.dash, item.d].join(FIELD));
    } else if (item.type === "text") {
      rows.push(
        ["T", round(item.x), round(item.y), round(item.size), item.color, item.style, item.text]
          .join(FIELD),
      );
    } else {
      rows.push(
        ["I", round(item.x), round(item.y), round(item.width), round(item.height), item.href]
          .join(FIELD),
      );
    }
  }
  return rows.join("\n");
}

export function decodeVector(raw: string | undefined): GraphmlVector | undefined {
  const rows = raw?.split(/\r?\n/) ?? [];
  const head = /^\s*@([\d.]+) ([\d.]+)/.exec(rows[0] ?? "");
  if (!head) {
    return undefined;
  }

  const items: VectorItem[] = [];
  for (const row of rows.slice(1, MAX_VECTOR_ITEMS)) {
    const f = row.trim().split(FIELD);
    if (f[0] === "P") {
      const d = f[5] ?? "";
      if (PATH_DATA.test(d)) {
        items.push({
          type: "path",
          fill: vectorColor(f[1]),
          stroke: vectorColor(f[2]),
          width: num(f[3], 1),
          dash: DASH.test(f[4] ?? "") ? (f[4] ?? "") : "",
          d,
        });
      }
    } else if (f[0] === "T") {
      items.push({
        type: "text",
        x: num(f[1]),
        y: num(f[2]),
        size: num(f[3], 12),
        color: color(f[4]),
        style: f[5] ?? "",
        text: f.slice(6).join(FIELD),
      });
    } else if (f[0] === "I" && IMAGE_DATA.test(f[5] ?? "")) {
      items.push({
        type: "image",
        x: num(f[1]),
        y: num(f[2]),
        width: num(f[3]),
        height: num(f[4]),
        href: f[5] ?? "",
      });
    }
  }
  return { width: num(head[1], 1) || 1, height: num(head[2], 1) || 1, items };
}

export function encodeTextLayout(runs: readonly TextRun[]): string {
  return runs
    .map((run) =>
      [
        round(run.x),
        round(run.y),
        round(run.size),
        run.anchor[0],
        run.style || "-",
        run.color,
        ...(run.rotate ? [round(run.rotate)] : []),
      ].join(" "),
    )
    .join(";");
}

export function decodeTextLayout(raw: string | undefined): TextRun[] | undefined {
  if (!raw) {
    return undefined;
  }
  return raw.split(";").map((row) => {
    const f = row.trim().split(/\s+/);
    return {
      x: num(f[0]),
      y: num(f[1]),
      size: num(f[2], 12),
      anchor: ANCHORS[f[3] ?? "m"] ?? "middle",
      style: f[4] === "-" ? "" : (f[4] ?? ""),
      color: color(f[5]),
      rotate: num(f[6]),
    };
  });
}

/** Куски подписи: строки делятся переводом строки, колонки — табуляцией. */
export function splitLabelRuns(label: string): string[] {
  return label.split(/\r?\n|\t/);
}

// ——— Чтение ключей ———

export function readNodeVisual(entries: DataEntry[]): GraphmlNodeVisual | undefined {
  const read = reader(entries);
  const visual: GraphmlNodeVisual = {
    noFill: read("fill") === "none",
    noStroke: read("stroke") === "none",
    noLabel: read(VISUAL_KEYS.noLabel) === "true",
    back: read(VISUAL_KEYS.layer) === "back",
    dash: DASH_PATTERNS[read(VISUAL_KEYS.borderStyle) ?? ""],
    vector: decodeVector(read(VISUAL_KEYS.vector)),
    textLayout: decodeTextLayout(read(VISUAL_KEYS.textLayout)),
  };
  const radius = read(VISUAL_KEYS.radius);
  const width = read(VISUAL_KEYS.strokeWidth);
  if (radius !== undefined) {
    visual.radius = Math.max(0, num(radius));
  }
  if (width !== undefined) {
    visual.strokeWidth = Math.max(0, num(width, 1));
  }
  const used = Object.values(visual).some((value) => value !== undefined && value !== false);
  return used ? visual : undefined;
}

function readArrow(value: string | undefined): GraphmlArrowKind | undefined {
  return (ARROW_KINDS as readonly string[]).includes(value ?? "")
    ? (value as GraphmlArrowKind)
    : undefined;
}

export function readEdgeVisual(entries: DataEntry[]): GraphmlEdgeVisual | undefined {
  const read = reader(entries);
  const curve = read(VISUAL_KEYS.curve);
  const width = read(VISUAL_KEYS.edgeWidth);
  const labelSize = read(VISUAL_KEYS.labelSize);
  const labelColor = color(read(VISUAL_KEYS.labelColor));
  const labelFill = read(VISUAL_KEYS.labelFill);
  const visual: GraphmlEdgeVisual = {
    curve: curve === "bezier" || curve === "rounded" ? curve : undefined,
    sourceArrow: readArrow(read(VISUAL_KEYS.sourceArrow)),
    targetArrow: readArrow(read(VISUAL_KEYS.targetArrow)),
    width: width === undefined ? undefined : Math.max(0, num(width, 1)),
    labelOffset: readPoint(read(VISUAL_KEYS.labelOffset)),
    sourceLabelOffset: readPoint(read(VISUAL_KEYS.sourceLabelOffset)),
    targetLabelOffset: readPoint(read(VISUAL_KEYS.targetLabelOffset)),
    labelSize: labelSize === undefined ? undefined : num(labelSize, 11),
    labelColor: labelColor === "none" ? undefined : labelColor,
    labelFill: labelFill === undefined ? undefined : color(labelFill),
    labelStyles: read(VISUAL_KEYS.labelStyle)?.split(";"),
  };
  if (!Object.values(visual).some((value) => value !== undefined)) {
    return undefined;
  }
  visual.dash = DASH_PATTERNS[read("style") ?? ""];
  visual.sourceLabel = read("sourceLabel");
  visual.targetLabel = read("targetLabel");
  return visual;
}

// ——— Отрисовка ———

function textStyle(style: string): string {
  return `${style.includes("b") ? ' font-weight="bold"' : ""}${
    style.includes("i") ? ' font-style="italic"' : ""
  }${style.includes("u") ? ' text-decoration="underline"' : ""}`;
}

/** Меняет почти чёрный или почти белый цвет, если он сливается с холстом. */
export type Ink = (value: string) => string;

export function renderVector(
  vector: GraphmlVector,
  x: number,
  y: number,
  width: number,
  height: number,
  ink: Ink,
): string {
  const scaleX = width / vector.width;
  const scaleY = height / vector.height;
  const scale = Math.abs(scaleX - 1) > 0.01 || Math.abs(scaleY - 1) > 0.01
    ? ` scale(${round(scaleX)} ${round(scaleY)})`
    : "";
  const body = vector.items
    .map((item) => {
      if (item.type === "path") {
        const dash = item.dash ? ` stroke-dasharray="${item.dash}"` : "";
        const stroke = item.fill === "none" ? ink(item.stroke) : item.stroke;
        return `<path d="${item.d}" fill="${item.fill}" stroke="${stroke}" stroke-width="${round(item.width)}"${dash}/>`;
      }
      if (item.type === "text") {
        return `<text x="${round(item.x)}" y="${round(item.y)}" fill="${item.color}" font-family="${VISUAL_FONT}" font-size="${round(item.size)}" text-anchor="middle"${textStyle(item.style)}>${escapeXml(item.text)}</text>`;
      }
      return `<image x="${round(item.x)}" y="${round(item.y)}" width="${round(item.width)}" height="${round(item.height)}" href="${item.href}"/>`;
    })
    .join("");
  return `<g class="graphml-vector" transform="translate(${round(x)} ${round(y)})${scale}">${body}</g>`;
}

/** Возвращает undefined, если подпись правили и она больше не совпадает с разметкой. */
export function renderTextLayout(
  label: string,
  runs: TextRun[] | undefined,
  x: number,
  y: number,
  ink: Ink,
): string | undefined {
  const parts = splitLabelRuns(label);
  if (!runs || runs.length !== parts.length) {
    return undefined;
  }
  return runs
    .map((run, index) => {
      const px = round(x + run.x);
      const py = round(y + run.y);
      const rotate = run.rotate ? ` transform="rotate(${round(run.rotate)} ${px} ${py})"` : "";
      return `<text x="${px}" y="${py}" fill="${ink(run.color)}" font-family="${VISUAL_FONT}" font-size="${round(run.size)}" text-anchor="${run.anchor}"${textStyle(run.style)}${rotate}>${escapeXml(parts[index] ?? "")}</text>`;
    })
    .join("");
}

function toward(from: PolyPoint, to: PolyPoint, distance: number): PolyPoint {
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const t = Math.min(distance, length / 2) / length;
  return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
}

export function buildCurvePath(
  points: PolyPoint[],
  curve: GraphmlCurve | undefined,
): string | undefined {
  const at = (point: PolyPoint): string => `${round(point.x)} ${round(point.y)}`;
  const [first, ...rest] = points;
  if (!first || !curve) {
    return undefined;
  }
  if (curve === "bezier") {
    if (rest.length % 3 !== 0) {
      return undefined;
    }
    let d = `M ${at(first)}`;
    for (let i = 0; i < rest.length; i += 3) {
      d += ` C ${at(rest[i]!)} ${at(rest[i + 1]!)} ${at(rest[i + 2]!)}`;
    }
    return d;
  }

  let d = `M ${at(first)}`;
  for (let i = 1; i < points.length - 1; i += 1) {
    const corner = points[i]!;
    d += ` L ${at(toward(corner, points[i - 1]!, CORNER_RADIUS))}`;
    d += ` Q ${at(corner)} ${at(toward(corner, points[i + 1]!, CORNER_RADIUS))}`;
  }
  return `${d} L ${at(points[points.length - 1]!)}`;
}

interface MarkerShape {
  width: number;
  height: number;
  refX: number;
  body: (stroke: string, canvas: string) => string;
}

function outline(d: string, fill: "stroke" | "canvas" | "none"): MarkerShape["body"] {
  return (stroke, canvas) =>
    `<path d="${d}" fill="${fill === "stroke" ? stroke : fill === "canvas" ? canvas : "none"}" stroke="${stroke}" stroke-width="1"/>`;
}

const RING = (cx: number): string =>
  `M ${cx - 4} 8 C ${cx - 4} 2.7 ${cx + 4} 2.7 ${cx + 4} 8 C ${cx + 4} 13.3 ${cx - 4} 13.3 ${cx - 4} 8 Z`;
const CROW = "M 6 8 L 16 2 M 6 8 L 16 14 M 6 8 L 16 8";

const MARKERS: Record<Exclude<GraphmlArrowKind, "none">, MarkerShape> = {
  arrow: { width: 12, height: 16, refX: 11, body: outline("M 1 3.5 L 11 8 L 1 12.5 L 4 8 Z", "stroke") },
  arrowSolid: { width: 12, height: 16, refX: 11, body: outline("M 1 3.5 L 11 8 L 1 12.5 Z", "stroke") },
  open: { width: 12, height: 16, refX: 11, body: outline("M 2 3 L 11 8 L 2 13", "none") },
  triangle: { width: 18, height: 16, refX: 17, body: outline("M 1 1.5 L 17 8 L 1 14.5 Z", "canvas") },
  diamond: { width: 16, height: 16, refX: 15, body: outline("M 1 8 L 8 4 L 15 8 L 8 12 Z", "stroke") },
  diamondHollow: { width: 16, height: 16, refX: 15, body: outline("M 1 8 L 8 4 L 15 8 L 8 12 Z", "canvas") },
  circle: { width: 10, height: 16, refX: 9, body: outline(RING(5), "stroke") },
  circleHollow: { width: 10, height: 16, refX: 9, body: outline(RING(5), "canvas") },
  cross: { width: 12, height: 16, refX: 6, body: outline("M 2 4 L 10 12 M 10 4 L 2 12", "none") },
  one: { width: 16, height: 16, refX: 16, body: outline("M 8 3 L 8 13 M 12 3 L 12 13", "none") },
  many: { width: 16, height: 16, refX: 16, body: outline(CROW, "none") },
  oneMany: { width: 16, height: 16, refX: 16, body: outline(`${CROW} M 4 2 L 4 14`, "none") },
  zeroOne: {
    width: 20,
    height: 16,
    refX: 20,
    body: outline(`${RING(8)} M 15 3 L 15 13`, "canvas"),
  },
  zeroMany: {
    width: 20,
    height: 16,
    refX: 20,
    body: outline(`${RING(6)} M 10 8 L 20 2 M 10 8 L 20 14 M 10 8 L 20 8`, "canvas"),
  },
};

export function arrowMarkerId(kind: GraphmlArrowKind, stroke: string): string {
  return `graphml-head-${kind}-${stroke.slice(1)}`;
}

export function renderArrowMarker(
  kind: GraphmlArrowKind,
  stroke: string,
  canvas: string,
): string {
  if (kind === "none") {
    return "";
  }
  const shape = MARKERS[kind];
  return `<marker id="${arrowMarkerId(kind, stroke)}" viewBox="0 0 ${shape.width} ${shape.height}" refX="${shape.refX}" refY="8" markerWidth="${shape.width}" markerHeight="${shape.height}" markerUnits="userSpaceOnUse" orient="auto-start-reverse">${shape.body(stroke, canvas)}</marker>`;
}

export interface PlacedText {
  text: string;
  /** Подпись самой связи или одного из её концов. */
  role: "label" | "source" | "target";
  x: number;
  y: number;
}

/** Подписи ребра едут за его концами: смещения считаются от начала и конца линии. */
export function edgeTexts(
  label: string | undefined,
  visual: GraphmlEdgeVisual,
  points: PolyPoint[],
): PlacedText[] {
  const start = points[0];
  const end = points[points.length - 1];
  if (!start || !end) {
    return [];
  }
  const rows: Array<[string | undefined, PolyPoint, PolyPoint | undefined]> = [
    [label, start, visual.labelOffset],
    [visual.sourceLabel, start, visual.sourceLabelOffset],
    [visual.targetLabel, end, visual.targetLabelOffset],
  ];
  const roles = ["label", "source", "target"] as const;
  return rows.flatMap(([text, origin, offset], index) =>
    text && offset ? [{ text, role: roles[index]!, x: origin.x + offset.x, y: origin.y + offset.y }] : [],
  );
}

export function edgeTextSize(text: string, size: number): { width: number; height: number } {
  const lines = text.split(/\r?\n/);
  return {
    width: Math.max(...lines.map((line) => line.length)) * size * CHAR_WIDTH,
    height: lines.length * size * LINE_HEIGHT,
  };
}

export function renderEdgeText(
  placed: PlacedText,
  size: number,
  fill: string,
  background: string | undefined,
  styles: string[] = [],
): string {
  const lines = placed.text.split(/\r?\n/);
  const box = edgeTextSize(placed.text, size);
  const top = placed.y - box.height / 2;
  const rect = background && background !== "none"
    ? `<rect class="graphml-edge-label" x="${round(placed.x - box.width / 2)}" y="${round(top)}" width="${round(box.width)}" height="${round(box.height)}" fill="${background}"/>`
    : "";
  const texts = lines
    .map(
      (line, index) =>
        `<text x="${round(placed.x)}" y="${round(top + size * (index * LINE_HEIGHT + 0.97))}" fill="${fill}" font-family="${VISUAL_FONT}" font-size="${round(size)}" text-anchor="middle"${textStyle(styles[index] ?? "")}>${escapeXml(line)}</text>`,
    )
    .join("");
  return `${rect}${texts}`;
}
