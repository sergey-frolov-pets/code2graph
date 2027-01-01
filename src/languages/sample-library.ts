import { shallowRef } from "vue";

export type SampleLibrary = typeof import("@/constants/sample-diagrams");

/**
 * Примеры на девяти языках весят больше, чем весь остальной редактор, а для
 * первого экрана не нужны. Библиотека догружается сразу после него.
 */
export const sampleLibrary = shallowRef<SampleLibrary | null>(null);

let pending: Promise<SampleLibrary> | null = null;

export function loadSampleLibrary(): Promise<SampleLibrary> {
  if (sampleLibrary.value) {
    return Promise.resolve(sampleLibrary.value);
  }
  pending ??= import("@/constants/sample-diagrams")
    .then((library) => {
      sampleLibrary.value = library;
      return library;
    })
    .finally(() => {
      pending = null;
    });
  return pending;
}
