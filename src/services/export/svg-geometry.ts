export interface ImageSize {
  width: number;
  height: number;
}

export const MIN_IMAGE_SIDE = 64;
export const MAX_IMAGE_SIDE = 4096;

export function clampImageSide(value: number): number {
  if (!Number.isFinite(value)) {
    return MIN_IMAGE_SIDE;
  }
  return Math.min(MAX_IMAGE_SIDE, Math.max(MIN_IMAGE_SIDE, Math.round(value)));
}

export type SizeAxis = "width" | "height";

function positiveSide(value: number, fallback: number): number {
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/**
 * Вписывает прямоугольник в 64…4096 одним множителем.
 * Если обе границы сразу не выполняются, приоритет у потолка:
 * короткая сторона может оказаться ниже 64.
 * Тот же расчёт, что `fitImageSize` в PowerMapper.
 */
export function fitImageSize(width: number, height: number): ImageSize {
  let nextWidth = positiveSide(width, MIN_IMAGE_SIDE);
  let nextHeight = positiveSide(height, MIN_IMAGE_SIDE);

  const shrinkToMax = (): void => {
    const maxSide = Math.max(nextWidth, nextHeight);
    if (maxSide > MAX_IMAGE_SIDE) {
      const factor = MAX_IMAGE_SIDE / maxSide;
      nextWidth *= factor;
      nextHeight *= factor;
    }
  };
  const growToMin = (): void => {
    const minSide = Math.min(nextWidth, nextHeight);
    if (minSide < MIN_IMAGE_SIDE) {
      const factor = MIN_IMAGE_SIDE / minSide;
      nextWidth *= factor;
      nextHeight *= factor;
    }
  };

  shrinkToMax();
  growToMin();
  shrinkToMax();

  let roundedWidth = Math.round(nextWidth);
  let roundedHeight = Math.round(nextHeight);
  if (roundedWidth > MAX_IMAGE_SIDE || roundedHeight > MAX_IMAGE_SIDE) {
    const factor = MAX_IMAGE_SIDE / Math.max(roundedWidth, roundedHeight);
    roundedWidth = Math.round(roundedWidth * factor);
    roundedHeight = Math.round(roundedHeight * factor);
  }
  return {
    width: Math.max(1, roundedWidth),
    height: Math.max(1, roundedHeight),
  };
}

/**
 * Одна заданная сторона. Вторая — `height / width` кадра.
 * `heightOverWidth` = 2 означает кадр вдвое выше, чем шире.
 */
export function sizeFromSide(
  axis: SizeAxis,
  value: number,
  heightOverWidth: number,
): ImageSize {
  const aspect = positiveSide(heightOverWidth, 1);
  const requested = positiveSide(value, MIN_IMAGE_SIDE);
  const width = axis === "width" ? requested : requested / aspect;
  const height = axis === "height" ? requested : requested * aspect;
  return fitImageSize(width, height);
}

export function parseViewBoxSize(viewBox: string | null): { width: number; height: number } | null {
  if (!viewBox) {
    return null;
  }

  const parts = viewBox.split(/\s+/).map(Number);
  if (parts.length !== 4 || parts.some((value) => !Number.isFinite(value))) {
    return null;
  }

  if (parts[2] <= 0 || parts[3] <= 0) {
    return null;
  }

  return { width: parts[2], height: parts[3] };
}

function isPercentageOrMissingSvgLength(value: string | null): boolean {
  if (!value) {
    return true;
  }

  const trimmed = value.trim();
  if (!trimmed || trimmed.endsWith("%")) {
    return true;
  }

  const numeric = Number.parseFloat(trimmed);
  return !Number.isFinite(numeric) || numeric <= 0;
}

function parsePositiveLength(value: string | null): number | null {
  if (isPercentageOrMissingSvgLength(value)) {
    return null;
  }
  return Number.parseFloat((value ?? "").trim());
}

export function normalizeSvgRootSize(root: Element): void {
  const viewBoxSize = parseViewBoxSize(root.getAttribute("viewBox"));
  if (!viewBoxSize) {
    return;
  }

  if (isPercentageOrMissingSvgLength(root.getAttribute("width"))) {
    root.setAttribute("width", String(viewBoxSize.width));
  }

  if (isPercentageOrMissingSvgLength(root.getAttribute("height"))) {
    root.setAttribute("height", String(viewBoxSize.height));
  }

  const style = root.getAttribute("style") ?? "";
  if (/max-width\s*:/i.test(style)) {
    root.setAttribute(
      "style",
      style.replace(/max-width\s*:\s*[^;]+;?/gi, "").trim(),
    );
  }
}

const FALLBACK_IMAGE_WIDTH = 800;
const FALLBACK_IMAGE_HEIGHT = 600;

const MIN_PIXEL_SIDE = 1;

/** Width or height in pixels. A fractional viewBox is not a pixel size. */
export function wholeImagePixels(value: number, fallback: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return fallback;
  }
  return Math.max(MIN_PIXEL_SIDE, Math.round(value));
}

