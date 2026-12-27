import {
  PREVIEW_MAX_PIXELS,
  PREVIEW_MAX_SCALE,
  PREVIEW_MAX_SIDE_PX,
  PREVIEW_WIDTH_PX,
} from "./render-limits.js";

export interface SvgSize {
  width: number;
  height: number;
}

const SVG_OPEN_TAG = /<svg\b[^>]*>/i;
const VIEW_BOX = /\bviewBox=["']([^"']+)["']/i;
const FALLBACK_SIZE: SvgSize = { width: 640, height: 360 };

function readLength(tag: string, name: string): number {
  const match = new RegExp(`\\s${name}=["']([\\d.]+)(?:px)?["']`, "i").exec(tag);
  return match ? Number(match[1]) : Number.NaN;
}

/** Natural size of an SVG document: viewBox first, then width/height. */
export function svgNaturalSize(svg: string): SvgSize {
  const tag = SVG_OPEN_TAG.exec(svg)?.[0] ?? "";
  const viewBox = VIEW_BOX.exec(tag)?.[1].trim().split(/[\s,]+/).map(Number) ?? [];
  const candidates: SvgSize[] = [
    { width: viewBox[2], height: viewBox[3] },
    { width: readLength(tag, "width"), height: readLength(tag, "height") },
  ];
  return (
    candidates.find(({ width, height }) => width > 0 && height > 0) ?? FALLBACK_SIZE
  );
}

/**
 * Scale of the PNG preview. A narrow diagram is not stretched to the full
 * preview width: a 150px chain would become a PNG tens of thousands px tall.
 */
export function previewScale({ width, height }: SvgSize): number {
  return Math.min(
    PREVIEW_MAX_SCALE,
    PREVIEW_WIDTH_PX / width,
    PREVIEW_MAX_SIDE_PX / height,
    Math.sqrt(PREVIEW_MAX_PIXELS / (width * height)),
  );
}
