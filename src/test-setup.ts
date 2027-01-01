import { ensureLocale } from "@/locales/messages";

// Приложение загружает словарь до первого рендера, тестам он нужен так же.
await ensureLocale("en");
