/**
 * Заглушка libavoid: в PowerMapper роутер выключен по умолчанию
 * (`libavoidEnabled = false`), горячий путь — эшелоны. Пакет не подключаем,
 * чтобы карта в Code2Graph совпадала с этим путём.
 */
export function libavoidReady(): boolean {
  return false;
}

/** Сигнатура как у libavoid, реализация не вызывается: роутер выключен. */
export function routeOrthogonalBatch(
  _input?: unknown,
): Map<string, { x: number; y: number }[]> | null {
  return null;
}
