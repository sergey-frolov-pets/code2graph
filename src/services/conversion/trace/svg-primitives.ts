/** Раскладывает SVG на простые фигуры в координатах всей диаграммы. */
import {
  apply,
  type Box,
  boxOf,
  ellipseSegments,
  flatten,
  IDENTITY,
  type Matrix,
  matrixAngle,
  matrixScale,
  multiply,
  parsePath,
  parseTransform,
  type Point,
  polySegments,
  readNumbers,
  rectSegments,
  type Segment,
  transformSegments,
} from "@/services/conversion/trace/geometry";

export interface ShapePrimitive {
  kind: "shape";
  order: number;
  el: Element;
  form: "rect" | "ellipse" | "line" | "poly" | "path";
  segments: Segment[];
  points: Point[];
  box: Box;
  closed: boolean;
  radius: number;
  fill: string;
  stroke: string;
  /** Те же цвета с прозрачностью: #rrggbbaa. */
  fillAlpha: string;
  strokeAlpha: string;
  strokeWidth: number;
  dash: string;
  markerStart: string;
  markerEnd: string;
}

export interface TextPrimitive {
  kind: "text";
  order: number;
  el: Element;
  text: string;
  /** Базовая линия и левый край куска строки. */
  x: number;
  baseline: number;
  width: number;
  size: number;
  color: string;
  style: string;
  rotate: number;
  box: Box;
}

export interface ImagePrimitive {
  kind: "image";
  order: number;
  el: Element;
  href: string;
  box: Box;
}

export type Primitive = ShapePrimitive | TextPrimitive | ImagePrimitive;

const SKIPPED = new Set([
  "defs", "style", "script", "marker", "symbol", "title", "desc", "metadata", "clippath",
  "mask", "pattern", "lineargradient", "radialgradient", "filter",
]);
const NAMED: Record<string, string> = {
  black: "#000000", white: "#ffffff", red: "#ff0000", green: "#008000", blue: "#0000ff",
  gray: "#808080", grey: "#808080", lightgrey: "#d3d3d3", lightgray: "#d3d3d3",
  yellow: "#ffff00", orange: "#ffa500", currentcolor: "#333333",
};
const INHERITED_BY_DEFAULT: Record<string, string> = {
  fill: "#000000", stroke: "none", "stroke-width": "1", "font-size": "14px",
};
const ASCENT = 0.81;
/** Засечки уже гротеска, которым рисует GraphML: без поправки подпись вылезет из фигуры. */
const SERIF_FIT = 0.9;
const MIN_FIT = 0.55;
const FALLBACK_CHAR = 0.56;
const SAME_LINE = 0.4;

const WHITE_SHEET = 255;
const DARK_SHEET = 23;

export function toHex(
  raw: string,
  opacity = 1,
  keepAlpha = false,
  sheet = WHITE_SHEET,
): string {
  const value = raw.trim().toLowerCase();
  if (!value || value === "none" || value === "transparent" || opacity <= 0.02) {
    return "none";
  }
  let rgb: number[] | undefined;
  let alpha = opacity;
  const hex = /^#([0-9a-f]{3,8})$/.exec(NAMED[value] ?? value)?.[1];
  if (hex) {
    const full = hex.length <= 4 ? [...hex].map((c) => c + c).join("") : hex;
    rgb = [0, 2, 4].map((i) => Number.parseInt(full.slice(i, i + 2), 16));
    if (full.length === 8) {
      alpha *= Number.parseInt(full.slice(6), 16) / 255;
    }
  } else if (value.startsWith("rgb")) {
    const n = readNumbers(value);
    rgb = n.slice(0, 3);
    alpha *= n[3] ?? 1;
  } else if (value.startsWith("hsl")) {
    const [h = 0, s = 0, l = 0, a = 1] = readNumbers(value);
    const chroma = (s / 100) * Math.min(l / 100, 1 - l / 100);
    rgb = [0, 8, 4].map((n) => {
      const k = (n + h / 30) % 12;
      return 255 * (l / 100 - chroma * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
    });
    alpha *= a;
  }
  if (!rgb || rgb.length < 3) {
    return value.startsWith("url(") ? "#e2e8f0" : "#333333";
  }
  if (alpha <= 0.02) {
    return "none";
  }
  const hex2 = (c: number): string =>
    Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, "0");
  if (keepAlpha && alpha < 0.99) {
    return `#${rgb.map(hex2).join("")}${hex2(alpha * 255)}`;
  }
  // У узлов GraphML нет прозрачности: смешиваем с листом.
  return `#${rgb
    .map((c) => hex2(c * alpha + sheet * (1 - alpha)))
    .join("")}`;
}

