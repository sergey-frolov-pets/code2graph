import { chromium, type Browser, type Page } from "playwright-core";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import http from "node:http";
import { previewScale, svgNaturalSize } from "./preview-size.js";
import { PREVIEW_BACKGROUND, RENDER_TIMEOUT_MS } from "./render-limits.js";

// The same depth in src/ and in the built dist/: packages/mcp/<dir>.
const MCP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPO_DIR = path.resolve(MCP_DIR, "../..");
const RENDERER_DIR = path.join(MCP_DIR, "dist", "renderer");
const PLANTUML_CORE_DIR = path.join(REPO_DIR, "node_modules", "@plantuml", "core");
const PLANTUML_LIB_DIR = path.join(REPO_DIR, "public", "plantuml-lib");

const CHROMIUM_ENV = "CODE2GRAPH_CHROMIUM_PATH";

/** Types rendered by the shared headless-Chromium runtime. */
export type ChromeDiagramType = "plantuml" | "mermaid" | "d2" | "structurizr";

export interface ChromeRenderOptions {
  dark?: boolean;
  timeoutMs?: number;
}

/**
 * Every engine has a tab of its own, so a diagram that hangs one engine does
 * not hold up the others.
 */
type PageKey = "plantuml" | "mermaid" | "d2" | "snapshot";

const PAGE_BY_TYPE: Record<ChromeDiagramType, PageKey> = {
  plantuml: "plantuml",
  structurizr: "plantuml",
  mermaid: "mermaid",
  d2: "d2",
};

const IDLE_ENV = "CODE2GRAPH_BROWSER_IDLE_SEC";
const DEFAULT_BROWSER_IDLE_SEC = 600;

function browserIdleMs(): number {
  const raw = process.env[IDLE_ENV]?.trim();
  const seconds = raw ? Number(raw) : DEFAULT_BROWSER_IDLE_SEC;
  return (seconds >= 0 ? seconds : DEFAULT_BROWSER_IDLE_SEC) * 1_000;
}

/**
 * How long the browser and the D2 tab outlive the last diagram; 0 keeps them
 * open. The D2 tab goes first: it takes more memory than all the others.
 */
export const idleTimeouts = {
  browserMs: browserIdleMs(),
  d2Ms: 60_000,
};

/** Calls `onIdle` once nothing has been running for the given time. */
class IdleWatch {
  private active = 0;
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly timeoutMs: () => number,
    private readonly onIdle: () => void,
  ) {}

  async run<T>(task: () => Promise<T>): Promise<T> {
    this.active += 1;
    clearTimeout(this.timer);
    try {
      return await task();
    } finally {
      this.active -= 1;
      if (this.active === 0 && this.timeoutMs() > 0) {
        this.timer = setTimeout(this.onIdle, this.timeoutMs()).unref();
      }
    }
  }
}

const browserWatch = new IdleWatch(
  () => idleTimeouts.browserMs,
  () => void closeChromeRenderer(),
);
const d2Watch = new IdleWatch(
  () => idleTimeouts.d2Ms,
  () => void closePage("d2"),
);

interface Runtime {
  browser: Browser;
  origin: string;
  pages: Map<PageKey, Promise<Page>>;
}

let runtimePromise: Promise<Runtime> | null = null;
/** Snapshots share one page and its viewport, so they run one after another. */
let snapshotTail: Promise<unknown> = Promise.resolve();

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

async function ensureRendererBuild(): Promise<void> {
  // A runtime path keeps the build script out of the server bundle.
  const script = pathToFileURL(path.join(MCP_DIR, "scripts", "build.mjs")).href;
  const { ensureBuild } = (await import(script)) as { ensureBuild: () => Promise<void> };
  await ensureBuild();
}

const HTML = '<!doctype html><script type="module" src="/renderer/entry.js"></script>';

/** URL prefixes of the page server. The first directory that has the file wins. */
const STATIC_DIRS: ReadonlyArray<[prefix: string, dirs: string[]]> = [
  ["/renderer/", [RENDERER_DIR]],
  // The editor loads PlantUML from here; RENDERER_DIR has its prepared copy.
  ["/vendor/", [RENDERER_DIR, PLANTUML_CORE_DIR]],
  // C4, ArchiMate and sprite libraries for `!include`.
  ["/plantuml-lib/", [PLANTUML_LIB_DIR]],
];

function findStaticFile(pathname: string): string | null {
  for (const [prefix, dirs] of STATIC_DIRS) {
    if (!pathname.startsWith(prefix)) continue;
    for (const dir of dirs) {
      const file = path.resolve(dir, decodeURIComponent(pathname.slice(prefix.length)));
      if (file.startsWith(dir + path.sep) && fs.statSync(file, { throwIfNoEntry: false })?.isFile()) {
        return file;
      }
    }
  }
  return null;
}

