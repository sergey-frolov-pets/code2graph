import { createServer, IncomingMessage, ServerResponse } from "node:http";
import { renderDiagramImage } from "../../mcp/src/render-image.js";
import { createTokenChecker } from "./auth.js";
import { decodeSourcePath } from "./encoding.js";
import {
  buildPrompt,
  pagesForLanguage,
  readPageMarkdown,
  resolvePageForRequest,
  LLM_PAGES,
} from "./prompts.js";

import {
  EXTENSION_FORMATS,
  MAX_URL_LENGTH,
  SUPPORTED_LANGUAGES,
  TOKEN_QUERY_PARAM,
  type OutputExtension,
  type RenderLanguage,
} from "./limits.js";

const SERVER_PORT = Number(process.env.RENDER_API_PORT ?? 8787);

interface ParseResult {
  language: RenderLanguage;
  extension: OutputExtension;
  source: string;
}

class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

function sendJson(res: ServerResponse, status: number, code: string, message: string): void {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify({ error: { code, message } }));
}

function sendPayload(res: ServerResponse, payload: unknown): void {
  res.writeHead(200, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "public, max-age=3600",
  });
  res.end(JSON.stringify(payload));
}

const SUPPORTED_PROMPT_LANGUAGES = Array.from(
  new Set(
    LLM_PAGES.filter((p) => p.language !== null).map((p) => p.language as string),
  ),
).sort();

function handlePrompts(url: URL, res: ServerResponse): void {
  const parts = url.pathname.split("/").filter(Boolean);
  // GET /prompts                       -> catalog overview
  // GET /prompts/{lang}                -> language index prompt
  // GET /prompts/{lang}?request=...    -> resolved page prompt for the request
  // GET /prompts/{lang}/{page}         -> concrete page prompt (id path without .md)
  if (parts.length === 1) {
    const catalog = SUPPORTED_PROMPT_LANGUAGES.map((lang) => ({
      language: lang,
      pages: pagesForLanguage(lang)
        .filter((p) => p.kind === "card" || p.kind === "language")
        .map((p) => ({ id: p.id, path: p.path, diagramType: p.diagramType })),
    }));
    sendPayload(res, { languages: catalog });
    return;
  }

  const language = parts[1];
  if (!SUPPORTED_PROMPT_LANGUAGES.includes(language)) {
    throw new HttpError(415, "unsupported_language", `no prompts for ${language}`);
  }

  const request = url.searchParams.get("request") ?? undefined;
  let pagePath: string | null = null;
  if (parts.length >= 3) {
    const wanted = `${parts.slice(1).join("/")}.md`;
    if (!LLM_PAGES.some((p) => p.path === wanted)) {
      throw new HttpError(404, "not_found", `no prompt page ${wanted}`);
    }
    pagePath = wanted;
  } else if (request) {
    const resolved = resolvePageForRequest(request, language);
    if (!resolved) {
      throw new HttpError(
        404,
        "prompt_not_resolved",
        `could not match request to a ${language} page; browse /prompts/${language} pages or use /prompts/${language}/{pageId}`,
      );
    }
    pagePath = resolved.path;
  } else {
    pagePath = `${language}/index.md`;
  }

  const built = buildPrompt(pagePath);
  if (!built) {
    throw new HttpError(404, "not_found", `prompt source for ${pagePath} is unavailable`);
  }
  sendPayload(res, {
    language: built.page.language,
    diagramType: built.page.diagramType,
    page: built.page.id,
    path: built.page.path,
    request: request ?? null,
    prompt: built.prompt,
  });
}


function sendImage(
  res: ServerResponse,
  mimeType: string,
  base64: string,
): void {
  res.writeHead(200, {
    "Content-Type": mimeType,
    "Cache-Control": "public, max-age=31536000, immutable",
  });
  res.end(Buffer.from(base64, "base64"));
}

function parseRequest(url: URL): ParseResult {
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new HttpError(400, "bad_request", "unsupported protocol");
  }
  if (url.href.length > MAX_URL_LENGTH) {
    throw new HttpError(413, "url_too_large", `URL exceeds ${MAX_URL_LENGTH} bytes`);
  }

  const parts = url.pathname.split("/").filter(Boolean);
  // expected: /render/{lang}/{encodedSource}.{ext}
  if (parts.length !== 3 || parts[0] !== "render") {
    throw new HttpError(404, "not_found", "expected /render/{lang}/{source}.{ext}");
  }
  const language = parts[1] as RenderLanguage;
  const file = parts[2];
  const dot = file.lastIndexOf(".");
  if (dot <= 0) {
    throw new HttpError(404, "not_found", "missing source or extension");
  }
  const extension = file.slice(dot + 1) as OutputExtension;
  if (!(extension in EXTENSION_FORMATS)) {
    throw new HttpError(415, "unsupported_format", `extension must be svg or png`);
  }
  if (!SUPPORTED_LANGUAGES.includes(language)) {
    throw new HttpError(415, "unsupported_language", `no renderer for ${language}`);
  }

  const encoded = file.slice(0, dot);
  let source: string;
  try {
    source = decodeSourcePath(encoded);
  } catch {
    throw new HttpError(422, "bad_source", "source is not decodable");
  }
  if (!source.trim()) {
    throw new HttpError(422, "bad_source", "diagram source is empty");
  }
  return { language, extension, source };
}

export function createRequestHandler(env: NodeJS.ProcessEnv = process.env) {
  const isValidToken = createTokenChecker(env);

  return async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
    try {
      const token = url.searchParams.get(TOKEN_QUERY_PARAM) ?? undefined;
      if (!isValidToken(token)) {
        throw new HttpError(401, "unauthorized", "missing or invalid token");
      }

      if (url.pathname === "/prompts" || url.pathname.startsWith("/prompts/")) {
        handlePrompts(url, res);
        return;
      }

      const { language, extension, source } = parseRequest(url);
      const image = await renderDiagramImage(language, source, undefined, {
        imageFormat: EXTENSION_FORMATS[extension],
      });
      sendImage(res, image.mimeType, image.base64);
    } catch (error) {
      if (error instanceof HttpError) {
        sendJson(res, error.status, error.code, error.message);
        return;
      }
      const detail = error instanceof Error ? error.message : String(error);
      sendJson(res, 502, "render_failed", detail.slice(0, 200));
    }
  };
}

export function startServer(port = SERVER_PORT): void {
  const server = createServer(createRequestHandler());
  server.listen(port, () => {
    console.log(`render-api listening on :${port}`);
  });
}

if (process.env.RENDER_API_SERVE === "1") {
  startServer();
}
