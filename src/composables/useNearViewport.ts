import { onBeforeUnmount, onMounted, ref, type Ref } from "vue";

/** Запас до края экрана, чтобы картинка успела прийти к прокрутке. */
const PRELOAD_MARGIN = "300px";

/**
 * Становится true, когда элемент подошёл к видимой области, и больше не
 * сбрасывается. Без IntersectionObserver считаем элемент видимым сразу.
 */
export function useNearViewport(target: Ref<HTMLElement | null>): Ref<boolean> {
  const near = ref(false);
  let observer: IntersectionObserver | null = null;

  onMounted(() => {
    if (!target.value || typeof IntersectionObserver === "undefined") {
      near.value = true;
      return;
    }
    observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          near.value = true;
          observer?.disconnect();
        }
      },
      { rootMargin: PRELOAD_MARGIN },
    );
    observer.observe(target.value);
  });

  onBeforeUnmount(() => observer?.disconnect());

  return near;
}