/** Engines need a real http origin: D2 starts a worker, PlantUML fetches includes. */
async function startPageServer(): Promise<http.Server> {
  const server = http.createServer((req, res) => {
    const { pathname } = new URL(req.url ?? "/", "http://localhost");
    if (pathname === "/") {
      res.setHeader("content-type", "text/html; charset=utf-8");
      res.end(HTML);
      return;
    }
    const file = findStaticFile(pathname);
    if (!file) {
      res.statusCode = 404;
      res.end();
      return;
    }
    res.setHeader(
      "content-type",
      `${file.endsWith(".js") ? "text/javascript" : "text/plain"}; charset=utf-8`,
    );
    fs.createReadStream(file)
      .on("error", () => res.destroy())
      .pipe(res);
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  return server;
}

async function startRuntime(): Promise<Runtime> {
  const [, browser] = await Promise.all([
    ensureRendererBuild(),
    chromium.launch({
      executablePath: findHeadlessShell(),
      args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
    }),
  ]);
  try {
    const server = await startPageServer();
    browser.once("disconnected", () => {
      server.close();
      server.closeAllConnections();
    });
    const { port } = server.address() as { port: number };
    return { browser, origin: `http://127.0.0.1:${port}`, pages: new Map() };
  } catch (error) {
    await browser.close();
    throw error;
  }
}

async function getRuntime(): Promise<Runtime> {
  if (!runtimePromise) {
    const created = startRuntime();
    runtimePromise = created;
    const forget = (): void => {
      if (runtimePromise === created) runtimePromise = null;
    };
    // Neither a failed launch nor a dead browser (crash, OOM kill) may stay
    // cached: the next render starts a new one.
    created.then(({ browser }) => {
      browser.once("disconnected", forget);
      if (!browser.isConnected()) forget();
    }, forget);
  }
  return runtimePromise;
}

async function openPage({ browser, origin }: Runtime, key: PageKey): Promise<Page> {
  const page = await browser.newPage();
  // Diagram sources must not reach the network, even through images in labels.
  await page.route(
    (url) => /^(https?|wss?|ftp):$/.test(url.protocol) && url.origin !== origin,
    (route) => route.abort(),
  );
  if (key === "snapshot") {
    await page.setContent(
      `<!doctype html><style>*{margin:0;padding:0}body{background:${PREVIEW_BACKGROUND}}img{display:block}</style><img>`,
    );
    return page;
  }

  let loadError = "";
  page.on("pageerror", (error) => {
    loadError ||= error.message;
  });
  await page.goto(`${origin}/`);
  if (!(await page.evaluate(() => "__render" in globalThis))) {
    throw new Error(`renderer failed to load: ${loadError || "no entry script"}`);
  }
  return page;
}

async function getPage(runtime: Runtime, key: PageKey): Promise<Page> {
  const existing = runtime.pages.get(key);
  if (existing) return existing;

  const created = openPage(runtime, key);
  runtime.pages.set(key, created);
  const forget = (): void => {
    if (runtime.pages.get(key) === created) runtime.pages.delete(key);
  };
  created.then((page) => {
    page.once("close", forget);
    // The tab can die on its own while the browser process survives.
    page.once("crash", () => {
      forget();
      void page.close().catch(() => undefined);
    });
  }, forget);
  return created;
}

async function closePage(key: PageKey): Promise<void> {
  const runtime = await runtimePromise?.catch(() => null);
  const page = runtime?.pages.get(key);
  // Forgotten at once, so a new request does not pick a tab that is closing.
  runtime?.pages.delete(key);
  await page?.then((opened) => opened.close()).catch(() => undefined);
}

function isClosedTargetError(error: unknown): boolean {
  return (
    error instanceof Error &&
    /has been closed|has crashed|target crashed|Target closed/i.test(error.message)
  );
}

/** Runs a task in a tab; a tab that does not answer in time is thrown away. */
async function runOnPage<T>(
  key: PageKey,
  timeoutMs: number,
  task: (page: Page) => Promise<T>,
): Promise<T> {
  const page = await getPage(await getRuntime(), key);
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`${key} render timed out after ${timeoutMs}ms`));
      void page.close().catch(() => undefined);
    }, timeoutMs);
  });
  try {
    return await Promise.race([task(page), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** Repeats a task once when the browser or its tab died under it. */
async function runWithRecovery<T>(
  key: PageKey,
  timeoutMs: number,
  task: (page: Page) => Promise<T>,
): Promise<T> {
  const attempt = async (): Promise<T> => {
    try {
      return await runOnPage(key, timeoutMs, task);
    } catch (error) {
      if (!isClosedTargetError(error)) throw error;
      return runOnPage(key, timeoutMs, task);
    }
  };
  return browserWatch.run(() => (key === "d2" ? d2Watch.run(attempt) : attempt()));
}

/**
 * Renders a diagram to SVG in the shared headless Chromium. The browser is
 * launched on the first call, stays warm while diagrams keep coming and closes
 * after a pause; on crash it is recreated.
 */
export async function renderChromeSvg(
  type: ChromeDiagramType,
  source: string,
  options: ChromeRenderOptions = {},
): Promise<string> {
  const input = { type, source, dark: Boolean(options.dark) };
  const outcome = await runWithRecovery(
    PAGE_BY_TYPE[type],
    options.timeoutMs ?? RENDER_TIMEOUT_MS,
    (page) =>
      page.evaluate(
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
        input,
      ),
  );
  if ("error" in outcome) throw new Error(outcome.error);
  if (typeof outcome.svg !== "string" || !outcome.svg.includes("<svg")) {
    throw new Error(`${type} renderer did not return an SVG image`);
  }
  return outcome.svg;
}

async function takeSnapshot(page: Page, svg: string): Promise<Uint8Array> {
  const size = svgNaturalSize(svg);
  const scale = previewScale(size);
  const width = Math.max(1, Math.round(size.width * scale));
  const height = Math.max(1, Math.round(size.height * scale));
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
  const run = snapshotTail.then(() =>
    runWithRecovery("snapshot", RENDER_TIMEOUT_MS, (page) => takeSnapshot(page, svg)),
  );
  snapshotTail = run.catch(() => undefined);
  return run;
}

/** Closes the shared browser: after a pause, on process shutdown and in tests. */
export async function closeChromeRenderer(): Promise<void> {
  const closing = runtimePromise;
  runtimePromise = null;
  const runtime = await closing?.catch(() => null);
  await runtime?.browser.close().catch(() => undefined);
}
