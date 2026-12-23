// Экспортировано из PWA structurizr-engine.ts: склейка SVG-диаграмм вертикально.
const DIAGRAM_STACK_GAP_PX = 32;
const DIAGRAM_FALLBACK_WIDTH_PX = 640;
const DIAGRAM_FALLBACK_HEIGHT_PX = 360;
const SVG_WIDTH_PATTERN = /\bwidth="([\d.]+)(?:px)?"/i;
const SVG_HEIGHT_PATTERN = /\bheight="([\d.]+)(?:px)?"/i;
const SVG_VIEW_BOX_PATTERN = /\bviewBox="([\d.\s-]+)"/i;
const XML_DECLARATION_PATTERN = /^\s*<\?xml[\s\S]*?\?>\s*/i;

function svgSize(svg: string): { width: number; height: number } {
  const viewBox = SVG_VIEW_BOX_PATTERN.exec(svg);
  if (viewBox) {
    const parts = viewBox[1].trim().split(/\s+/).map(Number);
    if (
      parts.length === 4 &&
      Number.isFinite(parts[2]) &&
      Number.isFinite(parts[3]) &&
      parts[2] > 0 &&
      parts[3] > 0
    ) {
      return { width: parts[2], height: parts[3] };
    }
  }
  const w = SVG_WIDTH_PATTERN.exec(svg);
  const h = SVG_HEIGHT_PATTERN.exec(svg);
  return {
    width: w ? Number(w[1]) || DIAGRAM_FALLBACK_WIDTH_PX : DIAGRAM_FALLBACK_WIDTH_PX,
    height: h ? Number(h[1]) || DIAGRAM_FALLBACK_HEIGHT_PX : DIAGRAM_FALLBACK_HEIGHT_PX,
  };
}

function stripXmlDeclaration(svg: string): string {
  return svg.replace(XML_DECLARATION_PATTERN, "");
}

function reframe(svg: string, width: number, height: number, offsetY: number): string {
  const body = stripXmlDeclaration(svg);
  return body.replace(/<svg([^>]*)>/, (_m, attrs: string) => {
    const sizeAttrs = ` width="${width}" height="${height}"`;
    const cleaned = attrs
      .replace(/\s*width="[^"]*"/, "")
      .replace(/\s*height="[^"]*"/, "")
      .replace(/\s*transform="[^"]*"/, "");
    return `<svg${cleaned}${sizeAttrs} transform="translate(0, ${offsetY})"`;
  });
}

export function stackDiagramSvgs(svgs: readonly string[], gapPx: number = DIAGRAM_STACK_GAP_PX): string {
  if (svgs.length === 1) {
    return svgs[0];
  }
  const sizes = svgs.map((s) => svgSize(s));
  const width = Math.max(...sizes.map((s) => s.width));
  const totalHeight =
    sizes.reduce((acc, s) => acc + s.height, 0) + gapPx * (svgs.length - 1);
  let offsetY = 0;
  const bodies = svgs.map((svg, i) => {
    const shifted = reframe(svg, sizes[i].width, sizes[i].height, offsetY);
    offsetY += sizes[i].height + gapPx;
    return shifted;
  });
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${totalHeight}" viewBox="0 0 ${width} ${totalHeight}">`,
    ...bodies,
    `</svg>`,
  ].join("\n");
}