interface StyleReader {
  get: (el: Element, name: string) => string;
  live: boolean;
}

function createStyleReader(root: Element): StyleReader {
  const view = root.ownerDocument.defaultView;
  const live = Boolean(
    view && typeof (root as SVGSVGElement).getBBox === "function" && root.isConnected,
  );
  const inline = (el: Element, name: string): string =>
    new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;!]+)`, "i").exec(el.getAttribute("style") ?? "")?.[1]
      ?.trim() ||
    el.getAttribute(name) ||
    "";
  return {
    live,
    get(el, name) {
      if (live && view) {
        const value = view.getComputedStyle(el).getPropertyValue(name);
        if (value) {
          return value;
        }
      }
      for (let at: Element | null = el; at; at = at.parentElement) {
        const value = inline(at, name);
        if (value && value !== "inherit") {
          return value;
        }
        if (at === root || name === "stroke-dasharray" || name.startsWith("marker")) {
          break;
        }
      }
      return INHERITED_BY_DEFAULT[name] ?? "";
    },
  };
}

function n(el: Element, name: string): number {
  const value = Number.parseFloat(el.getAttribute(name) ?? "");
  return Number.isFinite(value) ? value : 0;
}

function shapeGeometry(
  el: Element,
  tag: string,
  styles: StyleReader,
): { form: ShapePrimitive["form"]; segments: Segment[]; radius: number } | undefined {
  if (tag === "rect") {
    const read = (name: string): number => {
      const value = Number.parseFloat(styles.live ? styles.get(el, name) : "");
      return Number.isFinite(value) ? value : n(el, name);
    };
    const box = { x: n(el, "x"), y: n(el, "y"), width: read("width"), height: read("height") };
    const rx = read("rx") || read("ry");
    const ry = read("ry") || rx;
    return { form: "rect", segments: rectSegments(box, rx, ry), radius: Math.min(rx, box.width / 2, box.height / 2) };
  }
  if (tag === "circle" || tag === "ellipse") {
    const r = n(el, "r");
    const rx = tag === "circle" ? r : n(el, "rx");
    const ry = tag === "circle" ? r : n(el, "ry");
    return { form: "ellipse", segments: ellipseSegments(n(el, "cx"), n(el, "cy"), rx, ry), radius: 0 };
  }
  if (tag === "line") {
    const points = [{ x: n(el, "x1"), y: n(el, "y1") }, { x: n(el, "x2"), y: n(el, "y2") }];
    return { form: "line", segments: polySegments(points, false), radius: 0 };
  }
  if (tag === "polygon" || tag === "polyline") {
    const v = readNumbers(el.getAttribute("points"));
    const points: Point[] = [];
    for (let i = 0; i + 1 < v.length; i += 2) {
      points.push({ x: v[i]!, y: v[i + 1]! });
    }
    return { form: "poly", segments: polySegments(points, tag === "polygon"), radius: 0 };
  }
  if (tag === "path") {
    return { form: "path", segments: parsePath(el.getAttribute("d")), radius: 0 };
  }
  return undefined;
}

function isClosed(segments: Segment[], points: Point[]): boolean {
  if (segments.some((segment) => segment.type === "Z")) {
    return true;
  }
  const first = points[0];
  const last = points[points.length - 1];
  return Boolean(
    first && last && points.length > 3 && Math.hypot(first.x - last.x, first.y - last.y) < 0.6,
  );
}

interface TextPiece {
  text: string;
  box: Box;
  el: Element;
}

interface Collector {
  out: Primitive[];
  root: SVGSVGElement;
  styles: StyleReader;
  ruler?: CanvasRenderingContext2D;
  /** Яркость листа под диаграммой: тёмная тема рисует светлым текстом. */
  sheet: number;
}

/** Во сколько раз уменьшить кегль, чтобы строка гротеском заняла ту же ширину. */
function fontFit(c: Collector, el: Element, text: string, width: number): number {
  const ruler = c.ruler;
  if (ruler) {
    const size = Number.parseFloat(c.styles.get(el, "font-size")) || 14;
    ruler.font = `${c.styles.get(el, "font-style")} ${c.styles.get(el, "font-weight")} ${size}px sans-serif`;
    const natural = ruler.measureText(text).width;
    return natural > width * 1.04 ? Math.max(MIN_FIT, width / natural) : 1;
  }
  const family = c.styles.get(el, "font-family");
  return /(^|[^-])\bserif\b|times|georgia/i.test(family) && !/sans/i.test(family) ? SERIF_FIT : 1;
}

function pushText(
  c: Collector,
  el: Element,
  raw: string,
  box: Box,
  scale: number,
  rotate: number,
): void {
  const text = raw.replace(/[\s\u00a0\u200b]+/g, " ").trim();
  if (!text) {
    return;
  }
  const size = (Number.parseFloat(c.styles.get(el, "font-size")) || 14) * scale * fontFit(c, el, text, box.width / scale);
  const weight = c.styles.get(el, "font-weight");
  const html = el.namespaceURI?.endsWith("xhtml");
  const opacity = Number.parseFloat(c.styles.get(el, "fill-opacity"));
  const decoration = c.styles.get(el, "text-decoration");
  const style = `${weight === "bold" || Number(weight) >= 600 ? "b" : ""}${
    /italic|oblique/.test(c.styles.get(el, "font-style")) ? "i" : ""
  }${decoration.includes("underline") ? "u" : ""}`;
  c.out.push({
    kind: "text",
    order: c.out.length,
    el,
    text,
    x: box.x,
    baseline: box.y + box.height * ASCENT,
    width: box.width,
    size,
    color: toHex(c.styles.get(el, html ? "color" : "fill") || "#000000", Number.isFinite(opacity) ? opacity : 1),
    style,
    rotate,
    box,
  });
}

function mapBox(box: Box, m: Matrix): Box {
  return boxOf([
    apply(m, { x: box.x, y: box.y }),
    apply(m, { x: box.x + box.width, y: box.y }),
    apply(m, { x: box.x, y: box.y + box.height }),
    apply(m, { x: box.x + box.width, y: box.y + box.height }),
  ]);
}

const RUN_STYLE = ["font-size", "font-weight", "font-style", "fill", "text-decoration"];

function sameStyle(c: Collector, a: Element, b: Element): boolean {
  return RUN_STYLE.every((name) => c.styles.get(a, name) === c.styles.get(b, name));
}

function collectLiveText(c: Collector, el: SVGTextContentElement, m: Matrix): boolean {
  let total = 0;
  try {
    total = el.getNumberOfChars();
  } catch {
    return false;
  }
  const view = el.ownerDocument;
  const walker = view.createTreeWalker(el, 4);
  const scale = matrixScale(m);
  const angle = matrixAngle(m);
  let index = 0;
  let lastSpace = true;
  let piece: TextPiece | undefined;
  const flush = (): void => {
    if (piece) {
      const rotated = Math.abs(angle) > 1;
      const spot = apply(m, { x: piece.box.x, y: piece.box.y + piece.box.height * ASCENT });
      const box = rotated
        ? {
            x: spot.x,
            y: spot.y - piece.box.height * scale * ASCENT,
            width: piece.box.width * scale,
            height: piece.box.height * scale,
          }
        : mapBox(piece.box, m);
      pushText(c, piece.el, piece.text, box, scale, rotated ? angle : 0);
    }
    piece = undefined;
  };
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement ?? el;
    const text = node.textContent ?? "";
    if (piece && piece.el !== parent && !sameStyle(c, piece.el, parent)) {
      flush();
    }
    for (const char of text) {
      if (index >= total) {
        break;
      }
      let extent: DOMRect | undefined;
      try {
        extent = el.getExtentOfChar(index);
      } catch {
        extent = undefined;
      }
      // Пробелы, которые схлопнул браузер, в счёт символов SVG не входят.
      const space = /\s/.test(char);
      if (space && lastSpace && !c.styles.get(parent, "white-space").startsWith("pre")) {
        continue;
      }
      lastSpace = space;
      index += char.length;
      if (space && !piece) {
        continue;
      }
      if (!extent) {
        continue;
      }
      const middle = extent.y + extent.height / 2;
      if (
        piece &&
        (Math.abs(piece.box.y + piece.box.height / 2 - middle) > extent.height * SAME_LINE ||
          extent.x < piece.box.x - 1 ||
          extent.x > piece.box.x + piece.box.width + extent.height * 2)
      ) {
        flush();
      }
      if (!piece) {
        piece = {
          text: char,
          el: parent,
          box: { x: extent.x, y: extent.y, width: extent.width, height: extent.height },
        };
      } else {
        piece.text += char;
        piece.box.width = Math.max(piece.box.width, extent.x + extent.width - piece.box.x);
      }
    }
  }
  flush();
  return true;
}

function collectStaticText(c: Collector, el: Element, m: Matrix): void {
  const rows = Array.from(el.children).filter((child) => child.tagName.toLowerCase() === "tspan");
  const hasRows = rows.some((row) => row.hasAttribute("x") || row.hasAttribute("dy"));
  const pieces = hasRows ? rows : [el];
  let y = n(el, "y");
  const scale = matrixScale(m);
  for (const row of pieces) {
    const text = row.textContent ?? "";
    const size = Number.parseFloat(c.styles.get(row, "font-size")) || 14;
    if (row !== el) {
      const dy = row.getAttribute("dy") ?? "";
      y = row.hasAttribute("y") ? n(row, "y") : y;
      y += (Number.parseFloat(dy) || 0) * (dy.includes("em") ? size : 1);
    }
    const width = text.trim().length * size * FALLBACK_CHAR;
    const anchor = c.styles.get(row, "text-anchor");
    const x = row.hasAttribute("x") ? n(row, "x") : n(el, "x");
    const left = anchor === "middle" ? x - width / 2 : anchor === "end" ? x - width : x;
    const baseline = c.styles.get(row, "dominant-baseline");
    const shift = baseline === "middle" || baseline === "central" ? size * 0.3 : 0;
    const spot = apply(m, { x: left, y: y + shift });
    const height = size * 1.15 * scale;
    const angle = matrixAngle(m);
    pushText(
      c,
      row,
      text,
      { x: spot.x, y: spot.y - height * ASCENT, width: width * scale, height },
      scale,
      Math.abs(angle) > 1 ? angle : 0,
    );
  }
}

function collectForeignObject(c: Collector, el: Element, m: Matrix): void {
  const box = { x: n(el, "x"), y: n(el, "y"), width: n(el, "width"), height: n(el, "height") };
  const scale = matrixScale(m);
  const screen = c.styles.live ? c.root.getScreenCTM() : null;
  if (!screen) {
    const html = el.innerHTML.replace(/<br[^>]*>|<\/(?:p|div|li)>/gi, "\n").replace(/<[^>]+>/g, "");
    const decoder = el.ownerDocument.createElement("textarea");
    decoder.innerHTML = html;
    const lines = (decoder.value ?? html).split("\n").map((line) => line.trim()).filter(Boolean);
    const target = el.querySelector("p, span, div") ?? el;
    lines.forEach((line, index) => {
      const size = 16;
      const width = Math.min(line.length * size * FALLBACK_CHAR, box.width || Infinity);
      const top = box.y + box.height / 2 + (index - lines.length / 2) * size * 1.5;
      const spot = apply(m, { x: box.x + (box.width - width) / 2, y: top + size * 0.17 });
      pushText(c, target, line, { x: spot.x, y: spot.y, width: width * scale, height: size * 1.15 * scale }, scale, 0);
    });
    return;
  }

  const toRoot = screen.inverse();
  const walker = el.ownerDocument.createTreeWalker(el, 4);
  const range = el.ownerDocument.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent ?? "";
    const parent = node.parentElement ?? el;
    let piece: TextPiece | undefined;
    const flush = (): void => {
      if (piece) {
        pushText(c, parent, piece.text, piece.box, scale, 0);
      }
      piece = undefined;
    };
    for (const word of text.matchAll(/\S+/g)) {
      range.setStart(node, word.index);
      range.setEnd(node, word.index + word[0].length);
      // Длинное слово браузер может сам перенести на несколько строк.
      const rects = Array.from(range.getClientRects());
      const whole = rects.length > 0 ? range.getBoundingClientRect() : undefined;
      if (!whole || whole.width === 0) {
        continue;
      }
      const spot = {
        x: toRoot.a * whole.x + toRoot.c * whole.y + toRoot.e,
        y: toRoot.b * whole.x + toRoot.d * whole.y + toRoot.f,
      };
      const wordBox = {
        x: spot.x,
        y: spot.y,
        width: whole.width * toRoot.a,
        height: whole.height * toRoot.d,
      };
      if (piece && Math.abs(piece.box.y - wordBox.y) > wordBox.height * SAME_LINE) {
        flush();
      }
      if (piece) {
        piece.text += ` ${word[0]}`;
        piece.box.width = wordBox.x + wordBox.width - piece.box.x;
      } else {
        piece = { text: word[0], box: wordBox, el: parent };
      }
    }
    flush();
  }
}

/** Градиент в GraphML не переносится: берём средний цвет его остановок. */
function flatPaint(c: Collector, raw: string): string {
  const id = /^url\(["']?#([^"')]+)/.exec(raw.trim())?.[1];
  const gradient = id ? c.root.querySelector(`[id="${id.replace(/["\\]/g, "\\$&")}"]`) : null;
  const stops = Array.from(gradient?.querySelectorAll("stop") ?? [])
    .map((stop) => toHex(c.styles.get(stop, "stop-color")))
    .filter((value) => value !== "none");
  if (stops.length === 0) {
    return raw;
  }
  const mean = [1, 3, 5].map((at) =>
    Math.round(stops.reduce((sum, hex) => sum + Number.parseInt(hex.slice(at, at + 2), 16), 0) / stops.length),
  );
  return `rgb(${mean.join(", ")})`;
}

