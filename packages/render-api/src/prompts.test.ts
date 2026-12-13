import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  buildPrompt,
  readPageMarkdown,
  resolvePageForRequest,
  setPagesDirForTest,
} from "../src/prompts.js";
import { createRequestHandler } from "../src/server.js";

const fakeEnv = (tokens: string) => ({ RENDER_API_TOKENS: tokens });

function makePagesDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "render-api-prompts-"));
  mkdirSync(join(dir, "mermaid"), { recursive: true });
  writeFileSync(
    join(dir, "index.md"),
    "# Code2Graph diagram languages\n\n- [Mermaid](./mermaid/index.md)\n",
  );
  writeFileSync(
    join(dir, "mermaid/index.md"),
    "# Mermaid\n\nReply with diagram source for the editor only.\n",
  );
  writeFileSync(
    join(dir, "mermaid/shared.md"),
    "# Mermaid shared rules\n\nKeep syntax valid mermaid.\n",
  );
  writeFileSync(
    join(dir, "mermaid/sequence.md"),
    "# Mermaid sequence\n\nParticipants and ordered messages.\n",
  );
  return dir;
}

test("readPageMarkdown rejects traversal and non-markdown", () => {
  assert.equal(readPageMarkdown("../secret.txt"), null);
  assert.equal(readPageMarkdown("index.html"), null);
});

test("buildPrompt wraps page markdown with the role preamble", () => {
  const built = buildPrompt("mermaid/index.md");
  assert.ok(built, "page should resolve");
  assert.equal(built!.page.language, "mermaid");
  assert.ok(built!.prompt.startsWith("Role:"));
  assert.ok(built!.prompt.includes("# Mermaid"));
});

test("buildPrompt returns null for unknown page", () => {
  assert.equal(buildPrompt("nope/missing.md"), null);
});

test("resolvePageForRequest matches keywords in the language scope", () => {
  const page = resolvePageForRequest("draw a sequence diagram of auth", "mermaid");
  assert.ok(page, "sequence page should resolve");
  assert.equal(page!.path, "mermaid/sequence.md");
});

test("resolvePageForRequest returns null when nothing matches", () => {
  assert.equal(resolvePageForRequest("quantum flux capacitor", "mermaid"), null);
});

test("GET /prompts lists languages", async () => {
  setPagesDirForTest(makePagesDir());
  const handler = createRequestHandler(fakeEnv("t0k"));
  const mock = mockResponse();
  await handler(reqFor("/prompts?token=t0k"), mock);
  assert.equal(mock.status, 200);
  const body = JSON.parse(mock.body);
  assert.ok(Array.isArray(body.languages));
  const mermaid = body.languages.find((l: { language: string }) => l.language === "mermaid");
  assert.ok(mermaid, "mermaid in catalog");
});

test("GET /prompts/mermaid returns index prompt", async () => {
  const mock = mockResponse();
  await createRequestHandler(fakeEnv("t0k"))(reqFor("/prompts/mermaid?token=t0k"), mock);
  assert.equal(mock.status, 200);
  const body = JSON.parse(mock.body);
  assert.equal(body.page, "mermaid/index");
  assert.ok(body.prompt.includes("# Mermaid"));
});

test("GET /prompts/mermaid?request= resolves a page", async () => {
  const mock = mockResponse();
  await createRequestHandler(fakeEnv("t0k"))(
    reqFor(`/prompts/mermaid?request=${encodeURIComponent("sequence of login")}&token=t0k`),
    mock,
  );
  assert.equal(mock.status, 200);
  const body = JSON.parse(mock.body);
  assert.equal(body.page, "mermaid/sequence");
});

test("GET /prompts/mermaid/sequence returns concrete page", async () => {
  const mock = mockResponse();
  await createRequestHandler(fakeEnv("t0k"))(
    reqFor("/prompts/mermaid/sequence?token=t0k"),
    mock,
  );
  assert.equal(mock.status, 200);
  assert.ok(JSON.parse(mock.body).prompt.includes("Participants"));
});

test("GET /prompts requires token", async () => {
  const mock = mockResponse();
  await createRequestHandler(fakeEnv("t0k"))(reqFor("/prompts"), mock);
  assert.equal(mock.status, 401);
});

test("unknown prompt language -> 415", async () => {
  const mock = mockResponse();
  await createRequestHandler(fakeEnv("t0k"))(reqFor("/prompts/tikz?token=t0k"), mock);
  assert.equal(mock.status, 415);
});

// -- helpers ---------------------------------------------------------------

function reqFor(path: string): import("node:http").IncomingMessage {
  return { url: path, headers: { host: "localhost" } } as never;
}

function mockResponse(): {
  status: number;
  body: string;
  writeHead: (s: number) => void;
  end: (b?: string) => void;
} {
  const state = { status: 0, body: "" };
  return {
    get status() {
      return state.status;
    },
    get body() {
      return state.body;
    },
    writeHead(s: number) {
      state.status = s;
    },
    end(b?: string) {
      state.body = b ?? "";
    },
  } as never;
}
