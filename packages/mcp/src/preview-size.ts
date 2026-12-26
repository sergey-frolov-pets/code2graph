import {
  MAX_PREVIEW_PIXELS,
  MAX_PREVIEW_SCALE,
  MAX_PREVIEW_SIDE_PX,
} from "./render-limits.js";

/** Масштаб PNG: до 2×, но в пределах площади и длины стороны. */
export function previewScale(width: number, height: number): number {
  return Math.min(
    MAX_PREVIEW_SCALE,
    Math.sqrt(MAX_PREVIEW_PIXELS / (width * height)),
    MAX_PREVIEW_SIDE_PX / Math.max(width, height),
  );
}
