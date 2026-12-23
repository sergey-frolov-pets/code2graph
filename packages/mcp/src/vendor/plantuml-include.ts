import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Заглушка вместо guard'а из PWA (в Node нет window/fetch по https).
function nodeIncludeGuard(url) {
  if (/^https?:\/\//i.test(url) && !url.includes("localhost")) {
    throw new Error("Remote includes are not allowed: " + url);
  }
  return true;
}




const INCLUDE_LINE_PATTERN =
  /^\s*!include(?:_once|url)?(?:\s+many)?\s+(.+?)\s*$/m;

const STDLIB_INCLUDE_PATTERN = /^<([^>]+)>$/;

export const PLANTUML_LIB_C4_BASE = "./plantuml-lib/C4/";

export const PLANTUML_LIB_ARCHIMATE_BASE = "./plantuml-lib/archimate/";

export const ARCHIMATE_INCLUDE_PATH = `${PLANTUML_LIB_ARCHIMATE_BASE}Archimate.puml`;

export const C4_INCLUDE_PATHS = {
  context: `${PLANTUML_LIB_C4_BASE}C4_Context.puml`,
  container: `${PLANTUML_LIB_C4_BASE}C4_Container.puml`,
  component: `${PLANTUML_LIB_C4_BASE}C4_Component.puml`,
  deployment: `${PLANTUML_LIB_C4_BASE}C4_Deployment.puml`,
  dynamic: `${PLANTUML_LIB_C4_BASE}C4_Dynamic.puml`,
  sequence: `${PLANTUML_LIB_C4_BASE}C4_Sequence.puml`,
} as const;

const includeCache = new Map<string, string>();

function stripIncludeQuotes(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

export function mapStdlibIncludePath(includePath: string): string {
  const stdlibMatch = STDLIB_INCLUDE_PATTERN.exec(includePath);
  if (!stdlibMatch) {
    return includePath;
  }

  const relativePath = stdlibMatch[1];
  const withExtension = relativePath.endsWith(".puml")
    ? relativePath
    : `${relativePath}.puml`;

  return `./plantuml-lib/${withExtension}`;
}

const PLANTUML_LIB_PREFIX = "./plantuml-lib/";

function isPlantUmlLibPath(path: string): boolean {
  return (
    path.startsWith(PLANTUML_LIB_PREFIX) ||
    path.startsWith("plantuml-lib/")
  );
}

export function resolvePlantUmlIncludeUrl(
  includePath: string,
  parentUrl?: string,
  appBaseUrl: string = typeof window !== "undefined"
    ? window.location.href
    : "http://localhost/",
): string {
  const mappedPath = mapStdlibIncludePath(includePath);

  if (/^https?:\/\//i.test(mappedPath)) {
    return mappedPath;
  }

  const baseUrl = isPlantUmlLibPath(mappedPath)
    ? appBaseUrl
    : (parentUrl ?? appBaseUrl);

  if (mappedPath.startsWith("./") || mappedPath.startsWith("../")) {
    return new URL(mappedPath, baseUrl).href;
  }

  return new URL(`./${mappedPath}`, baseUrl).href;
}

function resolveIncludeUrl(includePath: string, parentUrl?: string): string {
  return resolvePlantUmlIncludeUrl(includePath, parentUrl);
}

async function fetchIncludeContent(url) {
  const rel = url.replace(/^.*\/\/plantuml-lib\//, "plantuml-lib/");
  const file = path.join(__dirname, "plantuml-lib", rel);
  const cached = includeCache.get(url);
  if (cached !== undefined) return cached;
  if (!existsSync(file)) throw new Error("include not found: " + rel);
  const content = await readFile(file, "utf8");
  includeCache.set(url, content);
  return content;
}

async function resolveIncludesInSource(
  source: string,
  parentUrl: string | undefined,
  includedUrls: Set<string>,
  pageHref: string,
): Promise<string> {
  const lines = source.split(/\r\n|\r|\n/);
  const resolvedLines: string[] = [];

  for (const line of lines) {
    const match = INCLUDE_LINE_PATTERN.exec(line);
    if (!match) {
      resolvedLines.push(line);
      continue;
    }

    const includePath = stripIncludeQuotes(match[1]);
    const includeUrl = resolveIncludeUrl(includePath, parentUrl);
    const isOnce = /!include_once/.test(line);

    if (isOnce && includedUrls.has(includeUrl)) {
      continue;
    }

    includedUrls.add(includeUrl);
    const includedSource = await fetchIncludeContent(includeUrl, pageHref);
    const nested = await resolveIncludesInSource(
      includedSource,
      includeUrl,
      includedUrls,
      pageHref,
    );
    resolvedLines.push(nested);
  }

  return resolvedLines.join("\n");
}

export async function resolvePlantUmlIncludes(source: string): Promise<string> {
  if (!INCLUDE_LINE_PATTERN.test(source)) {
    return source;
  }

  return resolveIncludesInSource(
    source,
    undefined,
    new Set(),
    nodeIncludeGuard(),
  );
}

export function clearPlantUmlIncludeCache(): void {
  includeCache.clear();
}

