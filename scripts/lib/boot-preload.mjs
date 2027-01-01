import { existsSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";

/**
 * Без подсказки браузер узнаёт о файлах по цепочке: сначала главный скрипт,
 * потом словарь, потом страница, потом её картинка. Каждое звено стоит круга
 * по сети. Скрипт в <head> сразу просит всё нужное этой странице.
 *
 * Ошибка в выборе не ломает запуск: лишний файл просто скачается зря.
 * Выбор страницы и языка повторяет src/router.ts и src/composables/useLocale.ts.
 */
const PAGES = {
  landing: "src/pages/LandingPage.vue",
  language: "src/pages/LanguagePage.vue",
  mcp: "src/pages/McpPage.vue",
  app: "src/App.vue",
};
const LOCALE_KEY = /^src\/locales\/([a-z]{2})\/index\.ts$/;
const PREVIEW_KEY = /^src\/assets\/default-preview\/([a-z]{2}-(?:dark|light))\.svg/;

function findChunk(manifest, source) {
  const name = path.basename(source).replace(/\.\w+$/, "");
  const chunk =
    manifest[source] ??
    // Страница, чей код делят другие чанки, лежит в манифесте без пути.
    Object.values(manifest).find((item) => item.isDynamicEntry && item.name === name);
  if (!chunk) {
    throw new Error(`boot preload: ${source} is missing in the Vite manifest`);
  }
  return chunk;
}

function collectFiles(manifest, chunk) {
  const entry = manifest["index.html"];
  const files = new Set();
  const visit = (item) => {
    if (!item || item === entry || files.has(item.file)) return;
    files.add(item.file);
    item.css?.forEach((file) => files.add(file));
    item.imports?.forEach((key) => visit(manifest[key]));
  };
  visit(chunk);
  return [...files];
}

export function bootPreloadData(manifest) {
  const pick = (pattern) =>
    Object.fromEntries(
      Object.entries(manifest).flatMap(([key, chunk]) => {
        const id = pattern.exec(key)?.[1];
        return id ? [[id, collectFiles(manifest, chunk)]] : [];
      }),
    );
  return {
    pages: Object.fromEntries(
      Object.entries(PAGES).map(([page, source]) => [
        page,
        collectFiles(manifest, findChunk(manifest, source)),
      ]),
    ),
    locales: pick(LOCALE_KEY),
    previews: pick(PREVIEW_KEY),
  };
}

function preload(data) {
  function read(storage, key) {
    try {
      return window[storage].getItem(key);
    } catch (error) {
      return null;
    }
  }
  function add(files) {
    (files || []).forEach(function (file) {
      var link = document.createElement("link");
      if (/\.css$/.test(file)) {
        link.rel = "preload";
        link.as = "style";
        // Vite подключает стили страницы с crossorigin: иначе файл скачается дважды.
        link.crossOrigin = "";
      } else {
        link.rel = "modulepreload";
      }
      link.href = "./" + file;
      document.head.appendChild(link);
    });
  }

  var saved = read("localStorage", "code2graph-locale");
  var browser = navigator.language.slice(0, 2).toLowerCase();
  var locale = data.locales[saved] ? saved : data.locales[browser] ? browser : "en";
  add(data.locales[locale]);

  if (location.pathname !== "/" && location.pathname !== "/index.html") return;
  var route = location.hash.replace(/^#\/?/, "").split(/[/?]/)[0];
  var page = route === "lang" ? "language" : route || "landing";
  if (
    page === "landing" &&
    read("localStorage", "code2graph-last-entry") === "app" &&
    read("sessionStorage", "code2graph-explicit-landing") !== "1"
  ) {
    page = "app";
  }
  if (!Object.prototype.hasOwnProperty.call(data.pages, page)) return;
  add(data.pages[page]);

  if (page === "app" && !read("localStorage", "code2graph-source")) {
    var dark = read("localStorage", "code2graph-diagram-dark");
    var isDark =
      dark === null ? matchMedia("(prefers-color-scheme: dark)").matches : dark === "true";
    add(data.previews[locale + (isDark ? "-dark" : "-light")]);
  }
}

export function bootPreloadScript(manifest) {
  return `(${preload.toString()})(${JSON.stringify(bootPreloadData(manifest))});`;
}

/** Манифест нужен только сборке, на сайт он не попадает. */
export function takeViteManifest(distDir) {
  const dir = path.join(distDir, ".vite");
  const file = path.join(dir, "manifest.json");
  if (!existsSync(file)) {
    throw new Error("Vite did not emit dist/.vite/manifest.json");
  }
  const manifest = JSON.parse(readFileSync(file, "utf8"));
  rmSync(dir, { recursive: true, force: true });
  return manifest;
}
