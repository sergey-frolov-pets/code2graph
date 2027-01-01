import { LAYOUT_ENGINES, type LayoutEngine } from "@/constants";
import {
  DEFAULT_DIAGRAM_FONT_FAMILY,
  DEFAULT_DIAGRAM_FONT_STYLE,
  DEFAULT_DIAGRAM_FONT_WEIGHT,
  DEFAULT_PREVIEW_BG,
} from "@/constants/editor-settings";
import type { AppLocale } from "@/constants/i18n";
import { getPlantUmlDefaultSource } from "@/constants/samples/plantuml-default-source";

export interface DefaultPreviewInput {
  source: string;
  locale: AppLocale;
  layout: LayoutEngine;
  diagramDarkMode: boolean;
  diagramBackground: string;
  diagramTextColor: string;
  diagramFontFamily: string;
  diagramFontWeight: string;
  diagramFontStyle: string;
}

const previews = import.meta.glob("../../assets/default-preview/*.svg", {
  query: "?raw",
  import: "default",
}) as Record<string, () => Promise<string>>;

/** Настройки, с которыми открывается редактор при первом входе. */
export function defaultPreviewInput(
  locale: AppLocale,
  dark: boolean,
): DefaultPreviewInput {
  return {
    source: getPlantUmlDefaultSource(locale),
    locale,
    layout: LAYOUT_ENGINES.smetana,
    diagramDarkMode: dark,
    diagramBackground: dark ? DEFAULT_PREVIEW_BG.dark : DEFAULT_PREVIEW_BG.light,
    diagramTextColor: "",
    diagramFontFamily: DEFAULT_DIAGRAM_FONT_FAMILY,
    diagramFontWeight: DEFAULT_DIAGRAM_FONT_WEIGHT,
    diagramFontStyle: DEFAULT_DIAGRAM_FONT_STYLE,
  };
}

/**
 * Движок PlantUML весит 1,7 МБ сжатым, на мобильной сети это много секунд.
 * Стартовая диаграмма поэтому нарисована заранее тем же движком
 * (scripts/prerender-diagrams.mjs). Если изменён текст или вид,
 * возвращает null, и картинку рисует движок.
 */
export async function loadDefaultPreview(
  input: DefaultPreviewInput,
): Promise<string | null> {
  const { locale, diagramDarkMode: dark } = input;
  const expected = defaultPreviewInput(locale, dark);
  const keys = Object.keys(expected) as (keyof DefaultPreviewInput)[];
  if (keys.some((key) => input[key] !== expected[key])) {
    return null;
  }
  const load =
    previews[
      `../../assets/default-preview/${locale}-${dark ? "dark" : "light"}.svg`
    ];
  return load ? load().catch(() => null) : null;
}
