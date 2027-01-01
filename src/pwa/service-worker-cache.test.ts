import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const ORIGIN = "https://site.test";
type Handler = (event: Record<string, unknown>) => void;

function startWorker(fetchFile: (url: string) => Response) {
  const handlers = new Map<string, Handler>();
  const stored = new Map<string, Response>();
  const cache = {
    match: async (url: string) => stored.get(url)?.clone(),
    put: async (url: string, response: Response) => void stored.set(url, response),
    keys: async () => [...stored.keys()].map((url) => ({ url })),
    delete: async (key: { url: string }) => stored.delete(key.url),
  };
  const network = vi.fn(async (request: { url: string }) => fetchFile(request.url));
  const source = readFileSync(path.join(process.cwd(), "public/sw.js"), "utf8");
  new Function("self", "caches", "fetch", source)(
    {
      location: { origin: ORIGIN },
      addEventListener: (type: string, handler: Handler) => handlers.set(type, handler),
    },
    { open: async () => cache },
    network,
  );

  async function load(file: string): Promise<Response | null> {
    let answer: Promise<Response> | null = null;
    const pending: Promise<unknown>[] = [];
    handlers.get("fetch")!({
      request: { url: ORIGIN + file, method: "GET" },
      respondWith: (value: Promise<Response>) => (answer = value),
      waitUntil: (value: Promise<unknown>) => pending.push(value),
    });
    const response = await answer;
    await Promise.all(pending);
    return response;
  }
  return { load, network, stored };
}

const script = () =>
  new Response("code", { headers: { "Content-Type": "text/javascript" } });

describe("service worker file cache", () => {
  let worker: ReturnType<typeof startWorker>;
  beforeEach(() => {
    worker = startWorker(script);
  });

  it("downloads an engine once and drops it when the version changes", async () => {
    await worker.load("/vendor/plantuml.js?v=1");
    const again = await worker.load("/vendor/plantuml.js?v=1");
    expect(await again!.text()).toBe("code");
    expect(worker.network).toHaveBeenCalledTimes(1);

    await worker.load("/vendor/plantuml.js?v=2");
    expect([...worker.stored.keys()]).toEqual([`${ORIGIN}/vendor/plantuml.js?v=2`]);
  });

  it("leaves pages and unversioned files to the browser", async () => {
    for (const file of ["/", "/index.html", "/vendor/plantuml.js", "/release.json"]) {
      expect(await worker.load(file)).toBeNull();
    }
  });

  it("does not keep a page served instead of a missing chunk", async () => {
    worker = startWorker(
      () => new Response("<html>", { headers: { "Content-Type": "text/html" } }),
    );
    await worker.load("/assets/App-De-2gYt4.js");
    expect(worker.stored.size).toBe(0);
  });
});
