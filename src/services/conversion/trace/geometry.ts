/** Чистая геометрия для разбора SVG: матрицы, пути и расстояния. Без DOM. */

export interface Point {
  x: number;
  y: number;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** a b c d e f, как в SVG matrix(). */
export type Matrix = readonly [number, number, number, number, number, number];

export type Segment =
  | { type: "M"; to: Point }
  | { type: "L"; to: Point }
  | { type: "C"; c1: Point; c2: Point; to: Point; corner?: Point }
  | { type: "Z" };

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

const NUMBER = /[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;
const KAPPA = 0.5522847498;
const FLATTEN_STEPS = 12;

export function multiply(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

export function apply(m: Matrix, p: Point): Point {
  return { x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] };
}

export function matrixScale(m: Matrix): number {
  return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;
}

export function matrixAngle(m: Matrix): number {
  return (Math.atan2(m[1], m[0]) * 180) / Math.PI;
}

export function readNumbers(value: string | null | undefined): number[] {
  return (value?.match(NUMBER) ?? []).map(Number);
}

export function parseTransform(value: string | null | undefined): Matrix {
  let matrix = IDENTITY;
  for (const match of (value ?? "").matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const n = readNumbers(match[2]);
    const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0] = n;
    if (match[1] === "translate") {
      matrix = multiply(matrix, [1, 0, 0, 1, a, b]);
    } else if (match[1] === "scale") {
      matrix = multiply(matrix, [a, 0, 0, n.length > 1 ? b : a, 0, 0]);
    } else if (match[1] === "rotate") {
      const rad = (a * Math.PI) / 180;
      const turn: Matrix = [Math.cos(rad), Math.sin(rad), -Math.sin(rad), Math.cos(rad), 0, 0];
      matrix = multiply(
        multiply(multiply(matrix, [1, 0, 0, 1, b, c]), turn),
        [1, 0, 0, 1, -b, -c],
      );
    } else if (match[1] === "skewX") {
      matrix = multiply(matrix, [1, 0, Math.tan((a * Math.PI) / 180), 1, 0, 0]);
    } else if (match[1] === "skewY") {
      matrix = multiply(matrix, [1, Math.tan((a * Math.PI) / 180), 0, 1, 0, 0]);
    } else if (match[1] === "matrix" && n.length === 6) {
      matrix = multiply(matrix, [a, b, c, d, e, f]);
    }
  }
  return matrix;
}

function quadratic(from: Point, control: Point, to: Point): Segment {
  return {
    type: "C",
    c1: { x: from.x + (2 / 3) * (control.x - from.x), y: from.y + (2 / 3) * (control.y - from.y) },
    c2: { x: to.x + (2 / 3) * (control.x - to.x), y: to.y + (2 / 3) * (control.y - to.y) },
    to,
    corner: control,
  };
}

/** Дуга SVG → кубические кривые (по приложению F.6 спецификации SVG). */
function arc(
  from: Point,
  rxRaw: number,
  ryRaw: number,
  angle: number,
  large: boolean,
  sweep: boolean,
  to: Point,
): Segment[] {
  let rx = Math.abs(rxRaw);
  let ry = Math.abs(ryRaw);
  if (rx === 0 || ry === 0 || (from.x === to.x && from.y === to.y)) {
    return [{ type: "L", to }];
  }
  const phi = (angle * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (from.x - to.x) / 2;
  const dy = (from.y - to.y) / 2;
  const x1 = cos * dx + sin * dy;
  const y1 = -sin * dx + cos * dy;
  const lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
  if (lambda > 1) {
    rx *= Math.sqrt(lambda);
    ry *= Math.sqrt(lambda);
  }
  const top = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
  const bottom = rx * rx * y1 * y1 + ry * ry * x1 * x1;
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, top / bottom));
  const cx1 = (k * rx * y1) / ry;
  const cy1 = (-k * ry * x1) / rx;
  const cx = cos * cx1 - sin * cy1 + (from.x + to.x) / 2;
  const cy = sin * cx1 + cos * cy1 + (from.y + to.y) / 2;
  const start = Math.atan2((y1 - cy1) / ry, (x1 - cx1) / rx);
  let delta = Math.atan2((-y1 - cy1) / ry, (-x1 - cx1) / rx) - start;
  if (sweep && delta < 0) {
    delta += 2 * Math.PI;
  } else if (!sweep && delta > 0) {
    delta -= 2 * Math.PI;
  }
  const count = Math.max(1, Math.ceil(Math.abs(delta) / (Math.PI / 2) - 1e-6));
  const step = delta / count;
  const t = (4 / 3) * Math.tan(step / 4);
  const at = (a: number, tx: number): Point => {
    const ux = rx * (Math.cos(a) - tx * Math.sin(a));
    const uy = ry * (Math.sin(a) + tx * Math.cos(a));
    return { x: cx + cos * ux - sin * uy, y: cy + sin * ux + cos * uy };
  };
  const out: Segment[] = [];
  for (let i = 0; i < count; i += 1) {
    const a = start + i * step;
    const b = a + step;
    out.push({ type: "C", c1: at(a, t), c2: at(b, -t), to: i === count - 1 ? to : at(b, 0) });
  }
  return out;
}

