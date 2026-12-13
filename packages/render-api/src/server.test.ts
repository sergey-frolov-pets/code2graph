import { deflateRawSync } from "node:zlib";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createRequestHandler } from "../src/server.js";
import { encodeSourcePath, decodeSourcePath } from "../src/encoding.js";
import { createTokenChecker } from "../src/auth.js";

function encode(source: string): string {
  return encodeSourcePath(source);
}

const fakeEnv = (tokens: string) => ({ RENDER_API_TOKENS: tokens });

function mockRes() {
  const headers: Record<string, string> = {};
  let status = 0;
  let body: Buffer | string = Buffer.alloc(0);
  return {
    headers,
    get status() {
      return status;
    },
    get body() {
      return body;
    },
    writeHead(s: number, h: Record<string, string>) {
      status = s;
      Object.assign(headers, h);
    },
    end(b?: Buffer | string) {
      if (b !== undefined) body = b;
    },
  };
}

test("encoding roundtrip", () => {
  const source = "graph TD; A-->B; B-->C;";
  assert.equal(decodeSourcePath(encode(source)), source);
});

test("encoding is url-safe", () => {
  const encoded = encode('graph TD; A["x/y+z"]-->B;');
  assert.ok(!/[+/=]/.test(encoded));
});

test("valid token passes, wrong rejected", () => {
  const check = createTokenChecker(fakeEnv("tok1,tok2"));
  assert.equal(check("tok1"), true);
  assert.equal(check("tok2"), true);
  assert.equal(check("nope"), false);
  assert.equal(check(undefined), false);
});

test("empty allow-list disables endpoint", () => {
  assert.equal(createTokenChecker(fakeEnv(""))("tok1"), false);
});

async function call(handler: ReturnType<typeof createRequestHandler>, path: string) {
  const res = mockRes();
  await handler({ url: path, headers: { host: "localhost" } } as never, res as never);
  return res;
}

const validSvgSource = encode("graph TD; A-->B;");

test("401 without token", async () => {
  const handler = createRequestHandler(fakeEnv("secret"));
  const res = await call(handler, `/render/mermaid/${validSvgSource}.svg`);
  assert.equal(res.status, 401);
});

test("401 with wrong token", async () => {
  const handler = createRequestHandler(fakeEnv("secret"));
  const res = await call(handler, `/render/mermaid/${validSvgSource}.svg?token=wrong`);
  assert.equal(res.status, 401);
});

test("413 for oversized URL", async () => {
  const handler = createRequestHandler(fakeEnv("secret"));
  // random bytes so deflate cannot compress the source below the limit
  const rnd = Array.from({ length: 20_000 }, () =>
    String.fromCharCode(97 + Math.floor(Math.random() * 26)),
  ).join("");
  const big = encode(rnd);
  assert.ok(big.length > 8_192, "encoded source should exceed MAX_URL_LENGTH");
  const res = await call(handler, `/render/mermaid/${big}.svg?token=secret`);
  assert.equal(res.status, 413);
});

test("422 for undecodable source", async () => {
  const handler = createRequestHandler(fakeEnv("secret"));
  const res = await call(handler, "/render/mermaid/!!!!not-base64!!!!.svg?token=secret");
  assert.equal(res.status, 422);
});

test("422 for empty source", async () => {
  const handler = createRequestHandler(fakeEnv("secret"));
  const res = await call(handler, `/render/mermaid/${encode("   ")}.svg?token=secret`);
  assert.equal(res.status, 422);
});

test("404 for wrong path shape", async () => {
  const handler = createRequestHandler(fakeEnv("secret"));
  const res = await call(handler, `/render/mermaid?token=secret`);
  assert.equal(res.status, 404);
});

test("415 for unsupported language", async () => {
  const handler = createRequestHandler(fakeEnv("secret"));
  const res = await call(handler, `/render/visio/${validSvgSource}.svg?token=secret`);
  assert.equal(res.status, 415);
});

test("415 for unsupported extension", async () => {
  const handler = createRequestHandler(fakeEnv("secret"));
  const res = await call(handler, `/render/mermaid/${validSvgSource}.jpg?token=secret`);
  assert.equal(res.status, 415);
});

test("wiremark svg renders locally with immutable cache", async () => {
  const handler = createRequestHandler(fakeEnv("secret"));
  const res = await call(
    handler,
    `/render/wiremark/${encode("Wireframe #screen mobile\n  Typography h4 \"Hello\"")}.svg?token=secret`,
  );
  assert.equal(res.status, 200);
  assert.equal(res.headers["Content-Type"], "image/svg+xml");
  assert.equal(res.headers["Cache-Control"], "public, max-age=31536000, immutable");
  assert.ok((res.body as Buffer).toString("utf8").includes("<svg"));
});

test("graphml svg renders locally", async () => {
  const handler = createRequestHandler(fakeEnv("secret"));
  const graphml = `<?xml version="1.0"?><graphml xmlns="http://graphml.graphdrawing.org/xmlns"><key id="d0" for="node" attr.name="label" attr.type="string"/><graph id="G" edgedefault="directed"><node id="n1"><data key="d0">A</data></node><node id="n2"><data key="d0">B</data></node><edge source="n1" target="n2"/></graph></graphml>`;
  const res = await call(handler, `/render/graphml/${encode(graphml)}.svg?token=secret`);
  assert.equal(res.status, 200);
  assert.equal(res.headers["Content-Type"], "image/svg+xml");
});
