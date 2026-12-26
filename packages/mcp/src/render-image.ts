import { DiagramImageError } from "./diagram-image-error.js";
import { renderChromePng, renderChromeSvg } from "./chrome-renderer.js";
import { renderGraphmlSvg } from "./graphml-svg.js";
import { rasterizeSvg } from "./rasterize-svg.js";
import { renderStructurizrSvg } from "./vendor/structurizr-renderer.js";
import {
  MAX_RENDER_BYTES,
  PNG_MIME_TYPE,
  RENDER_TIMEOUT_MS,
  SVG_MIME_TYPE,
} from "./render-limits.js";
import { renderWiremarkSvg } from "./wiremark-svg.js";

const SVG_SIGNATURE_RE = /<svg[\s>]/;

export interface DiagramImage {
  mimeType: typeof PNG_MIME_TYPE | typeof SVG_MIME_TYPE;
  base64: string;
  /** Optional vector original, attached best-effort alongside a raster preview. */
  svg?: DiagramSvg;
}

/** Vector original returned together with a raster preview for download/edit. */
export interface DiagramSvg {
  mimeType: typeof SVG_MIME_TYPE;
  base64: string;
}

/** Diagram source may also be delivered as raw SVG (server GET endpoint). */
export type DiagramImageFormat = "png" | "svg";

export interface RenderOptions {
  /** Defaults to "png" so existing callers keep current behaviour. */
  imageFormat?: DiagramImageFormat;
}

export interface RenderDependencies {
  renderGraphmlSvg: (source: string) => string;
  renderWiremarkSvg: (source: string) => string;
  rasterizeSvg: (svg: string) => Uint8Array;
  renderChromeSvg: (type: string, source: string) => Promise<string>;
  /** Draws browser-made SVG: resvg skips foreignObject, so labels would vanish. */
  renderChromePng: (svg: string) => Promise<Uint8Array>;
  renderStructurizrSvg?: (source: string) => Promise<string>;
}

export function createDefaultRenderDependencies(): RenderDependencies {
  return {
    renderGraphmlSvg,
    renderWiremarkSvg,
    rasterizeSvg,
    renderChromeSvg: (type, source) => renderChromeSvg(type as never, source),
    renderChromePng,
    renderStructurizrSvg,
  };
}

function assertSize(bytes: Uint8Array): void {
  if (bytes.byteLength > MAX_RENDER_BYTES) {
    throw new DiagramImageError("Rendered image is too large");
  }
}

function toBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}

function svgImage(svg: string): DiagramImage {
  if (!SVG_SIGNATURE_RE.test(svg)) {
    throw new DiagramImageError("Renderer did not return an SVG image");
  }
  return { mimeType: SVG_MIME_TYPE, base64: toBase64(Buffer.from(svg, "utf8")) };
}

function pngImage(bytes: Uint8Array): DiagramImage {
  if (!PNG_SIGNATURE_BYTES.every((byte, i) => bytes[i] === byte)) {
    throw new DiagramImageError("Renderer did not return a PNG image");
  }
  return { mimeType: PNG_MIME_TYPE, base64: toBase64(bytes) };
}

const PNG_SIGNATURE_BYTES = Uint8Array.from([0x89, 0x50, 0x4e, 0x47]);

/**
 * All rendering is local: headless Chromium for plantuml/mermaid/d2/structurizr,
 * in-process engines for graphml/wiremark. Network renderers (kroki.io,
 * mermaid.ink) were removed deliberately — diagram sources must never leave
 * the machine.
 */
async function renderChrome(
  deps: RenderDependencies,
  format: string,
  source: string,
  imageFormat: DiagramImageFormat,
): Promise<DiagramImage> {
  let svg: string;
  try {
    if (format === "structurizr") {
      const render = deps.renderStructurizrSvg ?? createDefaultRenderDependencies().renderStructurizrSvg!;
      svg = await withTimeout(render(source), RENDER_TIMEOUT_MS, format);
    } else {
      svg = await withTimeout(deps.renderChromeSvg(format, source), RENDER_TIMEOUT_MS, format);
    }
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new DiagramImageError(`Local ${format} renderer failed: ${detail}`);
  }

  if (imageFormat === "svg") {
    return svgImage(svg);
  }

  let bytes: Uint8Array;
  try {
    bytes = await withTimeout(deps.renderChromePng(svg), RENDER_TIMEOUT_MS, `${format} PNG`);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new DiagramImageError(`Rasterization failed: ${detail}`);
  }
  assertSize(bytes);
  const image = pngImage(bytes);
  image.svg = { mimeType: SVG_MIME_TYPE, base64: toBase64(Buffer.from(svg, "utf8")) };
  return image;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} render timed out after ${ms}ms`));
    }, ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function renderLocalSvg(
  svg: string,
  deps: RenderDependencies,
  imageFormat: DiagramImageFormat,
): DiagramImage {
  if (imageFormat === "svg") {
    return svgImage(svg);
  }
  const bytes = deps.rasterizeSvg(svg);
  assertSize(bytes);
  const image = pngImage(bytes);
  image.svg = { mimeType: SVG_MIME_TYPE, base64: toBase64(Buffer.from(svg, "utf8")) };
  return image;
}

export async function renderDiagramImage(
  format: string,
  source: string,
  deps: RenderDependencies = createDefaultRenderDependencies(),
  options: RenderOptions = {},
): Promise<DiagramImage> {
  const imageFormat = options.imageFormat ?? "png";
  const trimmed = source.trim();
  if (!trimmed) {
    throw new DiagramImageError("Diagram source is empty");
  }

  switch (format) {
    case "plantuml":
    case "structurizr":
    case "mermaid":
    case "d2":
      return renderChrome(deps, format, trimmed, imageFormat);
    case "graphml":
      return renderLocalSvg(deps.renderGraphmlSvg(trimmed), deps, imageFormat);
    case "wiremark":
      return renderLocalSvg(deps.renderWiremarkSvg(trimmed), deps, imageFormat);
    default:
      throw new DiagramImageError(`No image renderer for ${format}`);
  }
}
