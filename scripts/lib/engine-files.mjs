import { readFileSync, statSync } from "node:fs";
import path from "node:path";

/**
 * Таблица файлов движков для src/services/engine-download.ts: какие файлы нужны
 * формату и сколько они весят. По ней страница качает всё сразу, а не цепочкой,
 * и показывает честный прогресс.
 */
const ENGINE_ENTRIES = {
  d2: "node_modules/@d2lang/d2/dist/browser/index.js",
  wiremark: "src/services/wiremark/wiremark-engine.ts",
  "mermaid-ext": "src/services/mermaid/ext/index.ts",
};
const MERMAID_CORE = /^mermaid\.core$/;
/** У чанков `diagram-XXXXXXXX` общее имя на несколько типов, по нему не выбрать. */
const MERMAID_CHUNK = /^(?!diagram-)([\w-]+?)-[A-Z0-9]{8}$/;
const EXTENSION_KEY = /^src\/services\/mermaid\/ext\/engines\/(\w+)\.ts$/;
const VENDOR_FILES = ["viz-global.js", "plantuml.js"];

function closure(manifest, chunk, skip) {
  const files = new Set();
  const visit = (item) => {
    if (!item || skip.has(item.file) || files.has(item.file)) return;
    files.add(item.file);
    item.imports?.forEach((key) => visit(manifest[key]));
  };
  visit(chunk);
  return [...files];
}

/** Имя чанка Mermaid без хеша: `flowDiagram-MALGAFMO` → `flowDiagram`. */
function mermaidGroup(chunk) {
  if (!chunk.isDynamicEntry || !chunk.name) return null;
  if (MERMAID_CORE.test(chunk.name)) return "mermaid";
  const name = MERMAID_CHUNK.exec(chunk.name)?.[1];
  return name ? `mermaid:${name}` : null;
}

export function engineFileGroups(manifest) {
  // То, что уже загружено вместе с редактором, качать не нужно.
  const editor = Object.values(manifest).find(
    (item) => item.isDynamicEntry && item.name === "App",
  );
  const skip = new Set([
    manifest["index.html"]?.file,
    ...closure(manifest, editor, new Set()),
  ]);
  const groups = {};
  const add = (name, chunk) => {
    groups[name] = [
      ...new Set([...(groups[name] ?? []), ...closure(manifest, chunk, skip)]),
    ];
  };
  for (const [name, key] of Object.entries(ENGINE_ENTRIES)) {
    if (!manifest[key]) {
      throw new Error(`engine files: ${key} is missing in the Vite manifest`);
    }
    add(name, manifest[key]);
  }
  for (const [key, chunk] of Object.entries(manifest)) {
    const extension = EXTENSION_KEY.exec(key)?.[1];
    const group = extension ? `mermaid-ext:${extension}` : mermaidGroup(chunk);
    if (group) add(group, chunk);
  }
  if (!groups.mermaid) {
    throw new Error("engine files: mermaid.core is missing in the Vite manifest");
  }
  return groups;
}

/** Размеры без сжатия: браузер отдаёт странице уже распакованные байты. */
export function engineFilesScript(manifest, { distDir, appRoot }) {
  const corePackage = path.join(appRoot, "node_modules/@plantuml/core/package.json");
  const { version } = JSON.parse(readFileSync(corePackage, "utf8"));
  const groups = {
    ...engineFileGroups(manifest),
    plantuml: VENDOR_FILES.map((name) => `vendor/${name}?v=${version}`),
  };
  const files = [...new Set(Object.values(groups).flat())];
  const table = {
    files: files.map((file) => [
      file,
      statSync(path.join(distDir, file.split("?")[0])).size,
    ]),
    groups: Object.fromEntries(
      Object.entries(groups).map(([name, list]) => [
        name,
        list.map((file) => files.indexOf(file)),
      ]),
    ),
  };
  return `window.__c2gEngineFiles=${JSON.stringify(table)};`;
}
