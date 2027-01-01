<script setup lang="ts">
import { computed, onMounted, watch } from "vue";
import { scheduleEngineWarmup } from "@/pwa/engine-warmup";
import LanguageDiagramThumb from "@/components/site/LanguageDiagramThumb.vue";
import SiteFooter from "@/components/site/SiteFooter.vue";
import SiteHeader from "@/components/site/SiteHeader.vue";
import { useAppRouter } from "@/composables/useAppRouter";
import { useLocale } from "@/composables/useLocale";
import { DIAGRAM_LANGUAGE_MODULES } from "@/languages/registry";
import {
  LANGUAGE_GUIDES,
  resolveLocalizedSnippet,
  type LocalizedSnippet,
} from "@/languages/wiremark-reference";
import { LANGUAGE_RESOURCES } from "@/languages/resources";
import {
  LANGUAGE_PRIMERS,
  primerExample,
  type LocalizedExample,
} from "@/languages/primer";

const { locale, t } = useLocale();
const { route, navigateTo } = useAppRouter();

watch(
  () => route.value.languageId,
  () => {
    window.scrollTo(0, 0);
  },
  { immediate: true },
);

const language = computed(() =>
  DIAGRAM_LANGUAGE_MODULES.find((module) => module.id === route.value.languageId) ?? null,
);

const primer = computed(() =>
  language.value ? LANGUAGE_PRIMERS[language.value.id] : null,
);

/** Основные типы языка. */
const primerTypes = computed(() => primer.value?.types ?? []);

/** Типы расширения Mermaid Ext — отдельный раздел. */
const primerExtTypes = computed(() => primer.value?.extTypes ?? []);

const guide = computed(() =>
  language.value ? LANGUAGE_GUIDES[language.value.id] : undefined,
);

const resources = computed(() =>
  language.value ? LANGUAGE_RESOURCES[language.value.id] : [],
);

function exampleText(snippet: LocalizedExample): string {
  return primerExample(snippet, locale.value);
}

function exampleOf(snippet: LocalizedSnippet): string {
  return resolveLocalizedSnippet(snippet, locale.value);
}

const siteLinks = computed(() => resources.value.filter((link) => link.kind === "site"));
const libraryLinks = computed(() => resources.value.filter((link) => link.kind === "library"));

onMounted(scheduleEngineWarmup);
</script>

