import { computed, ref, watch, type Ref } from "vue";
import {
  applyPreviewBackground,
  applySvgAccessibility,
  applySvgSize,
  parseSvgCssSize,
  sizeFromSide,
  type ImageSize,
  type SizeAxis,
} from "@/utils/export";

export const STORAGE_KEY_IMAGE_SIZE = "code2graph-image-size";

/** Пин одной стороны. Вторая каждый раз считается из CSS-кадра SVG. */
export interface SizePin {
  axis: SizeAxis;
  value: number;
}

/** `null` — натуральный CSS-кадр SVG, без ручного пина. */
export type ImageSizeOverride = ImageSize | null;

const NATURAL_FALLBACK: ImageSize = { width: 800, height: 600 };

function readStoredPin(): SizePin | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_IMAGE_SIZE);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SizePin & ImageSize>;
    if (
      (parsed.axis === "width" || parsed.axis === "height") &&
      typeof parsed.value === "number" &&
      parsed.value > 0
    ) {
      return { axis: parsed.axis, value: parsed.value };
    }
    // Старый формат хранил обе стороны по отдельности. Берём ширину.
    if (typeof parsed.width === "number" && parsed.width > 0) {
      return { axis: "width", value: parsed.width };
    }
    return null;
  } catch {
    return null;
  }
}

/** Заголовок и описание для скринридеров; не заданы — нейтральный фолбэк. */
export interface ImageA11yOptions {
  title?: Ref<string>;
  description?: Ref<string>;
  /** Локализованный фолбэк, если `title` пуст. */
  fallbackTitle?: Ref<string>;
}

/**
 * Размер генерируемого изображения.
 * Ручной режим хранит пин одной оси. Вторая сторона считается из натурального
 * CSS-кадра текущего SVG и вместе с первой умещается в 64…4096 одним множителем.
 *
 * @param svgMarkup исходный SVG
 * @param previewBackground текущий фон предпросмотра — им закрашиваются
 *   вырезы под подписи, чтобы они совпадали с фоном диаграммы
 */
export function useImageSize(
  svgMarkup: Ref<string>,
  previewBackground?: Ref<string>,
  a11y?: ImageA11yOptions,
) {
  const pin = ref<SizePin | null>(readStoredPin());

  /** Натуральный CSS-кадр текущего SVG — для кнопки «сбросить». */
  const naturalSize = computed<ImageSize>(() => {
    if (!svgMarkup.value) return { ...NATURAL_FALLBACK };
    return parseSvgCssSize(svgMarkup.value, NATURAL_FALLBACK);
  });

  const aspect = computed(() => {
    const frame = naturalSize.value;
    return frame.width > 0 ? frame.height / frame.width : 1;
  });

  const activeSize = computed<ImageSize>(() => {
    if (!pin.value) return naturalSize.value;
    return sizeFromSide(pin.value.axis, pin.value.value, aspect.value);
  });

  const isCustom = computed(() => pin.value !== null);

  const sizedMarkup = computed(() => {
    if (!svgMarkup.value) return svgMarkup.value;
    // Фон диаграммы применяется всегда (и при натуральном размере): вырезы
    // под подписи в SVG нарисованы цветом темы, а не выбранным фоном.
    const markup = applyPreviewBackground(
      svgMarkup.value,
      previewBackground?.value ?? "",
    );
    // Доступность — последним шагом: префиксация id должна видеть финальный
    // документ, включая clipPath, добавленные фоном.
    const accessible = applySvgAccessibility(markup, {
      title: a11y?.title?.value,
      description: a11y?.description?.value,
      fallbackTitle: a11y?.fallbackTitle?.value,
    }).svg;
    if (!pin.value) return accessible;
    return applySvgSize(accessible, activeSize.value);
  });

  function setWidth(width: number): void {
    if (!Number.isFinite(width) || width <= 0) return;
    pin.value = { axis: "width", value: width };
  }

  function setHeight(height: number): void {
    if (!Number.isFinite(height) || height <= 0) return;
    pin.value = { axis: "height", value: height };
  }

  /** Пин ширины. Высота пересчитывается из кадра, а не берётся из аргумента. */
  function setSize(width: number, _height: number): void {
    setWidth(width);
  }

  function resetSize(): void {
    pin.value = null;
  }

  watch(
    pin,
    (value) => {
      try {
        if (value) {
          localStorage.setItem(STORAGE_KEY_IMAGE_SIZE, JSON.stringify(value));
        } else {
          localStorage.removeItem(STORAGE_KEY_IMAGE_SIZE);
        }
      } catch {
        // приватный режим / нет storage — размер просто не запомнится
      }
    },
    { deep: true },
  );

  return {
    naturalSize,
    activeSize,
    isCustom,
    sizedMarkup,
    setSize,
    setWidth,
    setHeight,
    resetSize,
  };
}
