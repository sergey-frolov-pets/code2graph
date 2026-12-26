#!/usr/bin/env node
/**
 * Собирает из PWA-исходников src/services/structurizr/* и src/utils/plantuml-*
 * самодостаточные модули для packages/mcp/src/vendor/.
 *
 * Стратегия: esbuild bundle ESM для node20 с alias-путями (@/utils → vendor).
 * Вход — временный файл с явными относительными импортами, esbuild разрешает
 * остальное через paths из packages/mcp/tsconfig.json.
 */
import { build } from "esbuild";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MCP = path.resolve(__dirname, "..");
const ROOT = path.resolve(MCP, "../..");
const OUT_DIR = path.join(MCP, "src", "vendor");
const ST = path.join(OUT_DIR, "structurizr");

await mkdir(OUT_DIR, { recursive: true });
await mkdir(ST, { recursive: true });

// --- 1. Копируем structurizr-модули как есть (пути починим alias'ами esbuild)
const ST_FILES = ["to-plantuml", "parse-dsl", "dsl-lexer", "dsl-types", "syntax-validation"];
for (const name of ST_FILES) {
  const from = path.join(ROOT, "src/services/structurizr", `${name}.ts`);
  if (existsSync(from)) {
    await cp(from, path.join(ST, `${name}.ts`));
  }
}

// --- 2. Правим импорты в скопированных structurizr-файлах: @/ → относительные
for (const name of ST_FILES) {
  const file = path.join(ST, `${name}.ts`);
  if (!existsSync(file)) continue;
  let text = await readFile(file, "utf8");
  text = text
    .replace(/from "@\/locales\/types"/g, 'from "./locale-key.js"')
    .replace(/from "@\/utils\/localized-app-error"/g, 'from "./localized-app-error.js"')
    .replace(/from "@\/utils\/plantuml-include"/g, 'from "../plantuml-include.js"')
    .replace(/from "@\/utils\/plantuml-source"/g, 'from "../plantuml-source.js"')
    .replace(/from "@\/services\/structurizr\/([\w-]+)"/g, 'from "./$1.js"')
    .replace(/from "\.\/dsl-lexer"/g, 'from "./dsl-lexer.js"')
    .replace(/from "\.\/dsl-types"/g, 'from "./dsl-types.js"')
    .replace(/from "\.\/to-plantuml"/g, 'from "./to-plantuml.js"')
    .replace(/from "\.\/parse-dsl"/g, 'from "./parse-dsl.js"');
  await writeFile(file, text);
}
// локальные заглушки LocaleKey и LocalizedAppError для Node
await writeFile(
  path.join(ST, "locale-key.ts"),
  "export type LocaleKey = string;\n",
);
await writeFile(
  path.join(ST, "localized-app-error.ts"),
  `import { enMessages, formatMessage } from "@/locales/messages";

/** В Node нет словаря интерфейса: сразу кладёт в message английский текст. */
export class LocalizedAppError extends Error {
  constructor(
    public messageKey: string,
    public messageParams: Record<string, string | number> = {},
  ) {
    super(formatMessage((enMessages as Record<string, string>)[messageKey] ?? messageKey, messageParams));
    this.name = "LocalizedAppError";
  }
}
`,
);

// --- 3. Публичную C4-библиотеку копируем в vendor/plantuml-lib
const C4_DEST = path.join(OUT_DIR, "plantuml-lib");
if (!existsSync(C4_DEST)) {
  await cp(path.join(ROOT, "public/plantuml-lib"), C4_DEST, { recursive: true });
}

