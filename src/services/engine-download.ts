import type { DiagramFormat } from "@/constants/diagram-format-ids";
import { detectType, firstMeaningfulLine } from "@/services/mermaid/ext/registry";

/** Таблицу кладёт в index.html сборка (scripts/lib/engine-files.mjs). */
export interface EngineFileTable {
  /** Адрес и размер без сжатия. */
  files: [string, number][];
  groups: Record<string, number[]>;
}

declare global {
  interface Window {
    __c2gEngineFiles?: EngineFileTable;
  }
}

export interface EngineDownloadProgress {
  /** Доля скачанного, от 0 до 1. */
  ratio: number;
  /** Связь оборвалась, файл запрашивается ещё раз. */
  retrying: boolean;
}

/** Файла больше нет на сервере: страница открыта ещё до выпуска новой версии. */
export class EngineFileMissingError extends Error {}

const RETRY_DELAYS_MS = [500, 2000, 5000];
/** Мобильная сеть умеет молча замолчать: без этого файл ждали бы вечно. */
const STALL_TIMEOUT_MS = 15_000;
/** Почти скачанный фоновый файл выгоднее дотянуть, чем бросить. */
const KEEP_BACKGROUND_RATIO = 0.6;

interface FileDownload {
  url: string;
  size: number;
  loaded: number;
  done: boolean;
  retrying: boolean;
  background: boolean;
  /** Сколько диаграмм на экране ждут этот файл. */
  waiters: number;
  controller: AbortController | null;
  promise: Promise<void> | null;
}

const downloads = new Map<string, FileDownload>();
const listeners = new Set<() => void>();
let foregroundCount = 0;
let foregroundIdle: (() => void)[] = [];

