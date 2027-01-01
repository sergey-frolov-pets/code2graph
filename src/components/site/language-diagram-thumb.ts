import { LAYOUT_ENGINES } from "@/constants";
import { DEFAULT_RENDER_MODE } from "@/constants/render-settings";
import type { DiagramFormat } from "@/constants/diagram-format-ids";
import type { FormatContext } from "@/formats/types";
import { registerSamplePictures } from "@/services/instant-preview";
import { loadPrerenderedThumb } from "@/components/site/prerendered-thumbs";

registerSamplePictures(loadPrerenderedThumb);

const renderTailByFormat = new Map<string, Promise<void>>();

/**
 * Рисует пример со страницы языка тем же движком, что и редактор.
 * Очередь на формат не даёт движкам рендерить один и тот же тип параллельно.
 */
export async function renderLanguageDiagramThumb(
  format: DiagramFormat,
  source: string,
  dark: boolean,
): Promise<string> {
  const prerendered = await loadPrerenderedThumb(format, source, dark);
  if (prerendered) {
    return prerendered;
  }

  const context: FormatContext = {
    layout: LAYOUT_ENGINES.smetana,
    diagramDarkMode: dark,
    renderMode: DEFAULT_RENDER_MODE,
  };
  const key = `${format}:${dark ? "dark" : "light"}`;
  const previous = renderTailByFormat.get(key) ?? Promise.resolve();
  const render = previous.then(async () => {
    const { bootFormatEngine, renderDiagram } = await import("@/formats");
    await bootFormatEngine(format, context);
    return renderDiagram(format, source, context);
  });
  renderTailByFormat.set(
    key,
    render.then(
      () => undefined,
      () => undefined,
    ),
  );
  return render;
}
