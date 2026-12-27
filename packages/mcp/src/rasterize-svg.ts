import { Resvg } from "@resvg/resvg-js";
import { DiagramImageError } from "./diagram-image-error.js";
import { previewScale, svgNaturalSize } from "./preview-size.js";
import { PREVIEW_BACKGROUND } from "./render-limits.js";

/**
 * In-process rasterizer for GraphML and WireMark. It does not draw
 * `foreignObject`, so Chromium-rendered diagrams go through snapshotSvg.
 */
export function rasterizeSvg(svg: string): Uint8Array {
  if (!svg.includes("<svg")) {
    throw new DiagramImageError("Renderer returned an empty SVG");
  }

  try {
    const image = new Resvg(svg, {
      fitTo: { mode: "zoom", value: previewScale(svgNaturalSize(svg)) },
      background: PREVIEW_BACKGROUND,
      font: { loadSystemFonts: true },
    });
    return image.render().asPng();
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new DiagramImageError(`SVG rasterization failed: ${detail}`);
  }
}