/** Раскладка Mermaid по умолчанию. Весит больше самого Mermaid. */
const ELK = "elk";
const DAGRE = "dagre";
const DAGRE_REQUEST = /\blayout["']?\s*:\s*["']?dagre\b/;
/** Чанки Mermaid, без которых не нарисовать диаграмму этого типа. */
const MERMAID_CHUNKS: [RegExp, string[]][] = [
  [/^(graph|flowchart)/, ["flowDiagram", ELK]],
  [/^sequencediagram/, ["sequenceDiagram"]],
  [/^classdiagram/, ["classDiagram-v2", ELK]],
  [/^statediagram/, ["stateDiagram-v2", ELK]],
  [/^erdiagram/, ["erDiagram", ELK]],
  [/^requirement/, ["requirementDiagram", ELK]],
  [/^gantt/, ["ganttDiagram"]],
  [/^pie/, ["pieDiagram"]],
  [/^journey/, ["journeyDiagram"]],
  [/^gitgraph/, ["gitGraphDiagram"]],
  [/^mindmap/, ["mindmap-definition", "cose-bilkent"]],
  [/^timeline/, ["timeline-definition"]],
  [/^sankey/, ["sankeyDiagram"]],
  [/^xychart/, ["xychartDiagram"]],
  [/^quadrant/, ["quadrantDiagram"]],
  [/^block/, ["blockDiagram"]],
  [/^architecture/, ["architectureDiagram"]],
  [/^c4/, ["c4Diagram"]],
  [/^kanban/, ["kanban-definition"]],
];

function mermaidDeclaration(source: string): string {
  // Перед типом может стоять шапка `---` с настройками и обёртка ```mermaid.
  const body = source
    .replace(/^\s*```\w*\s*\n/, "")
    .replace(/^\s*---\s*\n[\s\S]*?\n---\s*(?:\n|$)/, "");
  return firstMeaningfulLine(body).toLowerCase();
}

/** Группы файлов из таблицы, нужные для этой диаграммы. */
export function engineFileGroupsFor(format: DiagramFormat, source: string): string[] {
  switch (format) {
    case "plantuml":
    case "structurizr":
      return ["plantuml"];
    case "d2":
    case "wiremark":
      return [format];
    case "mermaid": {
      const extension = detectType(source);
      if (extension) {
        return ["mermaid-ext", `mermaid-ext:${extension}`];
      }
      const declaration = mermaidDeclaration(source);
      const layout = DAGRE_REQUEST.test(source) ? DAGRE : ELK;
      const chunks = (
        MERMAID_CHUNKS.find(([type]) => type.test(declaration))?.[1] ?? []
      ).map((name) => (name === ELK ? layout : name));
      return ["mermaid", "mermaid-ext", ...chunks.map((name) => `mermaid:${name}`)];
    }
    default:
      return [];
  }
}

function filesOf(groups: readonly string[]): FileDownload[] {
  const table = typeof window === "undefined" ? undefined : window.__c2gEngineFiles;
  if (!table || window.location.protocol === "file:") {
    return [];
  }
  const indexes = new Set(groups.flatMap((group) => table.groups[group] ?? []));
  return [...indexes].map((index) => {
    const [file, size] = table.files[index]!;
    const url = new URL(`./${file}`, document.baseURI).href;
    let download = downloads.get(url);
    if (!download) {
      download = {
        url,
        size,
        loaded: 0,
        done: false,
        retrying: false,
        background: true,
        waiters: 0,
        controller: null,
        promise: null,
      };
      downloads.set(url, download);
    }
    return download;
  });
}

function notify(): void {
  listeners.forEach((listener) => listener());
}

/** Читает файл до конца: он оседает в кэше, откуда его возьмёт import(). */
async function readFile(file: FileDownload): Promise<void> {
  const controller = new AbortController();
  file.controller = controller;
  file.loaded = 0;
  let stall: ReturnType<typeof setTimeout> | undefined;
  const watchStall = () => {
    clearTimeout(stall);
    stall = setTimeout(() => controller.abort(), STALL_TIMEOUT_MS);
  };
  try {
    watchStall();
    const response = await fetch(file.url, {
      signal: controller.signal,
      credentials: "same-origin",
      priority: file.background ? "low" : "auto",
    } as RequestInit);
    const type = response.headers.get("Content-Type") ?? "";
    if (response.status === 404 || (response.ok && type.includes("text/html"))) {
      throw new EngineFileMissingError(file.url);
    }
    if (!response.ok) {
      throw new Error(`${file.url}: ${response.status}`);
    }
    const reader = response.body?.getReader();
    if (!reader) {
      await response.arrayBuffer();
      return;
    }
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        return;
      }
      watchStall();
      file.retrying = false;
      file.loaded = Math.min(file.size, file.loaded + value.byteLength);
      notify();
    }
  } finally {
    clearTimeout(stall);
    file.controller = null;
  }
}

async function downloadWithRetries(file: FileDownload): Promise<void> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      await readFile(file);
      file.done = true;
      file.loaded = file.size;
      return;
    } catch (error) {
      const delay = RETRY_DELAYS_MS[attempt];
      // Фоновую загрузку повторит её владелец, когда сеть освободится.
      if (error instanceof EngineFileMissingError || file.background || delay === undefined) {
        throw error;
      }
      file.retrying = true;
      notify();
      await new Promise((resolve) => setTimeout(resolve, delay));
    } finally {
      notify();
    }
  }
}

function startDownload(file: FileDownload, background: boolean): Promise<void> {
  if (file.done) {
    return Promise.resolve();
  }
  if (!background) {
    file.background = false;
  }
  if (!file.promise) {
    file.background = background;
    file.promise = downloadWithRetries(file).finally(() => {
      file.promise = null;
      file.retrying = false;
    });
  }
  return file.promise;
}

/** Фоновые загрузки отбирают сеть у движка, которого человек уже ждёт. */
function pauseBackground(needed: FileDownload[]): void {
  for (const file of downloads.values()) {
    if (
      file.background &&
      file.controller &&
      !needed.includes(file) &&
      file.loaded < file.size * KEEP_BACKGROUND_RATIO
    ) {
      file.controller.abort();
    }
  }
}

/**
 * Качает файлы движка в кэш браузера, все сразу. После этого import()
 * и <script> берут их без сети. Без таблицы (разработка, файл на диске)
 * ничего не делает: движок загрузится обычным путём. `signal` сообщает, что
 * диаграмму больше не ждут: недокачанное уходит в фон и уступает сеть.
 */
export async function downloadEngineFiles(
  groups: readonly string[],
  onProgress?: (progress: EngineDownloadProgress) => void,
  signal?: AbortSignal,
): Promise<void> {
  const files = filesOf(groups);
  if (files.every((file) => file.done)) {
    return;
  }
  const total = files.reduce((sum, file) => sum + file.size, 0);
  const report = () =>
    onProgress?.({
      ratio: files.reduce((sum, file) => sum + file.loaded, 0) / total,
      retrying: files.some((file) => file.retrying),
    });

  let giveUp = () => {};
  const abandoned = new Promise<never>((_, reject) => {
    giveUp = () => reject(new DOMException("Not needed any more", "AbortError"));
  });
  signal?.addEventListener("abort", giveUp);
  foregroundCount += 1;
  files.forEach((file) => (file.waiters += 1));
  listeners.add(report);
  try {
    pauseBackground(files);
    report();
    await Promise.race([
      Promise.all(files.map((file) => startDownload(file, false))),
      abandoned,
    ]);
  } finally {
    signal?.removeEventListener("abort", giveUp);
    files.forEach((file) => {
      file.waiters -= 1;
      file.background = file.waiters === 0;
    });
    if (signal?.aborted) {
      pauseBackground([]);
    }
    listeners.delete(report);
    foregroundCount -= 1;
    if (foregroundCount === 0) {
      foregroundIdle.forEach((resume) => resume());
      foregroundIdle = [];
    }
  }
}

/** То же самое заранее: уступает сеть загрузкам, которых человек ждёт. */
export async function downloadEngineFilesInBackground(
  groups: readonly string[],
): Promise<void> {
  const files = filesOf(groups);
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
    if (foregroundCount > 0) {
      await new Promise<void>((resolve) => foregroundIdle.push(resolve));
    }
    const results = await Promise.allSettled(files.map((file) => startDownload(file, true)));
    if (results.every((result) => result.status === "fulfilled")) {
      return;
    }
  }
}
