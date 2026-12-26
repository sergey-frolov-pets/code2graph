import assert from "node:assert/strict";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import path from "node:path";
import { createInterface } from "node:readline";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const BIN = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../bin/code2graph-mcp.js",
);
const EXIT_DEADLINE_MS = 5_000;

function descendants(root: number): number[] {
  const rows = execFileSync("ps", ["-eo", "pid=,ppid="], { encoding: "utf8" })
    .trim()
    .split("\n")
    .map((line) => line.trim().split(/\s+/).map(Number));
  const found: number[] = [];
  const queue = [root];
  while (queue.length > 0) {
    const parent = queue.pop();
    for (const [pid, ppid] of rows) {
      if (ppid === parent) {
        found.push(pid);
        queue.push(pid);
      }
    }
  }
  return found;
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Starts the server the way an MCP client does and draws one diagram. */
async function startAndRender(): Promise<ChildProcess> {
  const child = spawn(process.execPath, [BIN], { stdio: ["pipe", "pipe", "inherit"] });
  const send = (message: object): void => {
    child.stdin!.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
  };
  const lines = createInterface({ input: child.stdout! })[Symbol.asyncIterator]();
  const receive = async (): Promise<{ result: { content: Array<{ type: string }> } }> =>
    JSON.parse((await lines.next()).value as string);

  send({
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "test", version: "1" },
    },
  });
  await receive();
  send({ method: "notifications/initialized" });
  send({
    id: 2,
    method: "tools/call",
    params: {
      name: "generate_diagram",
      arguments: { request: "x", format: "mermaid", source: "flowchart TD\n  A --> B" },
    },
  });
  const { result } = await receive();
  assert.deepEqual(result.content.map(({ type }) => type), ["text", "image", "image"]);
  return child;
}

describe("server process", () => {
  const stops: Array<[string, (child: ChildProcess) => void]> = [
    ["stdin is closed", (child) => child.stdin!.end()],
    ["it receives SIGTERM", (child) => child.kill("SIGTERM")],
  ];
  for (const [reason, stop] of stops) {
    it(`leaves no processes behind when ${reason}`, async () => {
      const child = await startAndRender();
      const pids = descendants(child.pid!);
      assert.ok(pids.length > 0, "the browser is not running");
      const exited = once(child, "exit", { signal: AbortSignal.timeout(EXIT_DEADLINE_MS) });
      stop(child);
      try {
        await exited;
        // Killed browser helpers may linger for a moment until init reaps them.
        const deadline = Date.now() + EXIT_DEADLINE_MS;
        while (pids.some(isAlive) && Date.now() < deadline) {
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        assert.deepEqual(pids.filter(isAlive), []);
      } finally {
        child.kill("SIGKILL");
      }
    });
  }
});
