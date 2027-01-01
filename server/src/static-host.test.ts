import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { Hono } from "hono";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pickEncoding } from "./static-files.js";
import { registerStaticHost } from "./static-host.js";

const SCRIPT = "export const answer = 42;\n".repeat(200);

let root = "";
let app: Hono;

beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), "c2g-static-"));
  mkdirSync(path.join(root, "assets"));
  writeFileSync(path.join(root, "index.html"), "<!doctype html><p>shell</p>");
  writeFileSync(path.join(root, "assets", "app-1.js"), SCRIPT);
  writeFileSync(path.join(root, "pic.png"), Buffer.alloc(4096, 7));
  app = new Hono();
  registerStaticHost(app, root);
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

async function bytes(response: Response): Promise<Buffer> {
  return Buffer.from(await response.arrayBuffer());
}

describe("static host", () => {
  it("prefers brotli, falls back to gzip, then to plain", async () => {
    const get = (encoding?: string) =>
      app.request("/assets/app-1.js", {
        headers: encoding ? { "Accept-Encoding": encoding } : {},
      });

    const br = await get("gzip, deflate, br");
    expect(br.headers.get("Content-Encoding")).toBe("br");
    expect(br.headers.get("Vary")).toContain("Accept-Encoding");
    expect(br.headers.get("Cache-Control")).toContain("immutable");
    const packed = await bytes(br);
    expect(packed.length).toBeLessThan(SCRIPT.length / 5);
    expect(brotliDecompressSync(packed).toString()).toBe(SCRIPT);

    const gz = await get("gzip");
    expect(gz.headers.get("Content-Encoding")).toBe("gzip");
    expect(gunzipSync(await bytes(gz)).toString()).toBe(SCRIPT);

    const plain = await get();
    expect(plain.headers.get("Content-Encoding")).toBeNull();
    expect(await plain.text()).toBe(SCRIPT);
  });

  it("honours a refused encoding", () => {
    expect(pickEncoding("br;q=0, gzip")).toBe("gzip");
    expect(pickEncoding("br;q=0, *")).toBe("gzip");
    expect(pickEncoding("identity")).toBeNull();
    expect(pickEncoding(undefined)).toBeNull();
  });

  it("does not compress images", async () => {
    const response = await app.request("/pic.png", {
      headers: { "Accept-Encoding": "br" },
    });
    expect(response.headers.get("Content-Encoding")).toBeNull();
    expect((await bytes(response)).length).toBe(4096);
  });

  it("answers 304 until the file changes, then serves the new text", async () => {
    const file = path.join(root, "sw.js");
    writeFileSync(file, "a".repeat(2000));
    const first = await app.request("/sw.js", { headers: { "Accept-Encoding": "br" } });
    const etag = first.headers.get("ETag")!;
    expect(first.headers.get("Cache-Control")).toBe("no-cache");

    const same = await app.request("/sw.js", { headers: { "If-None-Match": etag } });
    expect(same.status).toBe(304);
    expect(await same.text()).toBe("");

    writeFileSync(file, "b".repeat(2000));
    utimesSync(file, new Date(), new Date(Date.now() + 5000));
    const next = await app.request("/sw.js", {
      headers: { "If-None-Match": etag, "Accept-Encoding": "br" },
    });
    expect(next.status).toBe(200);
    expect(brotliDecompressSync(await bytes(next)).toString()).toBe("b".repeat(2000));
  });

  it("serves the shell for app routes and keeps files outside the root closed", async () => {
    const shell = await app.request("/samples/mermaid-flow");
    expect(shell.status).toBe(200);
    expect(shell.headers.get("Content-Type")).toContain("text/html");
    expect((await app.request("/api/unknown")).status).toBe(404);
    expect((await app.request("/..%2f..%2fetc%2fpasswd")).status).toBe(400);
  });
});
