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

let browserPromise: Promise<Browser> | null = null;
let pagePromise: Promise<Page> | null = null;
let bundlePromise: Promise<string> | null = null;

async function buildBundle(): Promise<string> {
  const outfile = path.join(
    os.tmpdir(),
    `code2graph-chrome-render-${process.pid}.js`,
  );
  await build({
    entryPoints: [ENTRY_PATH],
    bundle: true,
    write: true,
    outfile,
    platform: "browser",
    format: "iife",
    target: "es2020",
    logLevel: "silent",
  });
  return outfile;
}

async function createPage(): Promise<Page> {
  const browser = await chromium.launch({
    executablePath: findHeadlessShell(),
    args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
  });
  const page = await browser.newPage();
  try {
    // D2 browser bundle spawns a Worker from a blob URL, which fails on
    // about:blank (null origin). Serve a real http origin instead.
    const server = http.createServer((_req, res) => {
      res.setHeader("content-type", "text/html");
      res.end("<!doctype html><html><head></head><body></body></html>");
    });
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", () => resolve()),
    );
    const { port } = server.address() as { port: number };
    page.once("close", () => server.close());
    await page.goto(`http://127.0.0.1:${port}/`);
    // viz-global.js ставит window.Viz (Graphviz) — должен грузиться до bundle,
    // иначе PlantUML fallback на Smetana для dot-диаграмм.
    await page.addScriptTag({ path: VIZ_GLOBAL_PATH });
    const bundlePath = await (bundlePromise ??= buildBundle());
    await page.addScriptTag({ path: bundlePath });
  } catch (error) {
    await browser.close();
    throw error;
  }
  return page;
}

async function getPage(): Promise<Page> {
  if (!pagePromise) {
    pagePromise = createPage();
  }
  return pagePromise;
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
  const page = await getPage();
  const svg = await page.evaluate(
    ({ type, source, dark }) =>
      (globalThis as unknown as { __render: (t: string, s: string, d: boolean) => Promise<string> }).__render(
        type,
        source,
        dark,
      ),
    { type, source, dark: Boolean(options.dark) },
  );
  if (typeof svg !== "string" || !svg.includes("<svg")) {
    throw new Error(`${type} renderer did not return an SVG image`);
  }
  return svg;
}

/** Closes the shared browser. Used by tests and process shutdown. */
export async function closeChromeRenderer(): Promise<void> {
  const browser = await browserPromise?.catch(() => null);
  browserPromise = null;
  pagePromise = null;
  bundlePromise = null;
  if (browser) {
    await browser.close();
  }
}
