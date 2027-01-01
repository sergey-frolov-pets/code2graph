import type { DiagramFormat } from "@/constants/diagram-format-ids";
import {
  defaultPreviewInput,
  loadDefaultPreview,
  type DefaultPreviewInput,
} from "@/services/plantuml/default-preview";

type SampleLoader = (
  format: DiagramFormat,
  source: string,
  dark: boolean,
) => Promise<string | null>;

let sampleLoader: SampleLoader | null = null;

/**
 * Примеры открывают с лендинга и страниц языков. Они приносят свой загрузчик,
 * а редактор без них не качает лишнего.
 */
export function registerSamplePictures(loader: SampleLoader): void {
  sampleLoader = loader;
}

/** Вид, с которым примеры нарисованы при сборке. */
function hasDefaultLook(input: DefaultPreviewInput): boolean {
  const expected = {
    ...defaultPreviewInput(input.locale, input.diagramDarkMode),
    source: input.source,
  };
  return (Object.keys(expected) as (keyof DefaultPreviewInput)[]).every(
    (key) => input[key] === expected[key],
  );
}

/** Картинка, нарисованная при сборке: стартовая диаграмма или пример лендинга. */
export async function loadInstantPreview(
  format: DiagramFormat,
  input: DefaultPreviewInput,
): Promise<string | null> {
  if (!hasDefaultLook(input)) {
    return null;
  }
  const preview = format === "plantuml" ? await loadDefaultPreview(input) : null;
  if (preview) {
    return preview;
  }
  return sampleLoader?.(format, input.source, input.diagramDarkMode) ?? null;
}