const ARGUMENTS: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };

/** Флаги дуги бывают склеены («a1 1 0 01.5.5»), поэтому читаем их посимвольно. */
function readArguments(command: string, body: string): number[] {
  if (command !== "A") {
    return readNumbers(body);
  }
  const values: number[] = [];
  let rest = body;
  while (rest.trim()) {
    rest = rest.replace(/^[\s,]+/, "");
    const flag = values.length % 7 === 3 || values.length % 7 === 4;
    const match = flag ? /^[01]/.exec(rest) : /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/i.exec(rest);
    if (!match) {
      break;
    }
    values.push(Number(match[0]));
    rest = rest.slice(match[0].length);
  }
  return values;
}

export function parsePath(d: string | null | undefined): Segment[] {
  const out: Segment[] = [];
  let at: Point = { x: 0, y: 0 };
  let start = at;
  let cubic: Point | undefined;
  let quad: Point | undefined;

  for (const match of (d ?? "").matchAll(/([a-zA-Z])([^a-zA-Z]*(?:e[-+]?\d+[^a-zA-Z]*)*)/g)) {
    const letter = match[1]!;
    let command = letter.toUpperCase();
    const size = ARGUMENTS[command];
    if (size === undefined) {
      continue;
    }
    if (command === "Z") {
      out.push({ type: "Z" });
      at = start;
      cubic = undefined;
      quad = undefined;
      continue;
    }
    const values = readArguments(command, match[2] ?? "");
    for (let i = 0; i + size <= values.length; i += size) {
      const v = values.slice(i, i + size);
      const ox = letter === command ? 0 : at.x;
      const oy = letter === command ? 0 : at.y;
      const p = (index: number): Point => ({ x: v[index]! + ox, y: v[index + 1]! + oy });
      let nextCubic: Point | undefined;
      let nextQuad: Point | undefined;
      const from = at;
      if (command === "M") {
        at = p(0);
        start = at;
        out.push({ type: "M", to: at });
        command = "L";
      } else if (command === "L") {
        at = p(0);
        out.push({ type: "L", to: at });
      } else if (command === "H") {
        at = { x: v[0]! + ox, y: at.y };
        out.push({ type: "L", to: at });
      } else if (command === "V") {
        at = { x: at.x, y: v[0]! + oy };
        out.push({ type: "L", to: at });
      } else if (command === "C" || command === "S") {
        const smooth = command === "S";
        const c1 = smooth
          ? cubic ? { x: 2 * from.x - cubic.x, y: 2 * from.y - cubic.y } : from
          : p(0);
        const c2 = p(smooth ? 0 : 2);
        at = p(smooth ? 2 : 4);
        nextCubic = c2;
        out.push({ type: "C", c1, c2, to: at });
      } else if (command === "Q" || command === "T") {
        const control: Point = command === "Q"
          ? p(0)
          : quad ? { x: 2 * from.x - quad.x, y: 2 * from.y - quad.y } : from;
        at = p(command === "Q" ? 2 : 0);
        nextQuad = control;
        out.push(quadratic(from, control, at));
      } else if (command === "A") {
        at = p(5);
        out.push(...arc(from, v[0]!, v[1]!, v[2]!, v[3] === 1, v[4] === 1, at));
      }
      cubic = nextCubic;
      quad = nextQuad;
    }
  }
  return out;
}

export function polySegments(points: Point[], closed: boolean): Segment[] {
  const out: Segment[] = points.map((to, index) => ({ type: index === 0 ? "M" : "L", to }));
  if (closed && out.length > 0) {
    out.push({ type: "Z" });
  }
  return out;
}

export function rectSegments(box: Box, rxRaw: number, ryRaw: number): Segment[] {
  const { x, y, width: w, height: h } = box;
  const rx = Math.min(Math.max(0, rxRaw), w / 2);
  const ry = Math.min(Math.max(0, ryRaw), h / 2);
  if (rx === 0 || ry === 0) {
    return polySegments(
      [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }],
      true,
    );
  }
  return parsePath(
    `M${x + rx} ${y}H${x + w - rx}A${rx} ${ry} 0 0 1 ${x + w} ${y + ry}V${y + h - ry}A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}H${x + rx}A${rx} ${ry} 0 0 1 ${x} ${y + h - ry}V${y + ry}A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z`,
  );
}

