<script setup lang="ts">
import SiteFooter from "@/components/site/SiteFooter.vue";
import SiteHeader from "@/components/site/SiteHeader.vue";
import { useAppRouter } from "@/composables/useAppRouter";
import { useLocale } from "@/composables/useLocale";

const SKILL_URL = "/agent-skill.md";

const PROMPTS_EXAMPLE = `# 1. Agent fetches a ready prompt by request
curl "https://www.code2graph.example/prompts/mermaid?request=sequence%20auth" \
  -H "Authorization: Bearer $AGENT_API_TOKEN"

# 2. Agent generates diagram code using that prompt
#    (its own system prompt + page from the response)

# 3. Finished code renders to SVG/PNG without an LLM
curl "https://www.code2graph.example/render/mermaid/<urlencoded-source>.svg?token=$TOKEN"`;

const { t } = useLocale();
const { navigateTo } = useAppRouter();
</script>

<template>
  <div class="site-page mcp-page">
    <SiteHeader />

    <main class="mcp-main">
      <button
        class="btn btn-ghost mcp-back"
        type="button"
        @click="navigateTo('landing')"
      >
        {{ t("site.backHome") }}
      </button>

      <h1 class="mcp-title">
        {{ t("site.mcp.pageTitle") }}
      </h1>
      <p class="mcp-lead">
        {{ t("site.mcp.summary") }}
      </p>

      <section aria-labelledby="mcp-how-title">
        <h2 id="mcp-how-title">
          {{ t("site.mcp.howTitle") }}
        </h2>
        <ol class="mcp-steps">
          <li>{{ t("site.mcp.step1") }}</li>
          <li>{{ t("site.mcp.step2") }}</li>
          <li>{{ t("site.mcp.step3") }}</li>
        </ol>
        <pre class="mcp-config"><code>{{ PROMPTS_EXAMPLE }}</code></pre>
      </section>

      <section aria-labelledby="mcp-catalog-title">
        <h2 id="mcp-catalog-title">
          {{ t("site.mcp.catalogTitle") }}
        </h2>
        <p>{{ t("site.mcp.catalogText") }}</p>
      </section>

      <section aria-labelledby="mcp-api-title">
        <h2 id="mcp-api-title">
          {{ t("site.mcp.apiTitle") }}
        </h2>
        <p>{{ t("site.mcp.apiText") }}</p>
        <ul>
          <li>
            <code>GET /prompts</code> — {{ t("site.mcp.apiPromptsIndex") }}
          </li>
          <li>
            <code>GET /prompts/&#123;lang&#125;?request=&#8230;</code> — {{ t("site.mcp.apiPromptsResolve") }}
          </li>
          <li>
            <code>GET /render/&#123;lang&#125;/&#123;source&#125;.&#123;ext&#125;</code> — {{ t("site.mcp.apiRender") }}
          </li>
        </ul>
        <p class="mcp-note">
          {{ t("site.mcp.staticNote") }}
        </p>
        <p>
          <a
            class="mcp-skill-link"
            :href="SKILL_URL"
            target="_blank"
            rel="noopener"
          >{{ t("site.mcp.skillLink") }}</a>
        </p>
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
.mcp-main {
  width: min(720px, calc(100% - 32px));
  margin: 0 auto;
  padding: 32px 0 64px;
  display: grid;
  gap: 16px;
}

.mcp-back {
  justify-self: start;
}

.mcp-title {
  margin: 0;
  font-size: clamp(1.8rem, 4vw, 2.4rem);
}

.mcp-lead,
.mcp-main p,
.mcp-note {
  margin: 0;
  color: var(--text-muted);
  line-height: 1.5;
}

.mcp-main h2 {
  margin: 0 0 8px;
  font-size: 1rem;
}

.mcp-steps {
  margin: 0;
  padding-left: 1.2rem;
  display: grid;
  gap: 8px;
}

.mcp-main ul {
  margin: 0;
  padding-left: 1.2rem;
  display: grid;
  gap: 8px;
}

.mcp-main code {
  color: var(--accent);
}

.mcp-config {
  margin: 0;
  padding: 16px;
  overflow: auto;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface);
  color: var(--text);
  font-size: 0.85rem;
  line-height: 1.45;
}

.mcp-config code {
  color: inherit;
}

.mcp-skill-link {
  color: var(--accent);
}
</style>
