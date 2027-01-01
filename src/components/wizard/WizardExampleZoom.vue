<script setup lang="ts">
import { computed, shallowRef, watch } from "vue";
import AppModal from "@/components/AppModal.vue";
import WizardExampleThumb from "@/components/wizard/WizardExampleThumb.vue";
import { diagramExampleTitle } from "@/constants/diagram-example-text";
import type { DiagramExample } from "@/constants/diagram-example-catalog";
import { loadWizardThumbnailSvg } from "@/constants/wizard-thumbnails";
import { useLocale } from "@/composables/useLocale";

const props = defineProps<{
  example: DiagramExample | null;
}>();

const emit = defineEmits<{
  close: [];
}>();

const { t, locale } = useLocale();

const title = computed(() =>
  props.example ? diagramExampleTitle(props.example, t) : "",
);

const svg = shallowRef<string | null>(null);

watch(
  () => [props.example, locale.value] as const,
  async ([example, currentLocale], _previous, onCleanup) => {
    let stale = false;
    onCleanup(() => {
      stale = true;
    });
    svg.value = null;
    if (!example) {
      return;
    }
    const loaded = await loadWizardThumbnailSvg(
      example.format,
      example.sampleId,
      currentLocale,
    ).catch(() => null);
    if (!stale) {
      svg.value = loaded;
    }
  },
  { immediate: true },
);

const open = computed(() => props.example !== null && svg.value !== null);
</script>

<template>
  <AppModal
    :open="open"
    viewport
    :title="title"
    test-id="wizard-example-zoom"
    @close="emit('close')"
  >
    <div
      class="wizard-example-zoom"
      :aria-label="t('llm.wizard.gallery.zoomLabel')"
    >
      <WizardExampleThumb
        v-if="svg"
        natural
        :svg="svg"
      />
    </div>
  </AppModal>
</template>

<style src="./wizard-modal.css"></style>
