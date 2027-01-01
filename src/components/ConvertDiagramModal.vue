<script setup lang="ts">
import { computed, ref, watch } from "vue";
import AppModal from "@/components/AppModal.vue";
import { useLocale } from "@/composables/useLocale";
import { isLocaleKey } from "@/locales/types";
import {
  DIAGRAM_FORMATS,
  type DiagramFormat,
} from "@/constants/diagram-formats";
import { getLanguageModule } from "@/languages/registry";
import { createConversionReport } from "@/services/conversion/conversion-report";
import {
  getTargetKindOptions,
  isTargetFormatBlocked,
  isVisualModeBlocked,
} from "@/services/conversion/conversion-route";
import type { DiagramKind } from "@/services/conversion/diagram-ir";
import {
  canTraceToGraphml,
  convertDiagram,
  type ConversionMode,
  type ConvertDiagramResult,
} from "@/services/conversion/pipeline/convert-diagram";

const props = defineProps<{
  open: boolean;
  source: string;
  sourceFormat: DiagramFormat;
  previewSvg: string;
}>();

const emit = defineEmits<{
  close: [];
  apply: [payload: { source: string; format: DiagramFormat }];
}>();

const { t, locale } = useLocale();

const targetFormat = ref<DiagramFormat>("mermaid");
const targetKind = ref<DiagramKind | null>(null);
const mode = ref<ConversionMode>("auto");
const acceptedLosses = ref(false);
const conversionResult = ref<ConvertDiagramResult>({
  ok: false,
  blocked: false,
  report: createConversionReport({
    sourceFormat: props.sourceFormat,
    targetFormat: "mermaid",
    kind: "unknown",
    level: "D",
    blocked: false,
    mode: "source",
  }),
});

/** Превью PlantUML и Mermaid переносится в GraphML целиком, даже если это не граф. */
function isTraceable(format: DiagramFormat): boolean {
  return canTraceToGraphml({
    sourceFormat: props.sourceFormat,
    targetFormat: format,
    mode: mode.value,
    previewSvg: props.previewSvg,
  });
}

function isBlockedTarget(format: DiagramFormat): boolean {
  return isTargetFormatBlocked(props.source, props.sourceFormat, format, isTraceable(format));
}

const blockedFormats = computed(
  () =>
    new Set(
      DIAGRAM_FORMATS.filter(isBlockedTarget),
    ),
);

const availableTargets = computed(() =>
  DIAGRAM_FORMATS.filter(
    (format) => format !== props.sourceFormat || !blockedFormats.value.has(format),
  ),
);

function isFormatBlocked(format: DiagramFormat): boolean {
  return blockedFormats.value.has(format);
}

function formatDisplayLabel(format: DiagramFormat): string {
  return t(getLanguageModule(format).labelKey);
}

const kindOptions = computed(() =>
  getTargetKindOptions(
    props.source,
    props.sourceFormat,
    targetFormat.value,
    isTraceable(targetFormat.value),
  ),
);

function kindDisplayLabel(kind: DiagramKind): string {
  const key = `conversion.kind.${kind}`;
  return isLocaleKey(key) ? t(key) : kind;
}

function kindOptionLabel(kind: DiagramKind, isSourceKind: boolean): string {
  const label = kindDisplayLabel(kind);
  return isSourceKind ? t("conversion.targetKind.same", { kind: label }) : label;
}

watch(
  kindOptions,
  (options) => {
    if (!options.some((option) => option.kind === targetKind.value)) {
      targetKind.value = options[0]?.kind ?? null;
    }
  },
  { immediate: true },
);

const visualModeBlocked = computed(() =>
  isVisualModeBlocked(
    props.source,
    props.sourceFormat,
    targetFormat.value,
    mode.value,
    targetKind.value ?? undefined,
    isTraceable(targetFormat.value),
  ),
);

watch(
  [
    () => props.source,
    () => props.sourceFormat,
    () => props.previewSvg,
    targetFormat,
    targetKind,
    mode,
    locale,
  ],
  async (_values, _previous, onCleanup) => {
    let isStale = false;
    onCleanup(() => {
      isStale = true;
    });
    const result = await convertDiagram({
      source: props.source,
      sourceFormat: props.sourceFormat,
      targetFormat: targetFormat.value,
      targetKind: targetKind.value ?? undefined,
      mode: mode.value,
      previewSvg: props.previewSvg,
      locale: locale.value,
    });
    if (!isStale) {
      conversionResult.value = result;
    }
  },
  { immediate: true },
);

const lossItems = computed(() =>
  conversionResult.value.report.lossIds.map((lossId) => {
    const key = `conversion.${lossId}`;
    return {
      id: lossId,
      label: isLocaleKey(key) ? t(key) : lossId,
    };
  }),
);

const warningItems = computed(() =>
  conversionResult.value.report.warnings.map((warningId) => ({
    id: warningId,
    label: isLocaleKey(warningId) ? t(warningId) : warningId,
  })),
);

