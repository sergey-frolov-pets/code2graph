/** Типы для импорта из тестов. Реализация — в соседнем boot-preload.mjs. */
export type ViteManifest = Record<
  string,
  {
    file: string;
    name?: string;
    isDynamicEntry?: boolean;
    imports?: string[];
    css?: string[];
  }
>;

export function bootPreloadData(manifest: ViteManifest): {
  pages: Record<string, string[]>;
  locales: Record<string, string[]>;
  previews: Record<string, string[]>;
};

export function bootPreloadScript(manifest: ViteManifest): string;

export function takeViteManifest(distDir: string): ViteManifest;
