// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { STORAGE_KEY_DIAGRAM_DARK, STORAGE_KEY_SOURCE } from "@/constants";
import { STORAGE_KEY_LOCALE } from "@/constants/i18n";
import { LAST_ENTRY_STORAGE_KEY } from "@/router";
import {
  bootPreloadScript,
  type ViteManifest,
} from "../../scripts/lib/boot-preload.mjs";

const manifest: ViteManifest = {
  "index.html": { file: "assets/index.js" },
  _shared: { file: "assets/shared.js", imports: ["index.html"], css: ["assets/shared.css"] },
  // Чанк редактора без пути: так Vite записывает страницу с общим кодом.
  "_App.js": { file: "assets/App.js", name: "App", isDynamicEntry: true, imports: ["index.html", "_shared"] },
  "src/pages/LandingPage.vue": { file: "assets/Landing.js", imports: ["_shared"] },
  "src/pages/LanguagePage.vue": { file: "assets/Language.js" },
  "src/pages/McpPage.vue": { file: "assets/Mcp.js" },
  "src/locales/en/index.ts": { file: "assets/en.js" },
  "src/locales/ru/index.ts": { file: "assets/ru.js" },
  "src/assets/default-preview/ru-light.svg?raw": { file: "assets/ru-light.js" },
  "src/assets/default-preview/ru-dark.svg?raw": { file: "assets/ru-dark.js" },
};

function preloaded(hash: string): string[] {
  document.head.innerHTML = "";
  window.location.hash = hash;
  new Function(bootPreloadScript(manifest))();
  return [...document.head.querySelectorAll("link")].map((link) =>
    link.getAttribute("href")!.replace("./assets/", ""),
  );
}

describe("boot preload", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem(STORAGE_KEY_LOCALE, "ru");
    localStorage.setItem(STORAGE_KEY_DIAGRAM_DARK, "true");
  });

  it("asks for the language, the page and the first picture at once", () => {
    expect(preloaded("#/")).toEqual(["ru.js", "Landing.js", "shared.js", "shared.css"]);
    expect(preloaded("#/app")).toEqual([
      "ru.js", "App.js", "shared.js", "shared.css", "ru-dark.js",
    ]);
    expect(preloaded("#/lang/d2")).toEqual(["ru.js", "Language.js"]);
    expect(preloaded("#/account")).toEqual(["ru.js"]);
  });

  it("follows the visitor back to the editor and skips an unneeded picture", () => {
    localStorage.setItem(LAST_ENTRY_STORAGE_KEY, "app");
    localStorage.setItem(STORAGE_KEY_SOURCE, "@startuml\n@enduml");
    expect(preloaded("")).toEqual(["ru.js", "App.js", "shared.js", "shared.css"]);
  });
});
