import { chromium, type Browser, type Page } from "playwright-core";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import http from "node:http";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const CHROMIUM_ENV = "CODE2GRAPH_CHROMIUM_PATH";

/** Types rendered by the shared headless-Chromium runtime. */
export type ChromeDiagramType = "plantuml" | "mermaid" | "d2";

export interface ChromeRenderOptions {
  dark?: boolean;
}

function findHeadlessShell(): string {
  const fromEnv = process.env[CHROMIUM_ENV];
  if (fromEnv) return fromEnv;

  const base = path.join(os.homedir(), ".cache", "ms-playwright");
  const dirs = fs
    .readdirSync(base)
    .filter((d) => d.startsWith("chromium_headless_shell-"))
    .sort();
  const latest = dirs[dirs.length - 1];
  if (!latest) {
    throw new Error(`headless shell not found in ${base}`);
  }
  return path.join(base, latest, "chrome-headless-shell-linux64", "chrome-headless-shell");
}

function repoRoot(): string {
  // packages/mcp/src → репозиторий (три уровня вверх)
  return path.resolve(__dirname, "../../..");
}

const ENTRY_PATH = path.resolve(__dirname, "../chrome-renderer-entry.ts");
const VIZ_GLOBAL_PATH = path.join(
  repoRoot(),
  "node_modules",
  "@plantuml",
  "core",
  "viz-global.js",
);
const PLANTUML_SCRIPT_PATH = path.join(
  repoRoot(),
  "node_modules",
  "@plantuml",
  "core",
  "plantuml.js",
);

// Аналог preparePlantUmlEngine из scripts/lib/single-html-core.mjs:
// plantuml.js экспортирует через ESM-экспорт — в браузере без модулей заменяем на global.
function preparePlantUmlEngine(source: string): string {
  // plantuml.js экспортирует ESM-секцией вида `export{C as render,D as renderToString}`
  // — внутренние имена (C, D) не годятся для global scope. Собираем window.PlantUML
  // с публичными именами (render, renderToString), как их ждёт загрузчик бандла.
  return source.replace(
    /export\s*\{([^}]*)\}/,
    (_all, names: string) => {
      const assignments = names
        .split(",")
        .map((n: string) => n.trim())
        .filter(Boolean)
        .map((n: string) => {
          const m = /^([\w$]+)(?:\s+as\s+([\w$]+))?$/.exec(n);
          if (!m) return "";
          const local = m[1];
          const exported = m[2] ?? m[1];
          return `window.PlantUML.${exported} = ${local};`;
        })
        .filter(Boolean)
        .join(" ");
      return `window.PlantUML = {}; ${assignments}`;
    },
  );
}

let activeBrowser: Browser | null = null;
let pagePromise: Promise<Page> | null = null;
let bundlePromise: Promise<string> | null = null;

async function buildBundle(): Promise<string> {
  const outfile = path.join(
    os.tmpdir(),
    `code2graph-chrome-render-${process.pid}.js`,
  );
  // tsconfig field-based paths: alias "@/..." → PWA src/ (repo root).
  await build({
    entryPoints: [ENTRY_PATH],
    bundle: true,
    write: true,
    outfile,
    platform: "browser",
    format: "iife",
    target: "es2020",
    tsconfig: path.resolve(__dirname, "../tsconfig.json"),
    // node:zlib — Node-only fallback в plantuml-encode.ts; в браузере не нужен.
    external: ["node:zlib"],
    define: {
      // Глобальные define-флаги PWA-кода (в проде задаются в vite.config.ts).
      __MERMAID_EXT__: "false",
      // import.meta.env.* (vite) в браузерном бандле: прод-режим, база "/",
      "import.meta.env.BASE_URL": '"/"',
      "import.meta.env.DEV": "false",
      "import.meta.env.PROD": "true",
    },
    logLevel: "silent",
  });
  return outfile;
}

