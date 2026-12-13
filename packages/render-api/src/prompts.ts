import { readFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import catalogJson from "../../shared/src/llm-page-catalog.json" with { type: "json" };

export interface LlmPageRecord {
  id: string;
  path: string;
  parent: string | null;
  language: string | null;
  diagramType: string | null;
  kind: "root" | "language" | "shared" | "card" | "subpage";
  keywords: readonly string[];
  sourceHints: readonly string[];
}

export const LLM_PAGES: readonly LlmPageRecord[] =
  catalogJson as readonly LlmPageRecord[];

const PAGE_BY_PATH = new Map(LLM_PAGES.map((page) => [page.path, page]));

export const PROMPT_ROLE = [
  "Role: You are an expert information architect and diagram-code author for the Code2Graph editor.",
  "Goal: produce diagram source code that the Code2Graph editor renders correctly.",
  "Reply with diagram source for the editor only. Do not return an image or an external renderer URL.",
].join(" ");

/** Directory holding the llm guide pages (defaults to the app sources inside the monorepo).
 * Test-only override: setPagesDirForTest. */
function pagesDir(): string {
  const here = fileURLToPath(new URL(".", import.meta.url));
  return (
    process.env.RENDER_API_PAGES_DIR ??
    resolve(here, "../../../src/services/llm/guides/pages")
  );
}

/** Test-only override of the pages directory. */
export function setPagesDirForTest(dir: string): void {
  process.env.RENDER_API_PAGES_DIR = dir;
}

export function readPageMarkdown(pagePath: string): string | null {
  const dir = pagesDir();
  if (!pagePath.endsWith(".md") || pagePath.includes("..")) {
    return null;
  }
  const full = join(dir, pagePath);
  if (!existsSync(full)) {
    return null;
  }
  return readFileSync(full, "utf8");
}

export function pagesForLanguage(language: string): LlmPageRecord[] {
  return LLM_PAGES.filter((page) => page.language === language);
}

/**
 * Resolve a page for a free-form user request, preferring the requested language.
 * Mirrors the app-side matcher: score by keyword hits and source hints.
 */
export function resolvePageForRequest(
  request: string,
  language: string | null,
): LlmPageRecord | null {
  const req = request.trim();
  if (!req) {
    return null;
  }
  const reqLower = req.toLowerCase();
  let best: { page: LlmPageRecord; score: number } | null = null;
  for (const page of LLM_PAGES) {
    if (page.kind !== "card" && page.kind !== "language") {
      continue;
    }
    if (language && page.language !== language) {
      continue;
    }
    let score = 0;
    for (const kw of page.keywords) {
      if (kw && reqLower.includes(kw.toLowerCase())) {
        score += kw.length <= 3 ? 2 : 4;
      }
    }
    for (const hint of page.sourceHints) {
      if (hint && reqLower.includes(hint.toLowerCase())) {
        score += 3;
      }
    }
    if (score > 0 && (!best || score > best.score)) {
      best = { page, score };
    }
  }
  return best ? best.page : null;
}

/** Build the final system-style prompt for a page: role + page markdown. */
export function buildPrompt(pagePath: string): {
  page: LlmPageRecord;
  prompt: string;
} | null {
  const page = PAGE_BY_PATH.get(pagePath);
  if (!page) {
    return null;
  }
  const markdown = readPageMarkdown(page.path);
  if (markdown === null) {
    return null;
  }
  return { page, prompt: `${PROMPT_ROLE}\n\n${markdown}` };
}
