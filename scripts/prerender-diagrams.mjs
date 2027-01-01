/**
 * Рисует заранее диаграммы первого экрана: стартовую диаграмму редактора
 * и примеры лендинга, для всех языков и обеих тем.
 *
 * Запуск: npm run prerender:diagrams (нужен Chromium от Playwright, другой
 * путь к нему задаёт CHROMIUM_PATH). Повторять после смены этих примеров или
 * версии движка: расхождение ловят default-preview.test.ts
 * и prerendered-thumbs.test.ts.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";
import { createServer } from "vite";
import { appRoot, ensureVendorFiles } from "./lib/single-html-core.mjs";

const ENGINES = ["@plantuml/core", "mermaid", "@wiremark/core", "@d2lang/d2"];

function engineVersion(name) {
  const file = path.join(appRoot, "node_modules", name, "package.json");
  return JSON.parse(readFileSync(file, "utf8")).version;
}

function save(folder, pictures, engines) {
  const outDir = path.join(appRoot, "src", "assets", folder);
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  const inputs = {};
  for (const { name, input, svg } of pictures) {
    writeFileSync(path.join(outDir, `${name}.svg`), svg);
    inputs[name] = createHash("sha256").update(input).digest("hex");
  }
  const versions = Object.fromEntries(
    engines.map((name) => [name, engineVersion(name)]),
  );
  writeFileSync(
    path.join(outDir, "inputs.json"),
    `${JSON.stringify({ engines: versions, inputs }, null, 2)}\n`,
  );
  console.log(`${folder}: ${pictures.length}`);
}

ensureVendorFiles();
const server = await createServer({
  root: appRoot,
  logLevel: "error",
  server: { port: 0, host: "127.0.0.1" },
});
await server.listen();
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
});
try {
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/#/mcp`);
  const { previews, thumbs } = await page.evaluate(async () => {
    const { bootFormatEngine, renderDiagram } = await import("/src/formats/index.ts");
    const { defaultPreviewInput } = await import(
      "/src/services/plantuml/default-preview.ts"
    );
    const site = await import("/src/components/site/prerendered-thumbs.ts");
    const { SUPPORTED_LOCALES } = await import("/src/constants/i18n.ts");
    const { LAYOUT_ENGINES } = await import("/src/constants.ts");
    const { DEFAULT_RENDER_MODE } = await import("/src/constants/render-settings.ts");
    const draw = async (format, source, options) => {
      const context = {
        layout: LAYOUT_ENGINES.smetana,
        renderMode: DEFAULT_RENDER_MODE,
        ...options,
      };
      await bootFormatEngine(format, context);
      return renderDiagram(format, source, context);
    };

    const previews = [];
    const thumbs = [];
    for (const locale of SUPPORTED_LOCALES) {
      for (const dark of [false, true]) {
        const input = defaultPreviewInput(locale, dark);
        previews.push({
          name: `${locale}-${dark ? "dark" : "light"}`,
          input: JSON.stringify(input),
          svg: await draw("plantuml", input.source, input),
        });
        for (const thumb of site.listPrerenderedThumbs()) {
          const source = site.prerenderedThumbSource(thumb, locale);
          thumbs.push({
            name: site.prerenderedThumbName(thumb, locale, dark),
            input: source,
            svg: await draw(thumb.format, source, { diagramDarkMode: dark }),
          });
        }
      }
    }
    return { previews, thumbs };
  });
  save("default-preview", previews, ["@plantuml/core"]);
  save("prerendered-thumbs", thumbs, ENGINES);
} finally {
  await browser.close();
  await server.close();
}
