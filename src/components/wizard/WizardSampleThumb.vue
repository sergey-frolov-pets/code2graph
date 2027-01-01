<script setup lang="ts">
import { onBeforeUnmount, ref, shallowRef, watch } from "vue";
import WizardExampleThumb from "@/components/wizard/WizardExampleThumb.vue";
import { useNearViewport } from "@/composables/useNearViewport";
import type { AppLocale } from "@/constants/i18n";
import type { DiagramFormat } from "@/constants/diagram-format-ids";
import { loadWizardThumbnailSvg } from "@/constants/wizard-thumbnails";

const props = defineProps<{
  format: DiagramFormat;
  sampleId: string;
  locale: AppLocale;
  title: string;
}>();

const placeholder = ref<HTMLElement | null>(null);
const svg = shallowRef<string | null>(null);
const near = useNearViewport(placeholder);
let requestId = 0;

watch(
  () => [near.value, props.format, props.sampleId, props.locale] as const,
  async ([isNear, format, sampleId, locale]) => {
    if (!isNear) {
      return;
    }
    const current = ++requestId;
    // Без картинки карточка остаётся рабочей: на ней написано название.
    const loaded = await loadWizardThumbnailSvg(format, sampleId, locale).catch(
      () => null,
    );
    if (current === requestId) {
      svg.value = loaded;
    }
  },
);

onBeforeUnmount(() => {
  requestId += 1;
});
</script>

<template>
  <WizardExampleThumb
    v-if="svg"
    :svg="svg"
  />
  <span
    v-else
    ref="placeholder"
    class="wizard-example__fallback wizard-example__pending"
  >
    {{ title }}
  </span>
</template>

<style scoped>
/* Высота как у готовой миниатюры, чтобы сетка не прыгала при загрузке. */
.wizard-example__pending {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 104px;
}
</style>
