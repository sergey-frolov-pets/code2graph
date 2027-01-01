/**
 * Последние нарисованные диаграммы хранятся на устройстве. При следующем входе
 * картинка видна сразу, а движок догружается и перерисовывает её следом.
 */
const CACHE_NAME = "c2g-rendered-v1";
const MAX_PICTURES = 12;
const MAX_PICTURE_LENGTH = 1_500_000;
const SAVE_DELAY_MS = 600;

interface StoredPicture {
  key: string;
  svg: string;
}

/** FNV-1a: нужен только короткий адрес, совпадение проверяет сам ключ. */
function pictureUrl(key: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < key.length; index += 1) {
    hash = Math.imul(hash ^ key.charCodeAt(index), 0x01000193);
  }
  return `/__rendered/${(hash >>> 0).toString(36)}-${key.length}`;
}

export async function readRenderedPicture(key: string): Promise<string | null> {
  try {
    const cache = await caches.open(CACHE_NAME);
    const response = await cache.match(pictureUrl(key));
    const stored = (await response?.json()) as StoredPicture | undefined;
    return stored?.key === key ? stored.svg : null;
  } catch {
    return null;
  }
}

async function savePicture(picture: StoredPicture): Promise<void> {
  try {
    const cache = await caches.open(CACHE_NAME);
    const url = pictureUrl(picture.key);
    // Удаление сначала: так свежая картинка встаёт в конец очереди.
    await cache.delete(url);
    await cache.put(url, new Response(JSON.stringify(picture)));
    const keys = await cache.keys();
    await Promise.all(
      keys.slice(0, Math.max(0, keys.length - MAX_PICTURES)).map((old) => cache.delete(old)),
    );
  } catch {
    // Хранилище недоступно или переполнено: картинку нарисует движок.
  }
}

let timer: ReturnType<typeof setTimeout> | undefined;

/** Пока человек печатает, промежуточные картинки не сохраняются. */
export function rememberRenderedPicture(key: string, svg: string): void {
  clearTimeout(timer);
  if (typeof caches === "undefined" || !svg || svg.length > MAX_PICTURE_LENGTH) {
    return;
  }
  timer = setTimeout(() => void savePicture({ key, svg }), SAVE_DELAY_MS);
}
