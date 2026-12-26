#!/usr/bin/env node
/**
 * Prebuilt files of the MCP server, in packages/mcp/dist:
 *   server.mjs            the server itself, runs without tsx
 *   renderer/entry.js     browser engines, split into lazily loaded chunks
 *   renderer/plantuml.js  PlantUML engine as a classic script
 *
 * They are rebuilt only when one of their inputs has changed, so `git pull`
 * needs no separate build step.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MCP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ROOT = path.resolve(MCP, "../..");
const DIST = path.join(MCP, "dist");
const TSCONFIG = path.join(MCP, "tsconfig.json");
const PLANTUML_ENGINE = path.join(ROOT, "node_modules/@plantuml/core/plantuml.js");
const OLD_CHUNK_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const MANIFEST = "manifest.json";

export const SERVER_FILE = path.join(DIST, "server.mjs");
export const RENDERER_DIR = path.join(DIST, "renderer");

/** ctime, unlike mtime, also changes when npm unpacks a file with an old date. */
function isFresh() {
  try {
    const { builtAt, inputs } = JSON.parse(readFileSync(path.join(DIST, MANIFEST), "utf8"));
    return (
      existsSync(SERVER_FILE) &&
      inputs.every((file) => statSync(path.join(ROOT, file)).ctimeMs < builtAt)
    );
  } catch {
    return false;
  }
}

/**
 * plantuml.js ends with `export{C as render,D as renderToString}`. The engine
 * loader of the editor expects a classic script that sets window.PlantUML.
 */
function toClassicScript(source) {
  return source.replace(/export\s*\{([^}]*)\}/, (_all, names) => {
    const fields = names
      .split(",")
      .map((name) => /^\s*([\w$]+)(?:\s+as\s+([\w$]+))?\s*$/.exec(name))
      .filter(Boolean)
      .map(([, local, exported]) => `${exported ?? local}: ${local}`);
    return `window.PlantUML = { ${fields.join(", ")} };`;
  });
}

async function buildInto(outDir) {
  const esbuild = await import("esbuild");
  const { version } = JSON.parse(await readFile(path.join(ROOT, "package.json"), "utf8"));
  const shared = {
    absWorkingDir: ROOT,
    bundle: true,
    format: "esm",
    logLevel: "silent",
    metafile: true,
    tsconfig: TSCONFIG,
  };
  try {
    const [server, renderer] = await Promise.all([
      esbuild.build({
        ...shared,
        entryPoints: [path.join(MCP, "src/index.ts")],
        outfile: path.join(outDir, "server.mjs"),
        platform: "node",
        target: "node20",
        packages: "external",
      }),
      esbuild.build({
        ...shared,
        entryPoints: { entry: path.join(MCP, "chrome-renderer-entry.ts") },
        outdir: path.join(outDir, "renderer"),
        platform: "browser",
        target: "es2022",
        splitting: true,
        minify: true,
        // Node-only fallback in plantuml-encode.ts.
        external: ["node:zlib"],
        // Flags that vite.config.ts sets for the editor.
        define: {
          __MERMAID_EXT__: "true",
          __APP_VERSION__: JSON.stringify(version),
          "import.meta.env.BASE_URL": '"/"',
          "import.meta.env.DEV": "false",
          "import.meta.env.PROD": "true",
          "import.meta.env": "{}",
        },
      }),
    ]);
    await writeFile(
      path.join(outDir, "renderer/plantuml.js"),
      toClassicScript(await readFile(PLANTUML_ENGINE, "utf8")),
    );
    return [
      ...new Set([
        ...Object.keys(server.metafile.inputs),
        ...Object.keys(renderer.metafile.inputs),
        path.relative(ROOT, PLANTUML_ENGINE),
        path.relative(ROOT, fileURLToPath(import.meta.url)),
        path.relative(ROOT, TSCONFIG),
      ]),
    ].filter((file) => existsSync(path.join(ROOT, file)));
  } finally {
    // Otherwise the esbuild service process stays for the life of the server.
    await esbuild.stop();
  }
}

async function pruneOldChunks(current) {
  const limit = Date.now() - OLD_CHUNK_AGE_MS;
  for (const name of await readdir(RENDERER_DIR)) {
    const file = path.join(RENDERER_DIR, name);
    if (!current.has(name) && statSync(file).mtimeMs < limit) await rm(file, { force: true });
  }
}

async function build() {
  const builtAt = Date.now();
  const staging = path.join(MCP, `dist.${process.pid}.tmp`);
  await rm(staging, { recursive: true, force: true });
  await mkdir(staging, { recursive: true });
  try {
    const inputs = await buildInto(staging);
    // Chunk names carry a content hash, so files are replaced one by one: a
    // server that is already running keeps the chunks it refers to.
    await mkdir(RENDERER_DIR, { recursive: true });
    const chunks = await readdir(path.join(staging, "renderer"));
    for (const name of chunks.filter((name) => name !== "entry.js")) {
      await rename(path.join(staging, "renderer", name), path.join(RENDERER_DIR, name));
    }
    await rename(path.join(staging, "renderer/entry.js"), path.join(RENDERER_DIR, "entry.js"));
    await rename(path.join(staging, "server.mjs"), SERVER_FILE);
    await pruneOldChunks(new Set(chunks));
    await writeFile(path.join(staging, MANIFEST), JSON.stringify({ builtAt, inputs }));
    await rename(path.join(staging, MANIFEST), path.join(DIST, MANIFEST));
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

let pending = null;

/** Makes sure dist matches the sources. Cheap when nothing has changed. */
export function ensureBuild() {
  pending ??= (isFresh() ? Promise.resolve() : build()).catch((error) => {
    pending = null;
    throw error;
  });
  return pending;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await ensureBuild();
}