export function ellipseSegments(cx: number, cy: number, rx: number, ry: number): Segment[] {
  const kx = rx * KAPPA;
  const ky = ry * KAPPA;
  const c = (x1: number, y1: number, x2: number, y2: number, x: number, y: number): Segment => ({
    type: "C",
    c1: { x: cx + x1, y: cy + y1 },
    c2: { x: cx + x2, y: cy + y2 },
    to: { x: cx + x, y: cy + y },
  });
  return [
    { type: "M", to: { x: cx + rx, y: cy } },
    c(rx, ky, kx, ry, 0, ry),
    c(-kx, ry, -rx, ky, -rx, 0),
    c(-rx, -ky, -kx, -ry, 0, -ry),
    c(kx, -ry, rx, -ky, rx, 0),
    { type: "Z" },
  ];
}

export function transformSegments(segments: Segment[], m: Matrix): Segment[] {
  return segments.map((segment) => {
    if (segment.type === "Z") {
      return segment;
    }
    if (segment.type === "C") {
      return {
        type: "C",
        c1: apply(m, segment.c1),
        c2: apply(m, segment.c2),
        to: apply(m, segment.to),
        corner: segment.corner ? apply(m, segment.corner) : undefined,
      };
    }
    return { type: segment.type, to: apply(m, segment.to) };
  });
}

function bezierAt(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return {
    x: a * p0.x + b * p1.x + c * p2.x + d * p3.x,
    y: a * p0.y + b * p1.y + c * p2.y + d * p3.y,
  };
}

export function flatten(segments: Segment[]): Point[] {
  const out: Point[] = [];
  let at: Point = { x: 0, y: 0 };
  let start = at;
  for (const segment of segments) {
    if (segment.type === "Z") {
      out.push(start);
      at = start;
      continue;
    }
    if (segment.type === "C") {
      for (let i = 1; i <= FLATTEN_STEPS; i += 1) {
        out.push(bezierAt(at, segment.c1, segment.c2, segment.to, i / FLATTEN_STEPS));
      }
    } else {
      out.push(segment.to);
      if (segment.type === "M") {
        start = segment.to;
      }
    }
    at = segment.to;
  }
  return out;
}

export function boxOf(points: readonly Point[]): Box {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const p of points) {
    left = Math.min(left, p.x);
    top = Math.min(top, p.y);
    right = Math.max(right, p.x);
    bottom = Math.max(bottom, p.y);
  }
  return Number.isFinite(left)
    ? { x: left, y: top, width: right - left, height: bottom - top }
    : { x: 0, y: 0, width: 0, height: 0 };
}

export function unionBoxes(boxes: readonly Box[]): Box {
  return boxOf(
    boxes.flatMap((b) => [{ x: b.x, y: b.y }, { x: b.x + b.width, y: b.y + b.height }]),
  );
}

export function area(box: Box): number {
  return box.width * box.height;
}

export function center(box: Box): Point {
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

export function containsPoint(box: Box, p: Point, pad = 0): boolean {
  return (
    p.x >= box.x - pad &&
    p.x <= box.x + box.width + pad &&
    p.y >= box.y - pad &&
    p.y <= box.y + box.height + pad
  );
}

export function containsBox(outer: Box, inner: Box, pad = 1): boolean {
  return (
    inner.x >= outer.x - pad &&
    inner.y >= outer.y - pad &&
    inner.x + inner.width <= outer.x + outer.width + pad &&
    inner.y + inner.height <= outer.y + outer.height + pad
  );
}

export function boxDistance(box: Box, p: Point): number {
  const dx = Math.max(box.x - p.x, 0, p.x - box.x - box.width);
  const dy = Math.max(box.y - p.y, 0, p.y - box.y - box.height);
  return Math.hypot(dx, dy);
}

/** Насколько далеко точка от рамки: изнутри и снаружи. */
export function borderDistance(box: Box, p: Point): number {
  const outside = boxDistance(box, p);
  return outside > 0
    ? outside
    : Math.min(p.x - box.x, box.x + box.width - p.x, p.y - box.y, box.y + box.height - p.y);
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function polylineDistance(points: readonly Point[], p: Point): number {
  let best = Infinity;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = dx * dx + dy * dy;
    const t = length ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length)) : 0;
    best = Math.min(best, distance(p, { x: a.x + dx * t, y: a.y + dy * t }));
  }
  return best;
}

export function pointHalfway(points: readonly Point[]): Point {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    total += distance(points[i - 1]!, points[i]!);
  }
  let left = total / 2;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const length = distance(a, b);
    if (length >= left && length > 0) {
      const t = left / length;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    left -= length;
  }
  return points[0] ?? { x: 0, y: 0 };
}

export function formatSegments(segments: Segment[], origin: Point): string {
  const f = (p: Point): string =>
    `${Math.round((p.x - origin.x) * 100) / 100} ${Math.round((p.y - origin.y) * 100) / 100}`;
  return segments
    .map((s) =>
      s.type === "Z" ? "Z" : s.type === "C" ? `C${f(s.c1)} ${f(s.c2)} ${f(s.to)}` : `${s.type}${f(s.to)}`,
    )
    .join("");
}
