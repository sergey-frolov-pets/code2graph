// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const TABLE = {
  files: [
    ["assets/core.js", 100],
    ["assets/flow.js", 50],
    ["vendor/plantuml.js", 1000],
  ] as [string, number][],
  groups: { mermaid: [0], "mermaid:flowDiagram": [0, 1], plantuml: [2] },
};

type Chunk = number | "fail" | "hang";

/** Ответ, который отдаёт куски по команде и умеет обрываться. */
function streamed(chunks: Chunk[], signal?: AbortSignal | null): Response {
  const queue = [...chunks];
  return new Response(
    new ReadableStream({
      start(controller) {
        signal?.addEventListener("abort", () =>
          controller.error(new DOMException("aborted", "AbortError")),
        );
      },
      pull(controller) {
        const next = queue.shift();
        if (next === undefined) controller.close();
        else if (next === "fail") controller.error(new TypeError("network"));
        else if (next === "hang") return new Promise<void>(() => {});
        else controller.enqueue(new Uint8Array(next));
        return undefined;
      },
    }),
    { headers: { "Content-Type": "text/javascript" } },
  );
}

async function load() {
  vi.resetModules();
  return import("./engine-download");
}

describe("engine download", () => {
  const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
  const requested = () => fetchMock.mock.calls.map(([url]) => url.split("/").pop());

  beforeEach(() => {
    vi.useFakeTimers();
    window.__c2gEngineFiles = TABLE;
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    delete window.__c2gEngineFiles;
  });

  it("asks for everything at once and reports real bytes", async () => {
    const { downloadEngineFiles } = await load();
    fetchMock.mockImplementation(async (url) =>
      streamed(url.includes("core") ? [40, 60] : [50]),
    );
    const ratios: number[] = [];
    await downloadEngineFiles(["mermaid", "mermaid:flowDiagram"], (p) => ratios.push(p.ratio));
    expect(requested()).toEqual(["core.js", "flow.js"]);
    expect(ratios[0]).toBe(0);
    expect(ratios.at(-1)).toBe(1);
    expect(ratios).toEqual([...ratios].sort((a, b) => a - b));

    await downloadEngineFiles(["mermaid"]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("repeats a file when the connection drops or goes silent", async () => {
    const { downloadEngineFiles } = await load();
    const replies: Chunk[][] = [[40, "fail"], [40, "hang"], [100]];
    fetchMock.mockImplementation(async (_url, init) =>
      streamed(replies.shift()!, init?.signal),
    );
    const retries: boolean[] = [];
    const done = downloadEngineFiles(["mermaid"], (p) => retries.push(p.retrying));
    await vi.advanceTimersByTimeAsync(20_000);
    await done;
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(retries).toContain(true);
  });

  it("gives up after several attempts and can start again", async () => {
    const { downloadEngineFiles } = await load();
    fetchMock.mockRejectedValue(new TypeError("offline"));
    const failed = expect(downloadEngineFiles(["mermaid"])).rejects.toThrow("offline");
    await vi.advanceTimersByTimeAsync(20_000);
    await failed;

    fetchMock.mockImplementation(async () => streamed([100]));
    await downloadEngineFiles(["mermaid"]);
  });

  it("does not repeat a file that a new release removed", async () => {
    const { downloadEngineFiles, EngineFileMissingError } = await load();
    fetchMock.mockResolvedValue(new Response("", { status: 404 }));
    await expect(downloadEngineFiles(["mermaid"])).rejects.toBeInstanceOf(
      EngineFileMissingError,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("pauses background files while a diagram waits for its engine", async () => {
    const { downloadEngineFiles, downloadEngineFilesInBackground } = await load();
    let plantUmlCalls = 0;
    fetchMock.mockImplementation(async (url, init) => {
      if (!url.includes("plantuml")) return streamed([100], init?.signal);
      plantUmlCalls += 1;
      return streamed(plantUmlCalls === 1 ? [100, "hang"] : [1000], init?.signal);
    });
    const background = downloadEngineFilesInBackground(["plantuml"]);
    await vi.advanceTimersByTimeAsync(10);
    const signal = fetchMock.mock.calls[0]![1]!.signal!;
    await downloadEngineFiles(["mermaid"]);
    expect(signal.aborted).toBe(true);
    await background;
    expect(plantUmlCalls).toBe(2);
  });

  it("stops waiting for a format the visitor left", async () => {
    const { downloadEngineFiles } = await load();
    fetchMock.mockImplementation(async (_url, init) => streamed([100, "hang"], init?.signal));
    const left = new AbortController();
    const waiting = expect(
      downloadEngineFiles(["plantuml"], undefined, left.signal),
    ).rejects.toMatchObject({ name: "AbortError" });
    await vi.advanceTimersByTimeAsync(10);
    left.abort();
    await waiting;
    expect(fetchMock.mock.calls[0]![1]!.signal!.aborted).toBe(true);
  });

  it("picks the files of the diagram type", async () => {
    const { engineFileGroupsFor: groups } = await load();
    expect(groups("mermaid", "---\ntitle: x\n---\n%% c\nflowchart TD\nA-->B")).toEqual([
      "mermaid", "mermaid-ext", "mermaid:flowDiagram", "mermaid:elk",
    ]);
    expect(groups("mermaid", "%%{init: {'layout': 'dagre'}}%%\nerDiagram")).toContain(
      "mermaid:dagre",
    );
    expect(groups("mermaid", "waterfall\n  title x")).toEqual([
      "mermaid-ext", "mermaid-ext:waterfall",
    ]);
    expect(groups("structurizr", "workspace {}")).toEqual(["plantuml"]);
    expect(groups("graphml", "<graphml/>")).toEqual([]);
  });
});