function nestedViewport(el: Element): Matrix {
  const view = readNumbers(el.getAttribute("viewBox"));
  const shift: Matrix = [1, 0, 0, 1, n(el, "x"), n(el, "y")];
  if (view.length !== 4) {
    return shift;
  }
  const [vx = 0, vy = 0, vw = 1, vh = 1] = view;
  const width = n(el, "width") || vw;
  const height = n(el, "height") || vh;
  const scale = Math.min(width / vw, height / vh);
  return multiply(shift, [scale, 0, 0, scale, -vx * scale, -vy * scale]);
}

/** Сдвиг из CSS, а не из атрибута: так Mermaid поворачивает вехи Gantt. */
function styledMatrix(c: Collector, el: Element): Matrix | undefined {
  if (!c.styles.live || el.hasAttribute("transform") || !("getScreenCTM" in el)) {
    return undefined;
  }
  const value = c.styles.get(el, "transform");
  const own = value && value !== "none" ? (el as SVGGraphicsElement).getScreenCTM() : null;
  const base = own ? c.root.getScreenCTM() : null;
  if (!own || !base) {
    return undefined;
  }
  const m = base.inverse().multiply(own);
  return [m.a, m.b, m.c, m.d, m.e, m.f];
}

function visit(c: Collector, el: Element, parent: Matrix, opacity: number): void {
  const tag = el.tagName.toLowerCase().replace(/^.*:/, "");
  if (SKIPPED.has(tag)) {
    return;
  }
  const display = c.styles.get(el, "display");
  const own = Number.parseFloat(c.styles.get(el, "opacity"));
  const alpha = opacity * (Number.isFinite(own) ? own : 1);
  if (display === "none" || alpha <= 0.02 || c.styles.get(el, "visibility") === "hidden") {
    return;
  }
  let m = el === c.root ? parent : styledMatrix(c, el) ?? multiply(parent, parseTransform(el.getAttribute("transform")));

  if (tag === "text") {
    if (!(c.styles.live && collectLiveText(c, el as SVGTextContentElement, m))) {
      collectStaticText(c, el, m);
    }
    return;
  }
  if (tag === "foreignobject") {
    collectForeignObject(c, el, m);
    return;
  }
  if (tag === "image") {
    const href = el.getAttribute("href") ?? el.getAttribute("xlink:href") ?? "";
    c.out.push({
      kind: "image",
      order: c.out.length,
      el,
      href,
      box: mapBox({ x: n(el, "x"), y: n(el, "y"), width: n(el, "width"), height: n(el, "height") }, m),
    });
    return;
  }
  if (tag === "use") {
    const id = (el.getAttribute("href") ?? el.getAttribute("xlink:href") ?? "").slice(1);
    const target = id
      ? Array.from(c.root.querySelectorAll("[id]")).find((item) => item.id === id)
      : undefined;
    if (target && !target.contains(el)) {
      m = multiply(m, [1, 0, 0, 1, n(el, "x"), n(el, "y")]);
      const children = target.tagName.toLowerCase() === "symbol" ? Array.from(target.children) : [target];
      children.forEach((child) => visit(c, child, m, alpha));
    }
    return;
  }

  const geometry = shapeGeometry(el, tag, c.styles);
  if (geometry) {
    const segments = transformSegments(geometry.segments, m);
    const points = flatten(segments);
    if (points.length < 2 || !points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))) {
      return;
    }
    const paint = (name: string, keepAlpha = false): string => {
      const part = Number.parseFloat(c.styles.get(el, `${name}-opacity`));
      const raw = flatPaint(c, c.styles.get(el, name));
      return toHex(raw, alpha * (Number.isFinite(part) ? part : 1), keepAlpha, c.sheet);
    };
    const width = Number.parseFloat(c.styles.get(el, "stroke-width"));
    const strokeWidth = (Number.isFinite(width) ? width : 1) * matrixScale(m);
    const marker = (name: string): string =>
      /#([^"')]+)/.exec(el.getAttribute(name) ?? c.styles.get(el, name))?.[1] ?? "";
    const closed = isClosed(segments, points);
    const fill = tag === "line" ? "none" : paint("fill");
    const stroke = strokeWidth > 0 ? paint("stroke") : "none";
    const dashValues = readNumbers(c.styles.get(el, "stroke-dasharray"));
    // Mermaid пишет «0 0 длина 4», чтобы укоротить сплошную линию: это не пунктир.
    const shortened = dashValues.length === 4 && dashValues[0] === 0 && dashValues[1] === 0;
    const solid = dashValues.length === 0 || shortened || dashValues.every((v) => v === 0) ||
      (dashValues.length === 2 && dashValues[1] === 0);
    const markerStart = marker("marker-start");
    const markerEnd = marker("marker-end");
    if (fill === "none" && stroke === "none" && !markerStart && !markerEnd) {
      return;
    }
    const pattern = dashValues[0] === 0 && dashValues[1] === 0 ? dashValues.slice(2, 4) : dashValues.slice(0, 4);
    c.out.push({
      kind: "shape",
      order: c.out.length,
      el,
      form: geometry.form,
      segments,
      points,
      box: boxOf(points),
      closed,
      radius: geometry.radius * matrixScale(m),
      fill,
      stroke,
      fillAlpha: fill === "none" ? fill : paint("fill", true),
      strokeAlpha: stroke === "none" ? stroke : paint("stroke", true),
      strokeWidth,
      dash: solid ? "" : pattern.map((v) => Math.round(v * 10) / 10).join(" "),
      markerStart,
      markerEnd,
    });
    return;
  }

  if (tag === "svg" && el !== c.root) {
    m = multiply(m, nestedViewport(el));
  }
  for (const child of Array.from(el.children)) {
    visit(c, child, m, alpha);
  }
}

