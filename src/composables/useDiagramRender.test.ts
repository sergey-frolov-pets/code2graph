// @vitest-environment jsdom
import { createApp, defineComponent, h, nextTick, ref } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LAYOUT_ENGINES } from "@/constants";
import type { DiagramFormat } from "@/constants/diagram-format-ids";
import { DEFAULT_RENDER_MODE } from "@/constants/render-settings";

const engine = vi.hoisted(() => ({
  ready: false,
  boot: vi.fn<() => Promise<void>>(),
  stored: null as string | null,
}));

vi.mock("@/formats", () => ({
  getFormatHandler: () => ({ isEngineReady: () => engine.ready }),
  isFormatEngineReady: () => engine.ready,
  bootFormatEngine: () => engine.boot(),
  renderDiagram: async (_format: string, source: string) => `<svg>${source}</svg>`,
}));
vi.mock("@/services/rendered-picture-store", () => ({
  readRenderedPicture: async () => engine.stored,
  rememberRenderedPicture: () => {},
}));

import { useDiagramRender } from "./useDiagramRender";

function mount() {
  const source = ref("flowchart TD\nA-->B");
  const diagramFormat = ref<DiagramFormat>("mermaid");
  let api!: ReturnType<typeof useDiagramRender>;
  const app = createApp(
    defineComponent({
      setup() {
        api = useDiagramRender({
          source,
          diagramFormat,
          layout: ref(LAYOUT_ENGINES.smetana),
          diagramDarkMode: ref(false),
          renderMode: ref(DEFAULT_RENDER_MODE),
          locale: ref("ru"),
          t: (key) => key,
        });
        return () => h("div");
      },
    }),
  );
  app.mount(document.createElement("div"));
  return { api, source, app };
}

describe("diagram render before the engine is loaded", () => {
  let finishBoot: () => void;

  beforeEach(() => {
    vi.useFakeTimers();
    engine.ready = false;
    engine.stored = null;
    engine.boot.mockReset();
    engine.boot.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finishBoot = () => {
            engine.ready = true;
            resolve();
          };
        }),
    );
  });
  afterEach(() => vi.useRealTimers());

  it("keeps waiting when the text changes and then draws the latest text", async () => {
    const { api, source, app } = mount();
    void api.bootEngine();
    source.value = "flowchart TD\nA-->C";
    await vi.advanceTimersByTimeAsync(2000);
    expect(api.error.value).toBe("");
    expect(api.isRendering.value).toBe(true);
    expect(engine.boot).toHaveBeenCalledTimes(1);

    finishBoot();
    await vi.advanceTimersByTimeAsync(10);
    expect(api.svg.value).toContain("A-->C");
    expect(api.isRendering.value).toBe(false);
    app.unmount();
  });

  it("shows the stored picture at once", async () => {
    engine.stored = "<svg>stored</svg>";
    const { api, source, app } = mount();
    void api.bootEngine();
    await vi.advanceTimersByTimeAsync(10);
    expect(api.svg.value).toBe("<svg>stored</svg>");
    expect(api.isRendering.value).toBe(false);

    // Картинка от прежнего текста больше не верна: снова видно ожидание.
    source.value = "flowchart TD\nA-->C";
    await vi.advanceTimersByTimeAsync(2000);
    expect(api.isRendering.value).toBe(true);
    app.unmount();
  });

  it("tries again by itself after a failed load", async () => {
    engine.boot.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const { api, app } = mount();
    void api.bootEngine();
    await vi.advanceTimersByTimeAsync(10);
    expect(api.error.value).toBe("preview.engineWaiting");

    await vi.advanceTimersByTimeAsync(3000);
    expect(api.error.value).toBe("");
    finishBoot();
    await vi.advanceTimersByTimeAsync(10);
    await nextTick();
    expect(api.svg.value).toContain("A-->B");
    app.unmount();
  });
});
