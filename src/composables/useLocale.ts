import { ref, watch } from "vue";
import {
  DEFAULT_LOCALE,
  isAppLocale,
  localeDirection,
  STORAGE_KEY_LOCALE,
  type AppLocale,
} from "@/constants/i18n";
import type { LocaleKey } from "@/locales/types";
import { ensureLocale, formatMessage, messagesByLocale } from "@/locales/messages";
import { readStorageItem, writeStorageItem } from "@/core/safe-storage";

export function translateForLocale(
  locale: AppLocale,
  key: LocaleKey,
  params?: Record<string, string | number>,
): string {
  // Словарь невыбранного языка ещё не загружен — тогда молча берём fallback,
  // а не падаем на undefined.
  const dictionary = messagesByLocale[locale];
  const fallback = messagesByLocale[DEFAULT_LOCALE];
  const template = dictionary?.[key] ?? fallback?.[key] ?? key;
  return formatMessage(template, params);
}

const locale = ref<AppLocale>(readInitialLocale());

export function readInitialLocale(): AppLocale {
  const saved = readStorageItem(STORAGE_KEY_LOCALE);
  if (saved && isAppLocale(saved)) {
    return saved;
  }

  const browserLang = navigator.language.slice(0, 2).toLowerCase();
  if (isAppLocale(browserLang)) {
    return browserLang;
  }

  return DEFAULT_LOCALE;
}

function persistLocale(value: AppLocale): void {
  writeStorageItem(STORAGE_KEY_LOCALE, value);
}

/** Вызывается и при старте, до загрузки словаря: тогда описание не трогаем. */
export function applyDocumentLocale(value: AppLocale): void {
  document.documentElement.lang = value;
  document.documentElement.dir = localeDirection(value);
  document.title = "Code2Graph";
  if (!messagesByLocale[value]) {
    return;
  }

  const description = translateForLocale(value, "app.subtitle");
  document
    .querySelector('meta[name="description"]')
    ?.setAttribute("content", description);
}

watch(
  locale,
  (value) => {
    persistLocale(value);
    applyDocumentLocale(value);
  },
  { immediate: true },
);

export function useLocale() {
  function t(key: LocaleKey, params?: Record<string, string | number>): string {
    return translateForLocale(locale.value, key, params);
  }

  // Сначала грузим словарь, потом переключаем: иначе первый кадр
  // после смены языка покажет ключи вместо текста.
  async function setLocale(value: AppLocale): Promise<void> {
    try {
      await ensureLocale(value);
    } catch {
      // Без словаря вместо текста были бы ключи: остаёмся на прежнем языке.
      return;
    }
    locale.value = value;
  }

  return {
    locale,
    setLocale,
    t,
  };
}
