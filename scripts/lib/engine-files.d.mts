/** Типы для импорта из тестов. Реализация — в соседнем engine-files.mjs. */
import type { ViteManifest } from "./boot-preload.mjs";

export function engineFileGroups(manifest: ViteManifest): Record<string, string[]>;

export function engineFilesScript(
  manifest: ViteManifest,
  paths: { distDir: string; appRoot: string },
): string;
