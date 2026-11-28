<script setup lang="ts">
import { computed, ref } from "vue";
import {
  DIAGRAM_DETAIL_LIMITS,
  DIAGRAM_SIZE_PRESETS,
  DETAIL_DEGRADATION_LADDER,
  DEFAULT_DIAGRAM_AUDIENCE,
  DEFAULT_DIAGRAM_DETAIL,
  DEFAULT_DIAGRAM_SIZE,
  type DiagramAudience,
  type DiagramDetail,
  type DiagramSize,
} from "@shared/diagram-handles";
import { scaffoldDiagram } from "@shared/agent-diagram";
import { useLocale } from "@/composables/useLocale";

const props = withDefaults(
  defineProps<{
    /** Landing variant: no headings of its own, tighter grid. */
    compact?: boolean;
  }>(),
  { compact: false },
);

const TABS = [
  { format: "plantuml", type: "activity" },
  { format: "mermaid", type: "flowchart" },
  { format: "d2", type: "flowchart" },
  { format: "structurizr", type: "c4_container" },
] as const;

/** The sample the receipt talks about - fixed so the demo is reproducible. */
const SAMPLE = { nodes: 15, edges: 22 };

const { t } = useLocale();

const size = ref<DiagramSize>(DEFAULT_DIAGRAM_SIZE);
const detail = ref<DiagramDetail>(DEFAULT_DIAGRAM_DETAIL);
const audience = ref<DiagramAudience>(DEFAULT_DIAGRAM_AUDIENCE);
const tab = ref(0);

const SIZES = [
  { value: "doc-inline", key: "site.mcp.handlesSizeDoc" },
  { value: "slide-16x9", key: "site.mcp.handlesSizeSlide" },
  { value: "social-og", key: "site.mcp.handlesSizeSocial" },
  { value: "print-a4", key: "site.mcp.handlesSizePrint" },
] as const;

const DETAILS = [
  { value: "faithful", key: "site.mcp.handlesDetailFaithful" },
  { value: "balanced", key: "site.mcp.handlesDetailBalanced" },
  { value: "simplified", key: "site.mcp.handlesDetailSimplified" },
] as const;

const AUDIENCES = [
  { value: "engineer", key: "site.mcp.handlesAudienceEngineer" },
  { value: "mixed", key: "site.mcp.handlesAudienceMixed" },
  { value: "executive", key: "site.mcp.handlesAudienceExecutive" },
] as const;

const preset = computed(() => DIAGRAM_SIZE_PRESETS[size.value]);
const limits = computed(() => DIAGRAM_DETAIL_LIMITS[detail.value]);
const nodeLimit = computed(() => limits.value.nodes ?? Number.POSITIVE_INFINITY);
const edgeLimit = computed(() => limits.value.edges ?? Number.POSITIVE_INFINITY);
const over = computed(
  () => SAMPLE.nodes > nodeLimit.value || SAMPLE.edges > edgeLimit.value,
);
const limitsText = computed(
  () => `${limits.value.nodes ?? "—"} / ${limits.value.edges ?? "—"}`,
);

const frame = computed(() =>
  preset.value.height
    ? `${preset.value.width}×${preset.value.height}`
    : `${preset.value.width}`,
);

const activeTab = computed(() => TABS[tab.value] ?? TABS[0]);

const scaffold = computed(() =>
  scaffoldDiagram({
    format: activeTab.value.format,
    diagramType: activeTab.value.type,
    count: 4,
    size: size.value,
    detail: detail.value,
    audience: audience.value,
  }),
);

const buttonClass = (active: boolean): string =>
  active ? "handles__choice handles__choice--on" : "handles__choice";
</script>