const canApply = computed(
  () =>
    conversionResult.value.ok &&
    !conversionResult.value.blocked &&
    acceptedLosses.value &&
    Boolean(conversionResult.value.targetSource),
);

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) {
      return;
    }
    const firstAvailable = availableTargets.value.find(
      (format) => format !== props.sourceFormat && !isFormatBlocked(format),
    );
    targetFormat.value = firstAvailable ?? availableTargets.value[0] ?? "mermaid";
    targetKind.value = kindOptions.value[0]?.kind ?? null;
    mode.value = "auto";
    acceptedLosses.value = false;
  },
  { immediate: true },
);

watch(targetFormat, (format) => {
  if (isBlockedTarget(format)) {
    const fallback = availableTargets.value.find((entry) => !isFormatBlocked(entry));
    if (fallback) {
      targetFormat.value = fallback;
    }
  }
});

function onApply(): void {
  if (!conversionResult.value.targetSource || !canApply.value) {
    return;
  }

  emit("apply", {
    source: conversionResult.value.targetSource,
    format: targetFormat.value,
  });
  emit("close");
}
</script>

<template>
  <AppModal
    :open="open"
    wide
    :title="t('conversion.title')"
    @close="emit('close')"
  >
    <div class="convert-form" data-testid="convert-diagram-modal">
      <label class="convert-field">
        <span class="convert-field__label">{{ t("conversion.targetFormat") }}</span>
        <select v-model="targetFormat" class="select">
          <option
            v-for="format in availableTargets"
            :key="format"
            :value="format"
            :disabled="isFormatBlocked(format)"
          >
            {{ formatDisplayLabel(format) }}{{ isFormatBlocked(format) ? ` — ${t('conversion.blocked')}` : '' }}
          </option>
        </select>
      </label>

      <label class="convert-field">
        <span class="convert-field__label">{{ t("conversion.targetKind") }}</span>
        <select
          v-model="targetKind"
          class="select"
          data-testid="convert-target-kind"
          :disabled="kindOptions.length === 0"
        >
          <option
            v-for="option in kindOptions"
            :key="option.kind"
            :value="option.kind"
          >
            {{ kindOptionLabel(option.kind, option.isSourceKind) }} · {{ t(`conversion.level.${option.rule.level}`) }}
          </option>
        </select>
      </label>

      <label class="convert-field">
        <span class="convert-field__label">{{ t("conversion.mode") }}</span>
        <select v-model="mode" class="select">
          <option value="auto">{{ t("conversion.mode.auto") }}</option>
          <option value="combo">{{ t("conversion.mode.combo") }}</option>
          <option value="source">{{ t("conversion.mode.source") }}</option>
          <option
            value="visual"
            :disabled="visualModeBlocked"
          >
            {{ t("conversion.mode.visual") }}
          </option>
        </select>
      </label>

      <p class="convert-level">
        {{ t(`conversion.level.${conversionResult.report.level}`) }}
      </p>

      <div v-if="conversionResult.blocked" class="convert-error">
        {{ t("conversion.blocked") }}
      </div>

      <div v-else class="convert-losses">
        <h3 class="convert-losses__title">{{ t("conversion.lossesTitle") }}</h3>
        <ul class="convert-losses__list">
          <li v-for="item in lossItems" :key="item.id">{{ item.label }}</li>
        </ul>
        <ul v-if="warningItems.length" class="convert-warnings__list">
          <li v-for="item in warningItems" :key="item.id">{{ item.label }}</li>
        </ul>
      </div>

      <label class="convert-accept">
        <input
          v-model="acceptedLosses"
          type="checkbox"
          data-testid="convert-accept-losses"
        />
        <span>{{ t("conversion.acceptLosses") }}</span>
      </label>

      <label v-if="conversionResult.targetSource" class="convert-field">
        <span class="convert-field__label">{{ t("conversion.preview") }}</span>
        <textarea
          class="convert-preview"
          readonly
          :value="conversionResult.targetSource"
          rows="12"
        />
      </label>
    </div>

    <template #footer>
      <button class="btn" type="button" @click="emit('close')">
        {{ t("app.cancel") }}
      </button>
      <button
        class="btn btn-primary"
        type="button"
        data-testid="convert-apply"
        :disabled="!canApply"
        @click="onApply"
      >
        {{ t("conversion.apply") }}
      </button>
    </template>
  </AppModal>
</template>

<style scoped>
.convert-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.convert-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.convert-field__label {
  font-size: 0.86rem;
  color: var(--text-muted);
}

.convert-level {
  margin: 0;
  font-size: 0.86rem;
  font-weight: 600;
  color: var(--accent);
}

.convert-error {
  margin: 0;
  color: var(--danger);
  font-size: 0.86rem;
}

.convert-losses__title {
  margin: 0 0 8px;
  font-size: 0.9rem;
}

.convert-losses__list,
.convert-warnings__list {
  margin: 0;
  padding-left: 18px;
  color: var(--text-muted);
  font-size: 0.84rem;
}

.convert-warnings__list {
  margin-top: 8px;
  color: var(--danger);
}

.convert-accept {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.86rem;
}

.convert-preview {
  width: 100%;
  min-height: 180px;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface-muted);
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 0.8rem;
  line-height: 1.45;
  resize: vertical;
}
</style>
