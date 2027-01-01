import { SUPPORTED_LOCALES, type AppLocale } from "@/constants/i18n";
import type { DiagramFormat } from "@/constants/diagram-format-ids";
import { PUBLIC_LANGUAGE_PAGES } from "@/components/site/language-pages";
import { LANGUAGE_PRIMERS } from "@/languages/primer";

const thumbLoaders = import.meta.glob("../../assets/prerendered-thumbs/*.svg", {
  query: "?raw",
  import: "default",
}) as Record<string, () => Promise<string>>;

export interface PrerenderedThumb {
  format: DiagramFormat;
  typeId: string;
}

/** Первый сценарий лендинга и по одному примеру каждого языка. */
export function listPrerenderedThumbs(): PrerenderedThumb[] {
  return [
    { format: "mermaid", typeId: "sequence" },
    ...PUBLIC_LANGUAGE_PAGES.map(({ id }) => ({
      format: id,
      typeId: LANGUAGE_PRIMERS[id].types[0]!.id,
    })),
  ];
}

export function prerenderedThumbSource(
  thumb: PrerenderedThumb,
  locale: AppLocale,
): string {
  const type = LANGUAGE_PRIMERS[thumb.format].types.find(
    (item) => item.id === thumb.typeId,
  );
  return type?.example[locale] ?? "";
}

export function prerenderedThumbName(
  thumb: PrerenderedThumb,
  locale: AppLocale,
  dark: boolean,
): string {
  return `${thumb.format}-${thumb.typeId}-${locale}-${dark ? "dark" : "light"}`;
}

/**
 * Примеры на лендинге нарисованы заранее (scripts/prerender-diagrams.mjs):
 * движки ради них весят мегабайты. Свежесть картинок держит
 * prerendered-thumbs.test.ts. Для остальных диаграмм возвращает null.
 */
export async function loadPrerenderedThumb(
  format: DiagramFormat,
  source: string,
  dark: boolean,
): Promise<string | null> {
  for (const thumb of listPrerenderedThumbs()) {
    if (thumb.format !== format) {
      continue;
    }
    const locale = SUPPORTED_LOCALES.find(
      (item) => prerenderedThumbSource(thumb, item) === source,
    );
    if (locale) {
      const name = prerenderedThumbName(thumb, locale, dark);
      const load = thumbLoaders[`../../assets/prerendered-thumbs/${name}.svg`];
      return load ? load().catch(() => null) : null;
    }
  }
  return null;
}