/**
 * CSS box of the root svg, the rectangle the preview actually scales.
 * Width and height attributes win over the viewBox: a viewBox origin or a
 * tighter content box must not change how big the element is on screen.
 */
export function parseSvgCssSize(
  svg: string,
  fallback: { width: number; height: number },
): { width: number; height: number } {
  if (!svg.includes("<svg")) {
    return fallback;
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(svg, "image/svg+xml");
  const root = doc.documentElement;
  if (root.tagName.toLowerCase() !== "svg") {
    return fallback;
  }

  const width = parsePositiveLength(root.getAttribute("width"));
  const height = parsePositiveLength(root.getAttribute("height"));
  const viewBox = parseViewBoxSize(root.getAttribute("viewBox"));
  return {
    width: width ?? viewBox?.width ?? fallback.width,
    height: height ?? viewBox?.height ?? fallback.height,
  };
}

export function parseSvgSize(svg: string): { width: number; height: number } {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svg, "image/svg+xml");
  const root = doc.documentElement;
  if (root.tagName.toLowerCase() !== "svg") {
    return { width: FALLBACK_IMAGE_WIDTH, height: FALLBACK_IMAGE_HEIGHT };
  }

  const width = parsePositiveLength(root.getAttribute("width"));
  const height = parsePositiveLength(root.getAttribute("height"));
  // Два пиксельных размера — это CSS-кадр. viewBox может быть вдвое меньше.
  if (width !== null && height !== null) {
    return {
      width: wholeImagePixels(width, FALLBACK_IMAGE_WIDTH),
      height: wholeImagePixels(height, FALLBACK_IMAGE_HEIGHT),
    };
  }

  const viewBoxSize = parseViewBoxSize(root.getAttribute("viewBox"));
  if (viewBoxSize) {
    return {
      width: wholeImagePixels(viewBoxSize.width, FALLBACK_IMAGE_WIDTH),
      height: wholeImagePixels(viewBoxSize.height, FALLBACK_IMAGE_HEIGHT),
    };
  }

  return {
    width: wholeImagePixels(width ?? Number.NaN, FALLBACK_IMAGE_WIDTH),
    height: wholeImagePixels(height ?? Number.NaN, FALLBACK_IMAGE_HEIGHT),
  };
}

export function applySvgSize(svg: string, size: ImageSize): string {
  if (!svg.includes("<svg")) {
    return svg;
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(svg, "image/svg+xml");
  const root = doc.documentElement;
  if (root.tagName.toLowerCase() !== "svg") {
    return svg;
  }

  const width = Math.max(1, Math.round(positiveSide(size.width, MIN_IMAGE_SIDE)));
  const height = Math.max(1, Math.round(positiveSide(size.height, MIN_IMAGE_SIDE)));

  root.setAttribute("width", String(width));
  root.setAttribute("height", String(height));

  if (!parseViewBoxSize(root.getAttribute("viewBox"))) {
    root.setAttribute("viewBox", `0 0 ${width} ${height}`);
  }

  return new XMLSerializer().serializeToString(root);
}