async function createPage(): Promise<Page> {
  const browser = await chromium.launch({
    executablePath: findHeadlessShell(),
    args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
  });
  activeBrowser = browser;
  // A dead browser (crash, OOM kill) must not stay cached: the next render
  // starts a new one.
  browser.once("disconnected", () => {
    if (activeBrowser === browser) {
      activeBrowser = null;
      pagePromise = null;
    }
  });
  try {
    const page = await browser.newPage();
    // The tab can die on its own while the browser process survives.
    page.once("crash", () => void browser.close().catch(() => undefined));
    // D2 browser bundle spawns a Worker from a blob URL, which fails on
    // about:blank (null origin). Serve a real http origin instead.
    const server = http.createServer((req, res) => {
      const vendorMatch = /^\/vendor\/([\w.-]+)$/.exec(req.url ?? "");
      if (vendorMatch) {
        const filePath = path.join(
          repoRoot(),
          "node_modules",
          "@plantuml",
          "core",
          vendorMatch[1],
        );
        if (fs.existsSync(filePath)) {
          res.setHeader("content-type", "application/javascript");
          fs.createReadStream(filePath).pipe(res);
          return;
        }
      }
      res.setHeader("content-type", "text/html");
      res.end("<!doctype html><html><head></head><body></body></html>");
    });
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", () => resolve()),
    );
    const { port } = server.address() as { port: number };
    browser.once("disconnected", () => server.close());
    await page.goto(`http://127.0.0.1:${port}/`);
    // viz-global.js ставит window.Viz (Graphviz) — должен грузиться до bundle,
    // иначе PlantUML fallback на Smetana для dot-диаграмм.
    await page.addScriptTag({ path: VIZ_GLOBAL_PATH });
    await page.addScriptTag({
      content: preparePlantUmlEngine(fs.readFileSync(PLANTUML_SCRIPT_PATH, "utf-8")),
    });
    const bundlePath = await (bundlePromise ??= buildBundle());
    await page.addScriptTag({ path: bundlePath });
    return page;
  } catch (error) {
    await browser.close();
    throw error;
  }
}

async function getPage(): Promise<Page> {
  if (!pagePromise) {
    const created = createPage();
    pagePromise = created;
    // A failed launch must not be remembered as the answer for every call.
    created.catch(() => {
      if (pagePromise === created) pagePromise = null;
    });
  }
  return pagePromise;
}

function isClosedTargetError(error: unknown): boolean {
  return (
    error instanceof Error &&
    /has been closed|has crashed|target crashed|Target closed/i.test(error.message)
  );
}

async function evaluateRender(
  type: ChromeDiagramType,
  source: string,
  dark: boolean,
): Promise<string> {
  const page = await getPage();
  return page.evaluate(
    ({ type, source, dark }) =>
      (globalThis as unknown as { __render: (t: string, s: string, d: boolean) => Promise<string> }).__render(
        type,
        source,
        dark,
      ),
    { type, source, dark },
  );
}

/**
 * Renders a diagram to SVG in the shared headless Chromium. The browser is
 * launched lazily and kept warm between calls; on crash it is recreated.
 */
export async function renderChromeSvg(
  type: ChromeDiagramType,
  source: string,
  options: ChromeRenderOptions = {},
): Promise<string> {
  const dark = Boolean(options.dark);
  let svg: string;
  try {
    svg = await evaluateRender(type, source, dark);
  } catch (error) {
    if (!isClosedTargetError(error)) throw error;
    // The browser died under this render: once more on a fresh one.
    await closeChromeRenderer();
    svg = await evaluateRender(type, source, dark);
  }
  if (typeof svg !== "string" || !svg.includes("<svg")) {
    throw new Error(`${type} renderer did not return an SVG image`);
  }
  return svg;
}

/** Closes the shared browser. Used by tests and process shutdown. */
export async function closeChromeRenderer(): Promise<void> {
  const browser = activeBrowser;
  activeBrowser = null;
  pagePromise = null;
  if (browser) {
    await browser.close().catch(() => undefined);
  }
}
