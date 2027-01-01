import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import path from "node:path";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { Hono } from "hono";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pickEncoding } from "./static-files.js";
import { securityHeaders } from "./security-headers.js";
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
  app.use("*", securityHeaders());
  app.get("/api/ping", (context) => context.json({ ok: true }));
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

  it("lets the page run its own scripts and keeps the API policy strict", async () => {
    const policyOf = async (url: string, headers: Record<string, string> = {}) =>
      (await app.request(url, { headers })).headers.get("Content-Security-Policy")!;
    const inline =
      '\n  var origin = "https://stats.example.com";\n  script.dataset.goatcounter = origin;\n';
    writeFileSync(
      path.join(root, "page.html"),
      `<script src="./a.js"></script><script>${inline}</script>`,
    );
    const hash = createHash("sha256").update(inline).digest("base64");

    const response = await app.request("/page.html");
    const page = response.headers.get("Content-Security-Policy")!;
    const scripts = page.split("; ").find((rule) => rule.startsWith("script-src"))!;
    expect(scripts).toBe(
      `script-src 'self' 'unsafe-eval' 'sha256-${hash}' https://stats.example.com`,
    );
    // В собранном index.html есть <base href="/">.
    expect(page).toContain("base-uri 'self'");
    expect(page).toContain("worker-src 'self' blob:");
    expect(response.headers.get("X-Frame-Options")).toBe("DENY");
    expect(response.headers.get("Permissions-Policy")).toContain("microphone=(self)");

    // Ответ 304 обновляет заголовки в кеше браузера, политика обязана совпасть.
    const etag = response.headers.get("ETag")!;
    expect(await policyOf("/page.html", { "If-None-Match": etag })).toBe(page);

    expect(await policyOf("/assets/app-1.js")).toContain("script-src 'self'");
    expect(await policyOf("/api/ping")).toContain("default-src 'none'");
    expect(await policyOf("/api/ping")).not.toContain("script-src");
  });
});
