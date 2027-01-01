import { SUPPORTED_LOCALES } from "@/constants/i18n";
import type { DiagramFormat } from "@/constants/diagram-format-ids";
import { D2_PRIMER } from "@/languages/primers/d2";

const thumbLoaders = import.meta.glob("../../assets/prerendered-thumbs/*.svg", {
  query: "?raw",
  import: "default",
}) as Record<string, () => Promise<string>>;

export function prerenderedThumbFileName(locale: string, dark: boolean): string {
  return `d2-${locale}-${dark ? "dark" : "light"}.svg`;
}

/**
 * Первый пример D2 стоит на лендинге, а движок D2 весит больше 8 МБ даже
 * сжатым. Поэтому картинка нарисована заранее. Совпадение с движком держит
 * prerendered-thumbs.test.ts. Для остальных диаграмм возвращает null.
 */
export async function loadPrerenderedThumb(
  format: DiagramFormat,
  source: string,
  dark: boolean,
): Promise<string | null> {
  if (format !== "d2") {
    return null;
  }
  const example = D2_PRIMER.types[0]?.example;
  const locale = SUPPORTED_LOCALES.find((item) => example?.[item] === source);
  if (!locale) {
    return null;
  }
  const load =
    thumbLoaders[
      `../../assets/prerendered-thumbs/${prerenderedThumbFileName(locale, dark)}`
    ];
  return load ? load().catch(() => null) : null;
}
