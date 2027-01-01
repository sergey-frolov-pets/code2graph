<script setup lang="ts">
defineProps<{
  message?: string;
  detail?: string;
  compact?: boolean;
  /** Готовая часть работы, от 0 до 1. Без неё крутится колёсико. */
  progress?: number | null;
}>();
</script>

<template>
  <div class="loading-state" :class="{ 'loading-state--compact': compact }" role="status" aria-live="polite">
    <span
      v-if="progress != null"
      class="loading-state__bar"
      role="progressbar"
      aria-valuemin="0"
      aria-valuemax="100"
      :aria-valuenow="Math.round(progress * 100)"
    >
      <span class="loading-state__bar-fill" :style="{ transform: `scaleX(${progress})` }" />
    </span>
    <span v-else class="loading-state__spinner" aria-hidden="true" />
    <span v-if="message" class="loading-state__message">{{ message }}</span>
    <span v-if="detail" class="loading-state__detail">{{ detail }}</span>
  </div>
</template>

<style scoped>
.loading-state {
  display: grid;
  justify-items: center;
  gap: 10px;
  padding: 24px;
  color: var(--text-muted);
}

.loading-state--compact {
  padding: 12px;
}

.loading-state__spinner {
  width: 28px;
  height: 28px;
  border: 3px solid var(--border);
  border-top-color: var(--accent);
  border-radius: 50%;
  animation: loading-spin 0.8s linear infinite;
}

.loading-state__bar {
  display: block;
  width: min(240px, 60vw);
  height: 8px;
  overflow: hidden;
  border-radius: 4px;
  background: var(--border);
}

.loading-state__bar-fill {
  display: block;
  height: 100%;
  background: var(--accent);
  transform-origin: left;
  transition: transform 0.2s linear;
}

[dir="rtl"] .loading-state__bar-fill {
  transform-origin: right;
}

.loading-state__message {
  font-size: 0.9rem;
}

.loading-state__detail {
  font-size: 0.82rem;
  color: var(--text-muted);
  text-align: center;
  max-width: 28rem;
}

@keyframes loading-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
