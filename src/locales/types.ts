import type { enMessages } from "./en/index";
import { messagesByLocale } from "./messages";

export type LocaleMessages = Record<string, string>;

export type LocaleKey = Extract<keyof typeof enMessages, string>;

export type TranslateFn = (
  key: LocaleKey,
  params?: Record<string, string | number>,
) => string;

export function isLocaleKey(key: string): key is LocaleKey {
  // Ключи во всех словарях одинаковы, поэтому годится любой загруженный.
  return Object.values(messagesByLocale).some((messages) =>
    Object.prototype.hasOwnProperty.call(messages, key),
  );
}
