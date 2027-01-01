import { createApp } from "vue";
import { reportAppVisit } from "@/analytics";
import { useAnalytics } from "@/composables/useAnalytics";
import { applyDocumentLocale, readInitialLocale } from "@/composables/useLocale";
import { DEFAULT_LOCALE } from "@/constants/i18n";
import { ensureLocale } from "@/locales/messages";
import { loadDeploymentConfig } from "@/config/library-api";
import Root from "./Root.vue";
import { initInstallPromptCapture } from "./pwa/installPromptState";
import { registerAppServiceWorker } from "./pwa/serviceWorkerRegistration";
import "@/config/library-profiles";
import "./styles/app.css";
import "./styles/utilities.css";

async function boot(): Promise<void> {
  document.documentElement.dataset.c2gStage = "boot-enter";
  initInstallPromptCapture();
  void registerAppServiceWorker();
  const locale = readInitialLocale();
  await Promise.all([
    // Конфиг деплоя не должен держать старт: даже если сеть зависла,
    // монтируемся через 2 с в локальном режиме.
    Promise.race([
      loadDeploymentConfig(),
      new Promise((resolve) => setTimeout(resolve, 2000)),
    ]),
    // Без словаря вместо текста были бы ключи, поэтому его ждём. Если язык
    // не загрузился, пробуем английский.
    ensureLocale(locale).catch(() => ensureLocale(DEFAULT_LOCALE)),
  ]);
  applyDocumentLocale(locale);
  document.documentElement.dataset.c2gStage = "locale-done";
  const app = createApp(Root);
  // Ошибки рендера не глотаем: отдаём их диагностике в index.html,
  // чтобы вместо пустого экрана был текст ошибки.
  app.config.errorHandler = (error, _instance, info) => {
    console.error("[code2graph] render error:", info, error);
    window.dispatchEvent(
      new ErrorEvent("error", { error, message: info + ": " + String(error) }),
    );
  };
  app.mount("#app");
  document.documentElement.dataset.c2gStage = "mounted";
  document.documentElement.dataset.c2gMounted = "1";
  // Один визит на открытие приложения; язык интерфейса прикладывается к нему
  // (раз в сутки) — см. reportAppVisit в @/analytics/usage.
  reportAppVisit(locale);
}

void boot();

// Router-driven tracking (named routes, language pages): просмотры разделов
// идут как page/<раздел>. Сырые pageview по хешу сняты — в отчёте они
// дублировали page/*.
useAnalytics();