<template>
  <div
    v-if="language?.site && primer"
    class="site-page language-page"
  >
    <SiteHeader language-links />

    <main
      class="language-main"
      :class="{ 'language-main--guide': guide }"
    >
      <button
        class="btn btn-ghost language-back"
        type="button"
        @click="navigateTo('landing')"
      >
        {{ t("site.backHome") }}
      </button>

      <h1>{{ t(language.labelKey) }}</h1>
      <p class="language-summary">
        {{ t(language.site.summaryKey) }}
      </p>
      <p class="language-features">
        {{ t(language.site.featuresKey) }}
      </p>

      <template v-if="guide">
        <section aria-labelledby="language-types-title">
          <h2 id="language-types-title">
            {{ t("site.language.diagramTypes") }}
          </h2>
          <p class="language-lead">
            {{ t(guide.typesLeadKey) }}
          </p>
          <div class="language-entries">
            <article
              v-for="diagramType in guide.diagramTypes"
              :key="diagramType.id"
              class="language-entry"
              :aria-labelledby="`diagram-type-${diagramType.id}`"
            >
              <LanguageDiagramThumb
                :format="language.id"
                :source="exampleOf(diagramType.example)"
                :title="t(diagramType.titleKey)"
              />
              <h3 :id="`diagram-type-${diagramType.id}`">
                {{ t(diagramType.titleKey) }}
              </h3>
              <p>{{ t(diagramType.descriptionKey) }}</p>
              <pre class="language-example"><code>{{ exampleOf(diagramType.example) }}</code></pre>
            </article>
          </div>
        </section>

        <section aria-labelledby="language-keywords-title">
          <h2 id="language-keywords-title">
            {{ t("site.language.keywords") }}
          </h2>
          <p class="language-lead">
            {{ t(guide.keywordsLeadKey) }}
          </p>
          <p class="language-docs">
            <a
              :href="guide.componentsHref"
              target="_blank"
              rel="noopener noreferrer"
            >{{ t(guide.componentsLabelKey) }}</a>
            ·
            <a
              :href="guide.iconsHref"
              target="_blank"
              rel="noopener noreferrer"
            >{{ t(guide.iconsLabelKey) }}</a>
          </p>
          <div class="language-groups">
            <section
              v-for="group in guide.keywordGroups"
              :key="group.id"
              class="language-group"
              :aria-labelledby="`keyword-group-${group.id}`"
            >
              <h3 :id="`keyword-group-${group.id}`">
                {{ t(group.titleKey) }}
              </h3>
              <div class="language-keywords">
                <article
                  v-for="keyword in group.keywords"
                  :key="keyword.id"
                  class="language-entry"
                  :aria-labelledby="`keyword-${keyword.id}`"
                >
                  <h4 :id="`keyword-${keyword.id}`">
                    <code>{{ keyword.name }}</code>
                  </h4>
                  <p>{{ t(keyword.descriptionKey) }}</p>
                  <pre class="language-example"><code>{{ exampleOf(keyword.example) }}</code></pre>
                </article>
              </div>
            </section>
          </div>
        </section>
      </template>

      <template v-else>
        <section aria-labelledby="language-types-title">
          <h2 id="language-types-title">
            {{ t("site.language.types") }}
          </h2>
          <ul class="language-cards">
            <li
              v-for="diagramType in primerTypes"
              :key="diagramType.id"
              class="language-card"
            >
              <LanguageDiagramThumb
                :format="language.id"
                :source="exampleText(diagramType.example)"
                :title="t(diagramType.titleKey)"
              />
              <h3>{{ t(diagramType.titleKey) }}</h3>
              <p>{{ t(diagramType.summaryKey) }}</p>
              <p class="language-syntax">
                <span class="language-syntax-label">{{ t("site.language.syntax") }}</span>
                {{ t(diagramType.syntaxKey) }}
              </p>
              <pre
                class="language-example"
                :aria-label="t('site.language.example')"
              ><code>{{ exampleText(diagramType.example) }}</code></pre>
            </li>
          </ul>
        </section>

        <section
          v-if="primerExtTypes.length"
          aria-labelledby="language-ext-title"
        >
          <h2 id="language-ext-title">
            {{ t("site.ext.mermaid.title") }}
          </h2>
          <p class="language-lead">
            {{ t("site.ext.mermaid.lead") }}
          </p>
          <ul class="language-cards">
            <li
              v-for="diagramType in primerExtTypes"
              :key="diagramType.id"
              class="language-card"
            >
              <LanguageDiagramThumb
                :format="language.id"
                :source="exampleText(diagramType.example)"
                :title="t(diagramType.titleKey)"
              />
              <h3>{{ t(diagramType.titleKey) }}</h3>
              <p>{{ t(diagramType.summaryKey) }}</p>
              <p class="language-syntax">
                <span class="language-syntax-label">{{ t("site.language.syntax") }}</span>
                {{ t(diagramType.syntaxKey) }}
              </p>
              <pre
                class="language-example"
                :aria-label="t('site.language.example')"
              ><code>{{ exampleText(diagramType.example) }}</code></pre>
            </li>
          </ul>
          <p class="language-lead language-note">
            {{ t("site.ext.mermaid.note") }}
          </p>
        </section>

        <section aria-labelledby="language-keywords-title">
          <h2 id="language-keywords-title">
            {{ t("site.language.keywords") }}
          </h2>
          <ul class="language-cards">
            <li
              v-for="keyword in primer.keywords"
              :key="keyword.id"
              class="language-card"
            >
              <div class="language-keyword-head">
                <code>{{ keyword.token }}</code>
                <p>{{ t(keyword.hintKey) }}</p>
              </div>
              <pre
                class="language-example"
                :aria-label="t('site.language.example')"
              ><code>{{ exampleText(keyword.example) }}</code></pre>
            </li>
          </ul>
        </section>
      </template>

      <section aria-labelledby="language-sites-title">
        <h2 id="language-sites-title">
          {{ t("site.language.sites") }}
        </h2>
        <ul>
          <li
            v-for="link in siteLinks"
            :key="link.href"
          >
            <a
              :href="link.href"
              target="_blank"
              rel="noopener noreferrer"
            >{{ link.label }}</a>
          </li>
        </ul>
      </section>

      <section aria-labelledby="language-libraries-title">
        <h2 id="language-libraries-title">
          {{ t("site.language.libraries") }}
        </h2>
        <ul>
          <li
            v-for="link in libraryLinks"
            :key="link.href"
          >
            <a
              :href="link.href"
              target="_blank"
              rel="noopener noreferrer"
            >{{ link.label }}</a>
          </li>
        </ul>
      </section>

      <button
        class="btn btn-primary"
        type="button"
        @click="navigateTo('app')"
      >
        {{ t("site.openEditor") }}
      </button>
    </main>

    <SiteFooter />
  </div>
