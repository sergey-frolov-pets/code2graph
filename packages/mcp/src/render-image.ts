import { DiagramImageError } from "./diagram-image-error.js";
import { renderGraphmlSvg } from "./graphml-svg.js";
import { encodeMermaidInkPath } from "./mermaid-ink.js";
import { rasterizeSvg } from "./rasterize-svg.js";
import {
  DEFAULT_KROKI_URL,
  DEFAULT_MERMAID_INK_URL,
  ERROR_BODY_LIMIT,
  JPEG_MIME_TYPE,
  JPEG_SIGNATURE,
  KROKI_URL_ENV,
  MAX_RENDER_BYTES,
  MERMAID_INK_MAX_URL_LENGTH,
  MERMAID_INK_URL_ENV,
  PNG_MIME_TYPE,
  PNG_SIGNATURE,
  RENDER_TIMEOUT_MS,
  SVG_MIME_TYPE,
} from "./render-limits.js";
import { renderWiremarkSvg } from "./wiremark-svg.js";

const KROKI_PNG_TYPES = {
  plantuml: "plantuml",
  structurizr: "structurizr",
} as const;

const KROKI_SVG_TYPES = {
  d2: "d2",
  plantuml: "plantuml",
  structurizr: "structurizr",
  mermaid: "mermaid",
} as const;

const SVG_SIGNATURE_RE = /<svg[\s>]/;

export interface DiagramImage {
  mimeType: typeof PNG_MIME_TYPE | typeof JPEG_MIME_TYPE | typeof SVG_MIME_TYPE;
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
  fetch: typeof fetch;
  krokiUrl: string;
  mermaidInkUrl: string;
  renderGraphmlSvg: (source: string) => string;
  renderWiremarkSvg: (source: string) => string;
  rasterizeSvg: (svg: string) => Uint8Array;
}

function trimBase(url: string): string {
  return url.trim().replace(/\/$/, "");
}

export function createDefaultRenderDependencies(): RenderDependencies {
  return {
    fetch: globalThis.fetch,
    krokiUrl: trimBase(process.env[KROKI_URL_ENV] ?? DEFAULT_KROKI_URL),
    mermaidInkUrl: trimBase(process.env[MERMAID_INK_URL_ENV] ?? DEFAULT_MERMAID_INK_URL),
    renderGraphmlSvg,
    renderWiremarkSvg,
    rasterizeSvg,
  };
}

function startsWith(bytes: Uint8Array, signature: readonly number[]): boolean {
  return signature.every((byte, index) => bytes[index] === byte);
}

function decodeSnippet(bytes: Uint8Array): string {
  const text = new TextDecoder()
    .decode(bytes.subarray(0, ERROR_BODY_LIMIT))
    .replace(/\s+/g, " ")
    .trim();
  return text || "empty response";
}

function assertSize(bytes: Uint8Array): void {
  if (bytes.byteLength > MAX_RENDER_BYTES) {
    throw new DiagramImageError("Rendered image is too large");
  }
}

async function readResponse(response: Response): Promise<Uint8Array> {
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!response.ok) {
    throw new DiagramImageError(
      `Render failed with ${response.status}: ${decodeSnippet(bytes)}`,
    );
  }
  assertSize(bytes);
  return bytes;
}