<template>
  <section
    class="handles"
    :class="{ 'handles--compact': props.compact }"
    aria-labelledby="handles-title"
  >
    <header class="handles__head">
      <p
        v-if="!props.compact"
        class="handles__eyebrow"
      >
        {{ t("site.mcp.handlesEyebrow") }}
      </p>
      <h2
        id="handles-title"
        class="handles__title"
      >
        {{ t("site.mcp.handlesTitle") }}
      </h2>
      <p class="handles__lead">
        {{ t("site.mcp.handlesLead") }}
      </p>
    </header>

    <div class="handles__grid">
      <fieldset class="handles__group">
        <legend>{{ t("site.mcp.handlesSize") }}</legend>
        <div class="handles__choices">
          <button
            v-for="item in SIZES"
            :key="item.value"
            type="button"
            :class="buttonClass(size === item.value)"
            :aria-pressed="size === item.value"
            @click="size = item.value"
          >
            {{ t(item.key) }}
          </button>
        </div>
      </fieldset>

      <fieldset class="handles__group">
        <legend>{{ t("site.mcp.handlesDetail") }}</legend>
        <div class="handles__choices">
          <button
            v-for="item in DETAILS"
            :key="item.value"
            type="button"
            :class="buttonClass(detail === item.value)"
            :aria-pressed="detail === item.value"
            @click="detail = item.value"
          >
            {{ t(item.key) }}
          </button>
        </div>
      </fieldset>

      <fieldset class="handles__group">
        <legend>{{ t("site.mcp.handlesAudience") }}</legend>
        <div class="handles__choices">
          <button
            v-for="item in AUDIENCES"
            :key="item.value"
            type="button"
            :class="buttonClass(audience === item.value)"
            :aria-pressed="audience === item.value"
            @click="audience = item.value"
          >
            {{ t(item.key) }}
          </button>
        </div>
      </fieldset>

      <dl class="handles__facts">
        <div>
          <dt>{{ t("site.mcp.handlesFrame") }}</dt>
          <dd><code>{{ frame }} px</code></dd>
        </div>
        <div>
          <dt>{{ t("site.mcp.handlesLabels") }}</dt>
          <dd><code>{{ preset.fontPx }} px</code></dd>
        </div>
        <div>
          <dt>{{ t("site.mcp.handlesSpacing") }}</dt>
          <dd><code>{{ preset.nodeSpacing }} / {{ preset.rankSpacing }} / {{ preset.pad }}</code></dd>
        </div>
        <div>
          <dt>{{ t("site.mcp.handlesCeiling") }}</dt>
          <dd><code>{{ limitsText }}</code></dd>
        </div>
      </dl>
    </div>

    <p class="handles__status">
      <span class="handles__status-label">
        {{ t("site.mcp.handlesSampleCounts") }}
      </span>
      <span v-if="over">
        {{ t("site.mcp.handlesOver") }}
        <code
          v-for="step in DETAIL_DEGRADATION_LADDER"
          :key="step"
          class="handles__step"
        >{{ step }}</code>
      </span>
      <span v-else>{{ t("site.mcp.handlesWithin") }}</span>
    </p>

    <div class="handles__source">
      <div class="handles__tabs">
        <button
          v-for="(item, index) in TABS"
          :key="item.format"
          type="button"
          :class="buttonClass(tab === index)"
          :aria-pressed="tab === index"
          @click="tab = index"
        >
          {{ item.format }}
        </button>
      </div>
      <pre class="handles__code"><code>{{ scaffold.source }}</code></pre>
      <p class="handles__note">
        {{ t("site.mcp.handlesSource") }}
      </p>
      <p
        v-if="!scaffold.sizeApplied"
        class="handles__warn"
      >
        {{ t("site.mcp.handlesNotWired") }}
      </p>
      <p class="handles__fidelity">
        <span>fidelity</span>
        {{ scaffold.fidelity }}
      </p>
    </div>
  </section>
</template>

<style scoped>
.handles {
  display: grid;
  gap: 16px;
  padding: 24px;
  border: 1px solid var(--border);
  border-radius: calc(var(--radius) * 1.5);
  background: var(--surface);
}

.handles--compact {
  padding: 16px;
  gap: 12px;
}

.handles__head {
  display: grid;
  gap: 6px;
}

.handles__eyebrow {
  margin: 0;
  font-size: 0.75rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--text-muted);
}

.handles__title {
  margin: 0;
  font-size: clamp(1.15rem, 2.4vw, 1.5rem);
}

.handles__lead {
  margin: 0;
  color: var(--text-muted);
  line-height: 1.5;
  max-width: 60ch;
}

.handles__grid {
  display: grid;
  gap: 16px;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
}

.handles__group {
  margin: 0;
  padding: 0;
  border: 0;
  display: grid;
  gap: 6px;
  min-width: 0;
}

.handles__group legend {
  padding: 0;
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--text-muted);
}

.handles__choices,
.handles__tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.handles__choice {
  padding: 6px 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 0.85rem;
  cursor: pointer;
}

.handles__choice:hover {
  border-color: var(--accent);
}

.handles__choice--on {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 14%, transparent);
  color: var(--accent);
}

.handles__facts {
  margin: 0;
  display: grid;
  gap: 6px;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  align-content: start;
}

.handles__facts div {
  display: grid;
  gap: 2px;
}

.handles__facts dt {
  font-size: 0.72rem;
  color: var(--text-muted);
}

.handles__facts dd {
  margin: 0;
}

.handles__facts code,
.handles__step {
  font-size: 0.82rem;
}

.handles__status {
  margin: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font-size: 0.88rem;
  color: var(--text-muted);
}

.handles__status-label {
  color: var(--text);
}

.handles__step {
  padding: 2px 6px;
  border: 1px dashed var(--border);
  border-radius: 6px;
  color: var(--accent);
}

.handles__source {
  display: grid;
  gap: 8px;
}

.handles__code {
  margin: 0;
  padding: 12px;
  max-height: 240px;
  overflow: auto;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
  color: var(--text);
  font-size: 0.82rem;
  line-height: 1.45;
  text-align: start;
  direction: ltr;
}

.handles__code code {
  color: inherit;
}

.handles__note,
.handles__warn,
.handles__fidelity {
  margin: 0;
  font-size: 0.82rem;
  line-height: 1.45;
  color: var(--text-muted);
}

.handles__warn {
  color: var(--accent);
}

.handles__fidelity span {
  padding: 1px 6px;
  margin-inline-end: 6px;
  border: 1px solid var(--border);
  border-radius: 6px;
  font-size: 0.72rem;
  text-transform: uppercase;
  letter-spacing: 0.06em;
}

.handles__fidelity {
  font-family: var(--font-mono, ui-monospace, monospace);
  word-break: break-word;
}
</style>