const SHEET_PROBES = 60;

function sheetOf(root: Element, styles: StyleReader): number {
  const probes = Array.from(root.querySelectorAll("text, foreignObject span, foreignObject p")).slice(0, SHEET_PROBES);
  const light = probes.filter((el) => {
    const hex = toHex(styles.get(el, el.tagName.toLowerCase() === "text" ? "fill" : "color") || "#000000");
    return Number.parseInt(hex.slice(3, 5), 16) > 150;
  });
  return light.length * 2 > probes.length ? DARK_SHEET : WHITE_SHEET;
}

/** Цвет подложки подписи, посчитанный браузером. */
export function labelBackground(el: Element, sheetIsDark: boolean): string | undefined {
  const view = el.ownerDocument.defaultView;
  for (let at: Element | null = el; view && at && at.tagName.toLowerCase() !== "foreignobject"; at = at.parentElement) {
    const color = toHex(
      view.getComputedStyle(at).backgroundColor || "none",
      1,
      false,
      sheetIsDark ? DARK_SHEET : WHITE_SHEET,
    );
    if (color !== "none") {
      return color;
    }
  }
  return undefined;
}

export function computedFill(el: Element | null): string {
  const view = el?.ownerDocument.defaultView;
  return el && view ? toHex(view.getComputedStyle(el).fill || "none") : "none";
}