</template>

<style scoped>
.language-main {
  width: min(1080px, calc(100% - 32px));
  margin: 0 auto;
  padding: 32px 0 64px;
  display: grid;
  gap: 16px;
}

.language-main--guide {
  width: min(960px, calc(100% - 32px));
}

.language-back {
  justify-self: start;
}

.language-main h1 {
  margin: 0;
  font-size: clamp(1.8rem, 4vw, 2.4rem);
}

.language-summary,
.language-features,
.language-lead,
.language-entry p,
.language-docs {
  margin: 0;
  color: var(--text-muted);
  line-height: 1.5;
}

.language-main h2 {
  margin: 0 0 8px;
  font-size: 1rem;
}

.language-note {
  margin-top: 8px;
  font-size: 0.85rem;
  opacity: 0.85;
}

.language-main h3,
.language-main h4 {
  margin: 0;
}

.language-main h4 {
  font-size: 0.95rem;
}

.language-main ul {
  margin: 0;
  padding-left: 1.2rem;
  display: grid;
  gap: 6px;
}

.language-main .language-cards {
  list-style: none;
  margin: 0;
  padding: 0;
  gap: 12px;
  grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
}

.language-syntax {
  margin: 0;
  color: var(--text);
  line-height: 1.45;
}

.language-syntax-label {
  display: block;
  margin-bottom: 2px;
  color: var(--text-muted);
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.language-card {
  display: grid;
  gap: 8px;
  padding: 12px 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface);
}

.language-card h3 {
  margin: 0;
  font-size: 1rem;
}

.language-card p {
  margin: 0;
  color: var(--text-muted);
  line-height: 1.45;
}

.language-keyword-head {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 12px;
  align-items: baseline;
}

.language-keyword-head code {
  color: var(--accent);
  font-family: var(--font-mono);
  font-weight: 600;
}

.language-keyword-head p {
  flex: 1;
  min-width: 12rem;
}

.language-main a,
.language-main code {
  color: var(--accent);
}

.language-entries,
.language-groups,
.language-keywords {
  display: grid;
  gap: 12px;
}

.language-keywords {
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
}

.language-entry {
  display: grid;
  gap: 8px;
  align-content: start;
  padding: 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface);
}

.language-example {
  margin: 0;
  padding: 12px 14px;
  overflow: auto;
  border-radius: 8px;
  background: var(--surface-muted);
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 0.82rem;
  line-height: 1.45;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.language-example code {
  color: inherit;
  font-family: inherit;
}
</style>
