import { readSessionItem, writeSessionItem } from "@/core/safe-storage";

const RELOAD_STORAGE_KEY = "code2graph.staleReloadAt";
/** Защита от круга: если и новая страница без файла, второй раз не помогло бы. */
const RELOAD_PAUSE_MS = 10 * 60 * 1000;

/**
 * После выпуска новой версии открытая раньше страница просит файлы, которых
 * на сервере уже нет. Помогает только перезагрузка: текст диаграммы сохранён.
 * Поверх открытого окна не перезагружаем, в нём может быть несохранённый ввод.
 */
export function reloadForNewRelease(
  reload: () => void = () => window.location.reload(),
): boolean {
  const last = Number(readSessionItem(RELOAD_STORAGE_KEY) ?? 0);
  if (Date.now() - last < RELOAD_PAUSE_MS || document.querySelector('[role="dialog"]')) {
    return false;
  }
  if (!writeSessionItem(RELOAD_STORAGE_KEY, String(Date.now()))) {
    return false;
  }
  reload();
  return true;
}
