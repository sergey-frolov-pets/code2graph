import { chromium, type Browser, type Page } from "playwright-core";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import http from "node:http";
import { previewScale, svgNaturalSize } from "./preview-size.js";
import { PREVIEW_BACKGROUND } from "./render-limits.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const CHROMIUM_ENV = "CODE2GRAPH_CHROMIUM_PATH";

/** Types rendered by the shared headless-Chromium runtime. */
export type ChromeDiagramType = "plantuml" | "mermaid" | "d2" | "structurizr";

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

function appVersion(): string {
  const file = path.join(repoRoot(), "package.json");
  return (JSON.parse(fs.readFileSync(file, "utf-8")) as { version: string }).version;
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

const PLANTUML_LIB_DIR = path.join(repoRoot(), "public", "plantuml-lib");

/** Static file inside `root`, or null when the request path leaves it. */
function resolveInside(root: string, relative: string): string | null {
  const file = path.resolve(root, relative);
  return file.startsWith(root + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()
    ? file
    : null;
}

/** Diagram sources must not reach the network, even through images in labels. */
async function blockForeignRequests(page: Page, origin: string | null): Promise<void> {
  await page.route(
    (url) => /^(https?|wss?|ftp):$/.test(url.protocol) && url.origin !== origin,
    (route) => route.abort(),
  );
}

let activeBrowser: Browser | null = null;
let pagePromise: Promise<Page> | null = null;
let snapshotPagePromise: Promise<Page> | null = null;
/** Snapshots share one page, so they run one after another. */
let snapshotTail: Promise<unknown> = Promise.resolve();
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
      __MERMAID_EXT__: "true",
      __APP_VERSION__: JSON.stringify(appVersion()),
      // import.meta.env.* (vite) в браузерном бандле: прод-режим, база "/",
      "import.meta.env.BASE_URL": '"/"',
      "import.meta.env.DEV": "false",
      "import.meta.env.PROD": "true",
      "import.meta.env": "{}",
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
      snapshotPagePromise = null;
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
      // C4, ArchiMate and sprite libraries for `!include` in PlantUML sources.
      const libMatch = /^\/plantuml-lib\/([^?#]+)/.exec(req.url ?? "");
      if (libMatch) {
        const filePath = resolveInside(PLANTUML_LIB_DIR, decodeURIComponent(libMatch[1]));
        if (!filePath) {
          res.statusCode = 404;
          res.end();
          return;
        }
        res.setHeader(
          "content-type",
          filePath.endsWith(".js") ? "application/javascript" : "text/plain; charset=utf-8",
        );
        fs.createReadStream(filePath).pipe(res);
        return;
      }
      res.setHeader("content-type", "text/html");
      res.end("<!doctype html><html><head></head><body></body></html>");
    });
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", () => resolve()),
    );
    const { port } = server.address() as { port: number };
    browser.once("disconnected", () => server.close());
    const origin = `http://127.0.0.1:${port}`;
    await blockForeignRequests(page, origin);
    await page.goto(`${origin}/`);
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
  const outcome = await page.evaluate(
    ({ type, source, dark }) =>
      (
        globalThis as unknown as {
          __render: (
            t: string,
            s: string,
            d: boolean,
          ) => Promise<{ svg: string } | { error: string }>;
        }
      ).__render(type, source, dark),
    { type, source, dark },
  );
  if ("error" in outcome) throw new Error(outcome.error);
  return outcome.svg;
}

async function getSnapshotPage(): Promise<Page> {
  await getPage();
  const browser = activeBrowser;
  if (!browser) throw new Error("browser has been closed");
  if (!snapshotPagePromise) {
    const created = (async () => {
      const page = await browser.newPage();
      await blockForeignRequests(page, null);
      await page.setContent(
        `<!doctype html><style>*{margin:0;padding:0}body{background:${PREVIEW_BACKGROUND}}img{display:block}</style><img>`,
      );
      return page;
    })();
    snapshotPagePromise = created;
    created.catch(() => {
      if (snapshotPagePromise === created) snapshotPagePromise = null;
    });
  }
  return snapshotPagePromise;
}

async function takeSnapshot(svg: string): Promise<Uint8Array> {
  const size = svgNaturalSize(svg);
  const scale = previewScale(size);
  const width = Math.max(1, Math.round(size.width * scale));
  const height = Math.max(1, Math.round(size.height * scale));
  const page = await getSnapshotPage();
  await page.setViewportSize({ width, height });
  // An SVG inside <img> runs no scripts and loads no external resources.
  await page.evaluate(
    async ({ svg, width, height }) => {
      const image = document.querySelector("img")!;
      image.style.width = `${width}px`;
      image.style.height = `${height}px`;
      const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
      image.src = url;
      try {
        await image.decode();
      } finally {
        URL.revokeObjectURL(url);
      }
    },
    { svg, width, height },
  );
  return page.screenshot({ type: "png" });
}

/**
 * PNG of an SVG drawn by Chromium itself. Mermaid puts labels into
 * `foreignObject`, which the in-process rasterizer silently drops.
 */
export async function snapshotSvg(svg: string): Promise<Uint8Array> {
  const run = snapshotTail.then(() => takeSnapshot(svg));
  snapshotTail = run.catch(() => undefined);
  return run;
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
  snapshotPagePromise = null;
  if (browser) {
    await browser.close().catch(() => undefined);
  }
}