async function requestBytes(
  deps: RenderDependencies,
  url: string,
  init: RequestInit,
): Promise<{ bytes: Uint8Array; contentType: string }> {
  let response: Response;
  try {
    response = await deps.fetch(url, {
      ...init,
      signal: AbortSignal.timeout(RENDER_TIMEOUT_MS),
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new DiagramImageError(`Image request failed: ${detail}`);
  }

  const bytes = await readResponse(response);
  return {
    bytes,
    contentType: response.headers.get("content-type") ?? "",
  };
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
  if (!startsWith(bytes, PNG_SIGNATURE)) {
    throw new DiagramImageError("Renderer did not return a PNG image");
  }
  return { mimeType: PNG_MIME_TYPE, base64: toBase64(bytes) };
}

async function renderKrokiPng(
  deps: RenderDependencies,
  diagramType: string,
  source: string,
): Promise<DiagramImage> {
  const { bytes } = await requestBytes(
    deps,
    `${deps.krokiUrl}/${diagramType}/png`,
    {
      method: "POST",
      headers: { "Content-Type": "text/plain; charset=utf-8" },
      body: source,
    },
  );
  const image = pngImage(bytes);
  image.svg = await renderKrokiSvgOptional(deps, diagramType, source);
  return image;
}

async function renderKrokiSvgPng(
  deps: RenderDependencies,
  diagramType: string,
  source: string,
): Promise<DiagramImage> {
  const { bytes } = await requestBytes(
    deps,
    `${deps.krokiUrl}/${diagramType}/svg`,
    {
      method: "POST",
      headers: { "Content-Type": "text/plain; charset=utf-8" },
      body: source,
    },
  );
  const svg = new TextDecoder().decode(bytes);
  if (!svg.includes("<svg")) {
    throw new DiagramImageError(`${diagramType} renderer did not return SVG`);
  }
  const image = pngImage(deps.rasterizeSvg(svg));
  image.svg = { mimeType: SVG_MIME_TYPE, base64: toBase64(bytes) };
  return image;
}

/** Best-effort vector original from Kroki; never throws — preview must survive. */
async function renderKrokiSvgOptional(
  deps: RenderDependencies,
  diagramType: string,
  source: string,
): Promise<DiagramSvg | undefined> {
  try {
    const { bytes } = await requestBytes(
      deps,
      `${deps.krokiUrl}/${diagramType}/svg`,
      {
        method: "POST",
        headers: { "Content-Type": "text/plain; charset=utf-8" },
        body: source,
      },
    );
    const svg = new TextDecoder().decode(bytes);
    if (!svg.includes("<svg")) {
      return undefined;
    }
    return { mimeType: SVG_MIME_TYPE, base64: toBase64(bytes) };
  } catch {
    return undefined;
  }
}

async function renderMermaid(
  deps: RenderDependencies,
  source: string,
): Promise<DiagramImage> {
  const encoded = encodeMermaidInkPath(source);
  const url = `${deps.mermaidInkUrl}/img/${encoded}`;
  if (url.length > MERMAID_INK_MAX_URL_LENGTH) {
    throw new DiagramImageError("Diagram is too large for mermaid.ink");
  }

  const { bytes, contentType } = await requestBytes(deps, url, { method: "GET" });
  let image: DiagramImage;
  if (startsWith(bytes, PNG_SIGNATURE) || contentType.includes(PNG_MIME_TYPE)) {
    image = pngImage(bytes);
  } else if (startsWith(bytes, JPEG_SIGNATURE) || contentType.includes(JPEG_MIME_TYPE)) {
    if (!startsWith(bytes, JPEG_SIGNATURE)) {
      throw new DiagramImageError("mermaid.ink did not return a JPEG image");
    }
    image = { mimeType: JPEG_MIME_TYPE, base64: toBase64(bytes) };
  } else {
    throw new DiagramImageError("mermaid.ink did not return an image");
  }
  image.svg = await renderKrokiSvgOptional(deps, "mermaid", source);
  return image;
}

async function renderKrokiSvg(
  deps: RenderDependencies,
  diagramType: string,
  source: string,
): Promise<DiagramImage> {
  const { bytes } = await requestBytes(
    deps,
    `${deps.krokiUrl}/${diagramType}/svg`,
    {
      method: "POST",
      headers: { "Content-Type": "text/plain; charset=utf-8" },
      body: source,
    },
  );
  return svgImage(new TextDecoder().decode(bytes));
}

function renderLocalSvg(
  svg: string,
  deps: RenderDependencies,
  imageFormat: DiagramImageFormat,
): DiagramImage {
  if (imageFormat === "svg") {
    return svgImage(svg);
  }
  const image = pngImage(deps.rasterizeSvg(svg));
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
      return imageFormat === "svg"
        ? renderKrokiSvg(deps, KROKI_PNG_TYPES[format], trimmed)
        : renderKrokiPng(deps, KROKI_PNG_TYPES[format], trimmed);
    case "d2":
      if (imageFormat === "svg") {
        return renderKrokiSvg(deps, "d2", trimmed);
      }
      return renderKrokiSvgPng(deps, "d2", trimmed);
    case "mermaid":
      if (imageFormat === "svg") {
        return renderKrokiSvg(deps, KROKI_SVG_TYPES.mermaid, trimmed);
      }
      return renderMermaid(deps, trimmed);
    case "graphml":
      return renderLocalSvg(deps.renderGraphmlSvg(trimmed), deps, imageFormat);
    case "wiremark":
      return renderLocalSvg(deps.renderWiremarkSvg(trimmed), deps, imageFormat);
    default:
      throw new DiagramImageError(`No image renderer for ${format}`);
  }
}
