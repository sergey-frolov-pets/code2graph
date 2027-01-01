/** Live-трасса при перетаскивании: часть `preview.ts` из PowerMapper без зависимости от документа. */
import {
  MIN_EDGE_STUB,
  routeEchelon,
  type EchCard,
  type OccupiedSegments,
} from "./echelons";
import type { Side } from "./ports";

interface Point {
  x: number;
  y: number;
}

function normalOf(side: Side): Point {
  if (side === "top") return { x: 0, y: -1 };
  if (side === "bottom") return { x: 0, y: 1 };
  if (side === "left") return { x: -1, y: 0 };
  return { x: 1, y: 0 };
}

/**
 * Live-трасса при драге: эшелоны + пятачки ≥ 2×стрелки; via — опора маршрута.
 */
export interface DragRouteContext {
  /** Настоящие концы связи: без них routeEchelon считает своими первые карточки списка. */
  fromId?: string;
  toId?: string;
  /** Секции остальных связей: live-трасса не ложится на уже нарисованные. */
  occupied?: OccupiedSegments | null;
}

export function dragRoutePoints(
  start: Point,
  end: Point,
  fromSide: Side,
  toSide: Side,
  via: readonly Point[] = [],
  offset = MIN_EDGE_STUB,
  cards: readonly EchCard[] = [],
  ctx?: DragRouteContext,
): Point[] {
  if (Math.abs(start.x - end.x) < 0.5 && Math.abs(start.y - end.y) < 0.5) {
    return [start, end];
  }
  const stub = Math.max(offset, MIN_EDGE_STUB);
  const from = { point: start, normal: normalOf(fromSide) };
  const to = { point: end, normal: normalOf(toSide) };
  if (cards.length >= 2) {
    return routeEchelon({
      from,
      to,
      cards,
      via,
      stubLen: stub,
      gap: 12,
      fromId: ctx?.fromId ?? cards[0]?.id,
      toId: ctx?.toId ?? cards[1]?.id,
      occupied: ctx?.occupied ?? null,
    });
  }
  // Без карточек — минимальный ортогональный путь с пятачками.
  return routeEchelon({
    from,
    to,
    cards: [
      { id: "a", x: start.x - 40, y: start.y - 20, width: 80, height: 40 },
      { id: "b", x: end.x - 40, y: end.y - 20, width: 80, height: 40 },
    ],
    via,
    stubLen: stub,
    gap: 12,
    fromId: "a",
    toId: "b",
  });
}
