import type { GraphmlEdge } from "@/services/graphml/graphml-types";

/**
 * У связи есть своя трасса из файла: изгибы, порты или кривая.
 * yEd пишет нулевые смещения у каждой связи, они трассой не считаются.
 */
export function hasOwnRoute(edge: GraphmlEdge): boolean {
  return Boolean(edge.bends?.length || edge.sourcePort || edge.targetPort || edge.visual?.curve)
    || [edge.sourceOffset, edge.targetOffset].some((offset) => offset && (offset.x !== 0 || offset.y !== 0));
}

/** Связь без своей трассы. Подписи у концов остаются: они отсчитываются от концов линии. */
export function withoutOwnRoute(edge: GraphmlEdge): GraphmlEdge {
  return {
    ...edge,
    bends: undefined,
    sourceOffset: undefined,
    targetOffset: undefined,
    sourcePort: undefined,
    targetPort: undefined,
    labelAnchor: undefined,
    labelBox: undefined,
    visual: edge.visual && { ...edge.visual, curve: undefined, labelOffset: undefined },
  };
}