// --- 3. plantuml-include: версия для Node, читающая файлы с диска
const plantumlInclude = await readFile(
  path.join(ROOT, "src/utils/plantuml-include.ts"),
  "utf8",
);
// Вырезаем fetch-логику и заменяем на чтение файлов из vendor/plantuml-lib.
let includeNode = plantumlInclude
  .replace(/^import[^;]+;/gm, "")
  // Заменяем логику на Node-версию: include → чтение с диска
  .replace(
    /async function fetchIncludeContent[\s\S]*?\n\}/,
    `async function fetchIncludeContent(url: string): Promise<string> {
  const rel = url.replace(/^.*\\/\\/plantuml-lib\\//, "plantuml-lib/");
  const file = path.join(__dirname, "plantuml-lib", rel);
  const cached = includeCache.get(url);
  if (cached !== undefined) return cached;
  if (!existsSync(file)) throw new Error("include not found: " + rel);
  const content = await readFile(file, "utf8");
  includeCache.set(url, content);
  return content;
}`,
  )
  // network guard и window-зависимости не нужны в Node
  .replace(/,?\s*\bpageHref(?:: string)?,/g, ",")
  .replace("fetchIncludeContent(includeUrl, pageHref)", "fetchIncludeContent(includeUrl)")
  .replace(/\n\s*offlineRenderPageHref\(\),/, "");
// ensureDiagramWrapper и прочие утилиты остаются.
await writeFile(
  path.join(OUT_DIR, "plantuml-include.ts"),
  `import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

${includeNode}
`,
);

// --- 4. plantuml-source: prepare/split/layout, includes — через нашу Node-версию
const plantumlSource = await readFile(
  path.join(ROOT, "src/utils/plantuml-source.ts"),
  "utf8",
);
const sourceNode = plantumlSource
  .replace(/^import[^;]+;/gm, "")
  .replace('from "./plantuml-include"', 'from "./plantuml-include.js"');
await writeFile(
  path.join(OUT_DIR, "plantuml-source.ts"),
  `${sourceNode.replace(/@\/constants\//g, "./constants/").replace(/@\/utils\//g, "./")}\n`,
);

// --- 5. structurizr-engine: только stackDiagramSvgs/svgSize (чистые функции)
const engine = await readFile(
  path.join(ROOT, "src/services/structurizr/structurizr-engine.ts"),
  "utf8",
);
// svgSize + stackDiagramSvgs: вырезаем только чистые функции, без движковых
// зависимостей (isEngineReady/waitForEngineReady в Node недоступны).
const svgSizeMatch = engine.match(/^function svgSize[^\n]*\n(?:.*\n)*?^}/m)?.[0] ?? "";
const stackMatch = engine.match(/^export function stackDiagramSvgs[^\n]*\n(?:.*\n)*?^}/m)?.[0] ?? "";
await writeFile(
  path.join(ST, "stack-diagrams.ts"),
  `// Экспортировано из PWA src/services/structurizr/structurizr-engine.ts
const DIAGRAM_STACK_GAP_PX = 32;
const DIAGRAM_FALLBACK_WIDTH_PX = 640;
const DIAGRAM_FALLBACK_HEIGHT_PX = 360;
const SVG_WIDTH_PATTERN = /\\bwidth="([\\d.]+)(?:px)?"/i;
const SVG_HEIGHT_PATTERN = /\\bheight="([\\d.]+)(?:px)?"/i;
const SVG_VIEW_BOX_PATTERN = /\\bviewBox="([\\d.\\s-]+)"/i;
const XML_DECLARATION_PATTERN = /^\\s*<\\?xml[\\s\\S]*?\\?>\\s*/i;

${svgSizeMatch}

${stackMatch}
`,
);

// --- 6. Вышеупомянутые файлы используют "@/" и "@shared/" — esbuild alias
const TSCONFIG_PATHS = {
  "@/*": [path.join(ROOT, "src/*")],
  "@shared/*": [path.join(ROOT, "packages/shared/src/*")],
};

// --- 7. Главный вход: structurizr-renderer.ts — пишется отдельным файлом
// (scripts/build-vendor.mjs не генерирует его; см. src/vendor/structurizr-renderer.ts)

console.log("vendor files prepared:", OUT_DIR);
