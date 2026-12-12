/**
 * Рендер PowerMapper в Code2Graph.
 * Файлы с ручной раскладкой (x/y/pin, via, labelAt, strip, reports style)
 * рисуются тем же `computeLayout` + `renderSvg`, что и в PowerMapper.
 * Ширина текста карточки и подписи берётся из `textWidth` PowerMapper.
 */
import { computeLayout } from "@/services/powermap-studio/layout/layout";
import { stripIsDefault } from "@/services/powermap-studio/model/strip";
import type { PowerMapDoc } from "@/services/powermap-studio/model/doc";
import { renderSvg } from "@/services/powermap-studio/render/svg";
import { THEMES } from "@/services/powermap-studio/theme";

const STUDIO_DOCS = new WeakMap<object, PowerMapDoc>();

/** Запомнить документ, собранный из текста PowerMapper, на модели движка. */
export function rememberStudioDoc(model: object, doc: PowerMapDoc): void {
  STUDIO_DOCS.set(model, doc);
}

export function studioDocOf(model: object): PowerMapDoc | undefined {
  return STUDIO_DOCS.get(model);
}

/** Файл несёт раскладку PowerMapper, старый строковый рендер её не повторит. */
export function docUsesStudioLayout(doc: PowerMapDoc): boolean {
  if (Object.keys(doc.positions).length > 0) return true;
  if (doc.reportsStyle !== "solid") return true;
  if (!stripIsDefault(doc.strip)) return true;
  return doc.relations.some(
    (relation) =>
      relation.line !== undefined ||
      (relation.via?.length ?? 0) > 0 ||
      relation.fromSide !== undefined ||
      relation.toSide !== undefined ||
      relation.fromAlong !== undefined ||
      relation.toAlong !== undefined ||
      relation.labelAt !== undefined,
  );
}

export interface StudioRenderOptions {
  dark?: boolean;
  mono?: boolean;
}

/**
 * SVG как у экспорта PowerMapper: отступ 16, фон, легенда по флагу документа,
 * полный вид карточки.
 */
export function renderStudioSvg(doc: PowerMapDoc, options: StudioRenderOptions = {}): string {
  const theme = options.mono ? THEMES.mono : options.dark ? THEMES.dark : THEMES.light;
  const layout = computeLayout(doc, theme, "full");
  return renderSvg(doc, layout, {
    theme,
    padding: 16,
    background: true,
    legend: doc.legend.on,
    view: "full",
  });
}
