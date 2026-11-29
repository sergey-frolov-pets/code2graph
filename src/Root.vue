<script setup lang="ts">
import { computed, defineAsyncComponent, defineComponent, h, watch } from "vue";
import AppUpdateBanner from "@/components/AppUpdateBanner.vue";
import { bindAppRouterListeners, useAppRouter } from "@/composables/useAppRouter";

const pageLoading = defineComponent({
  name: "PageLoading",
  setup() {
    return () =>
      h(
        "div",
        {
          class: "app-boot-placeholder",
          role: "status",
          "aria-live": "polite",
          "aria-label": "Code2Graph",
        },
        [
          h("span", { class: "app-boot-placeholder__spinner", "aria-hidden": "true" }),
          h("span", "Загрузка…"),
        ],
      );
  },
});

function reloadWithoutCache(): void {
  const url = new URL(window.location.href);
  url.searchParams.set("v", String(Date.now()));
  window.location.replace(url.toString());
}

const pageError = defineComponent({
  name: "PageLoadError",
  setup() {
    return () =>
      h(
        "div",
        {
          class: "app-boot-error",
          role: "alert",
          style:
            "max-width:34rem;margin:10vh auto 0;padding:20px;font:14px/1.5 system-ui,sans-serif;" +
            "color:#111;background:#fff;border-radius:12px;box-shadow:0 6px 24px rgba(0,0,0,.12)",
        },
        [
          h(
            "p",
            { style: "font-weight:600;font-size:16px;margin:0 0 10px" },
            "Code2Graph не открылся",
          ),
          h(
            "p",
            { style: "margin:0" },
            "Страница не загрузилась. Так бывает, когда браузер держит старую версию после обновления.",
          ),
          h(
            "button",
            {
              type: "button",
              style:
                "margin-top:14px;padding:10px 16px;font:inherit;border-radius:8px;border:1px solid #0f6cbd;" +
                "background:#0f6cbd;color:#fff;cursor:pointer",
              onClick: reloadWithoutCache,
            },
            "Перезагрузить",
          ),
        ],
      );
  },
});

const asyncPage = (loader: () => Promise<{ default: object }>) =>
  defineAsyncComponent({
    loader,
    delay: 0,
    loadingComponent: pageLoading,
    errorComponent: pageError,
  });

const App = asyncPage(() => import("@/App.vue"));
const LandingPage = asyncPage(() => import("@/pages/LandingPage.vue"));
const AccountPage = asyncPage(() => import("@/pages/AccountPage.vue"));
const LanguagePage = asyncPage(() => import("@/pages/LanguagePage.vue"));
const McpPage = asyncPage(() => import("@/pages/McpPage.vue"));
const PreviewPage = asyncPage(() => import("@/pages/PreviewPage.vue"));
const AiChatSharePage = asyncPage(() => import("@/pages/AiChatSharePage.vue"));
const LoginPage = asyncPage(() => import("@/pages/LoginPage.vue"));
const RegisterPage = asyncPage(() => import("@/pages/RegisterPage.vue"));

bindAppRouterListeners();

const { route } = useAppRouter();

watch(
  () =>
    `${route.value.name}:${route.value.languageId ?? ""}:${route.value.diagramSlug ?? ""}`,
  () => {
    window.scrollTo(0, 0);
  },
);

const view = computed(() => {
  switch (route.value.name) {
    case "login":
      return LoginPage;
    case "register":
      return RegisterPage;
    case "account":
      return AccountPage;
    case "app":
      return App;
    case "language":
      return LanguagePage;
    case "mcp":
      return McpPage;
    case "preview":
      return PreviewPage;
    case "aiChatShare":
      return AiChatSharePage;
    case "diagram":
    case "clipboard":
    case "sample":
    case "libraryLink":
      return App;
    default:
      return LandingPage;
  }
});
</script>

<template>
  <AppUpdateBanner />
  <component :is="view" />
</template>
