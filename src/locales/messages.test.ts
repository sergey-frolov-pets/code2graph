// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { translateForLocale } from "@/composables/useLocale";
import { ensureLocale, messagesByLocale } from "@/locales/messages";

describe("ленивые словари", () => {
  it("до загрузки отдаёт fallback и не падает", () => {
    expect(messagesByLocale.de).toBeUndefined();
    const text = translateForLocale("de", "app.subtitle");
    expect(typeof text).toBe("string");
    expect(text.length).toBeGreaterThan(0);
  });

  it("после ensureLocale словарь доступен и перевод отличается от английского", async () => {
    await ensureLocale("de");
    expect(messagesByLocale.de).toBeDefined();
    expect(translateForLocale("de", "app.subtitle")).not.toBe(
      translateForLocale("en", "app.subtitle"),
    );
  });

  it("повторный вызов не грузит словарь заново", async () => {
    const first = messagesByLocale.de;
    await ensureLocale("de");
    expect(messagesByLocale.de).toBe(first);
  });
});
