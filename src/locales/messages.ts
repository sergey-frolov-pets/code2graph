import type { AppLocale } from "@/constants/i18n";
import type { LocaleMessages } from "./types";

export type { LocaleMessages } from "./types";

/**
 * Загрузчики словарей. Каждый язык лежит в своём чанке, английский тоже:
 * словарь весит больше, чем Vue, и второй язык на первом экране не нужен.
 * Полноту словарей держит проверка ключей, поэтому запасной текст не требуется.
 */
const loaders: Record<AppLocale, () => Promise<LocaleMessages>> = {
  en: () => import("./en").then((m) => m.enMessages),
  ru: () => import("./ru").then((m) => m.ruMessages),
  es: () => import("./es").then((m) => m.esMessages),
  zh: () => import("./zh").then((m) => m.zhMessages),
  ja: () => import("./ja").then((m) => m.jaMessages),
  hi: () => import("./hi").then((m) => m.hiMessages),
  pt: () => import("./pt").then((m) => m.ptMessages),
  de: () => import("./de").then((m) => m.deMessages),
  ar: () => import("./ar").then((m) => m.arMessages),
};

/** Загруженные словари. Появляются после ensureLocale. */
export const messagesByLocale: Partial<Record<AppLocale, LocaleMessages>> = {};

const pending = new Map<AppLocale, Promise<void>>();

/** Гарантирует, что словарь языка загружен. Повторные вызовы делят один запрос. */
export function ensureLocale(locale: AppLocale): Promise<void> {
  if (messagesByLocale[locale]) {
    return Promise.resolve();
  }
  const running = pending.get(locale);
  if (running) {
    return running;
  }
  const loading = loaders[locale]()
    .then((messages) => {
      messagesByLocale[locale] = messages;
      pending.delete(locale);
    })
    .catch((error) => {
      pending.delete(locale);
      throw error;
    });
  pending.set(locale, loading);
  return loading;
}

export function formatMessage(
  template: string,
  params?: Record<string, string | number>,
): string {
  if (!params) {
    return template;
  }

  return template.replace(/\{(\w+)\}/g, (_, key: string) => {
    const value = params[key];
    return value !== undefined ? String(value) : `{${key}}`;
  });
}