const VIEW_PAD = 40;

/** Линия «сегодня» у Mermaid Gantt бывает за тысячи пикселей от листа. */
function inView(box: Box, view: number[]): boolean {
  const [x = 0, y = 0, width = 0, height = 0] = view;
  return view.length !== 4 || (
    box.x < x + width + VIEW_PAD && box.x + box.width > x - VIEW_PAD &&
    box.y < y + height + VIEW_PAD && box.y + box.height > y - VIEW_PAD
  );
}

export interface TracedSvg {
  root: SVGSVGElement;
  primitives: Primitive[];
}

/** Монтирует SVG за пределами экрана, чтобы браузер посчитал стили и текст. */
export function withSvgPrimitives<T>(svg: string, read: (traced: TracedSvg) => T): T | undefined {
  if (typeof DOMParser === "undefined" || typeof document === "undefined" || !svg.includes("<svg")) {
    return undefined;
  }
  const parser = new DOMParser();
  const strict = parser.parseFromString(svg, "image/svg+xml");
  // Подписи Mermaid бывают с незакрытым <br>: строгий разбор их не принимает.
  const source = strict.querySelector("parsererror") || strict.documentElement.tagName !== "svg"
    ? parser.parseFromString(svg, "text/html").querySelector("svg")
    : strict.documentElement;
  if (!source) {
    return undefined;
  }
  source.querySelectorAll("script").forEach((node) => node.remove());
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = "position:absolute;left:-99999px;top:0;pointer-events:none;";
  const root = document.importNode(source, true) as unknown as SVGSVGElement;
  const view = readNumbers(root.getAttribute("viewBox"));
  if (view.length === 4) {
    root.setAttribute("width", String(view[2]));
    root.setAttribute("height", String(view[3]));
  }
  root.style.maxWidth = "none";
  // Shadow DOM: стили диаграммы не должны задеть страницу и открытое превью.
  const mount = typeof host.attachShadow === "function" ? host.attachShadow({ mode: "open" }) : host;
  mount.appendChild(root);
  document.body.appendChild(host);
  try {
    const styles = createStyleReader(root);
    const ruler = styles.live ? document.createElement("canvas").getContext("2d") : null;
    const collector: Collector = { out: [], root, styles, ruler: ruler ?? undefined, sheet: sheetOf(root, styles) };
    visit(collector, root, IDENTITY, 1);
    return read({ root, primitives: collector.out.filter((item) => inView(item.box, view)) });
  } finally {
    host.remove();
  }
}
