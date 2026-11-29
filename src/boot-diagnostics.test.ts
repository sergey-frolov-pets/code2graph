// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const SCRIPT = readFileSync(path.join(process.cwd(), "public/boot-diagnostics.js"), "utf8");

function boot(): void {
  window.eval(SCRIPT);
}

function failEditorChunk(): void {
  window.dispatchEvent(
    new ErrorEvent("error", {
      error: new TypeError(
        "Failed to fetch dynamically imported module: https://www.code2graph.ru/assets/App.js",
      ),
      message: "Failed to fetch dynamically imported module",
    }),
  );
}

describe("boot diagnostics", () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
    document.documentElement.dataset.c2gMounted = "";
    sessionStorage.clear();
  });

  it("shows the failure when the editor chunk dies after mount", () => {
    vi.useFakeTimers();
    document.body.innerHTML =
      '<div id="app"><div class="app-boot-placeholder">Загрузка…</div></div>';
    document.documentElement.dataset.c2gMounted = "1";
    sessionStorage.setItem("c2g-autoreload-at", String(Date.now()));
    boot();

    failEditorChunk();

    expect(document.body.textContent).toContain("Code2Graph не запустился");
    expect(document.querySelector(".app-boot-placeholder")?.isConnected).toBe(true);
  });

  it("stays quiet once the editor shell is on screen", () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<div id="app"><div class="app-shell">editor</div></div>';
    document.documentElement.dataset.c2gMounted = "1";
    sessionStorage.setItem("c2g-autoreload-at", String(Date.now()));
    boot();

    failEditorChunk();

    expect(document.getElementById("app")?.textContent).toBe("editor");
    expect(document.body.textContent).not.toContain("не запустился");
  });
});
