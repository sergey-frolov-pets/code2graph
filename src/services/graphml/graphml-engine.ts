import type dagre from "dagre";
import {
  buildEdgePath,
  formatCoord,
  groupLabelBox,
  labelBox,
  nodeLabelMetrics,
  noteFoldSize,
  placeEdgeLabels,
  shapeOutline,
  themeColors,
} from "@/services/graphml/graphml-layout";
import {
  escapeXml,
  parseGraphml,
  parseRankDirection,
  textColorForFill,
} from "@/services/graphml/graphml-parser";
import { layoutPlacedGraph, placeGraph } from "@/services/graphml/graphml-routing";
import { LINK_CORNER, roundedPath } from "@/services/powermap-studio/layout/link";
import { applyMarkedAspectFrame } from "@/utils/svg-aspect-frame";
import {
  DASHED_STROKE_PATTERN,
  EDGE_LABEL_FONT_SIZE,
  FONT_FAMILY,
  GRAPH_MARGIN,
  GROUP_LABEL_BASELINE_GAP,
  GROUP_LABEL_FONT_SIZE,
  GROUP_LABEL_INSET_X,
  GROUP_LABEL_OUTSET,
  LANE_LABEL_FONT_SIZE,
  NODE_RX,
  PREDEFINED_PROCESS_BAR_MAX,
  PREDEFINED_PROCESS_BAR_RATIO,
  STROKE_WIDTH,
  type AxisBox,
  type EdgeLayout,
  type GraphmlNode,
  type GraphmlNodeShape,
  type GraphmlRankDirection,
  type ParsedGraphml,
  type PolyPoint,
} from "@/services/graphml/graphml-types";

export { parseGraphml };

/** Толщина связи и стрелка — как в PowerMapper. */
const EDGE_STROKE_WIDTH = 1.6;
function markerId(color: string): string {
  return `graphml-arrow-${color.slice(1)}`;
}

function renderPolygon(points: PolyPoint[], paint: string): string {
  const value = points
    .map((point) => `${formatCoord(point.x)},${formatCoord(point.y)}`)
    .join(" ");
  return `<polygon points="${value}" ${paint}/>`;
}

function renderNodeShape(
  shape: GraphmlNodeShape,
  x: number,
  y: number,
  width: number,
  height: number,
  fill: string,
  stroke: string,
  dashed: boolean,
): string {
  const dash = dashed ? ` stroke-dasharray="${DASHED_STROKE_PATTERN}"` : "";
  const paint = `fill="${fill}" stroke="${stroke}" stroke-width="${STROKE_WIDTH}"${dash}`;
  if (shape === "ellipse") {
    return `<ellipse cx="${formatCoord(x + width / 2)}" cy="${formatCoord(y + height / 2)}" rx="${formatCoord(width / 2)}" ry="${formatCoord(height / 2)}" ${paint}/>`;
  }

  if (shape === "rectangle") {
    return `<rect x="${formatCoord(x)}" y="${formatCoord(y)}" width="${formatCoord(width)}" height="${formatCoord(height)}" rx="${NODE_RX}" ${paint}/>`;
  }

  if (shape === "note") {
    const fold = noteFoldSize(width, height);
    const outline = shapeOutline(shape, x, y, width, height);
    const foldX = formatCoord(x + width - fold);
    const foldY = formatCoord(y + fold);
    return `${renderPolygon(outline, paint)}
  <line x1="${foldX}" y1="${formatCoord(y)}" x2="${foldX}" y2="${foldY}" stroke="${stroke}" stroke-width="${STROKE_WIDTH}"/>
  <line x1="${foldX}" y1="${foldY}" x2="${formatCoord(x + width)}" y2="${foldY}" stroke="${stroke}" stroke-width="${STROKE_WIDTH}"/>`;
  }

  const outline = shapeOutline(shape, x, y, width, height);
  const polygon = renderPolygon(outline, paint);
  if (shape !== "predefinedProcess") {
    return polygon;
  }

  const inset = Math.min(PREDEFINED_PROCESS_BAR_MAX, width * PREDEFINED_PROCESS_BAR_RATIO);
  const top = formatCoord(y);
  const bottom = formatCoord(y + height);
  const left = formatCoord(x + inset);
  const right = formatCoord(x + width - inset);
  return `${polygon}
  <line x1="${left}" y1="${top}" x2="${left}" y2="${bottom}" stroke="${stroke}" stroke-width="${STROKE_WIDTH}"/>
  <line x1="${right}" y1="${top}" x2="${right}" y2="${bottom}" stroke="${stroke}" stroke-width="${STROKE_WIDTH}"/>`;
}

function renderNodeLabel(
  label: string,
  shape: GraphmlNodeShape,
  x: number,
  y: number,
  width: number,
  height: number,
  textFill: string,
): string {
  const lines = label.split(/\r?\n/);
  const metrics = nodeLabelMetrics(label, shape, width, height);
  const centerX = formatCoord(x + width / 2);
  const centerY = formatCoord(y + height / 2);
  const paint = `fill="${textFill}" font-family="${FONT_FAMILY}" font-size="${formatCoord(metrics.fontSize)}" text-anchor="middle" dominant-baseline="middle"`;
  if (lines.length <= 1) {
    return `<text x="${centerX}" y="${centerY}" ${paint}>${escapeXml(label)}</text>`;
  }

  const startOffset = -((lines.length - 1) * metrics.lineHeight) / 2;
  const tspans = lines
    .map((line, index) => {
      const dy = index === 0 ? startOffset : metrics.lineHeight;
      return `<tspan x="${centerX}" dy="${formatCoord(dy)}">${escapeXml(line)}</tspan>`;
    })
    .join("");
  return `<text y="${centerY}" ${paint}>${tspans}</text>`;
}

/** По этим атрибутам превью находит узел, который перетаскивают. */
function nodeDataAttributes(node: GraphmlNode): string {
  const parent = node.parentId ? ` data-node-parent="${escapeXml(node.parentId)}"` : "";
  return ` data-node-id="${escapeXml(node.id)}"${parent}`;
}

function gradientId(index: number): string {
  return `graphml-fill-${index}`;
}

interface RenderedNode {
  node: GraphmlNode;
  x: number;
  y: number;
  width: number;
  height: number;
}

function containerIds(nodes: GraphmlNode[]): Set<string> {
  const ids = new Set<string>();
  for (const node of nodes) {
    if (node.parentId) {
      ids.add(node.parentId);
    }
    if ((node.lanes?.length ?? 0) > 0) {
      ids.add(node.id);
    }
  }

  return ids;
}

function renderLaneLabel(
  label: string,
  x: number,
  y: number,
  textFill: string,
): string {
  const anchorX = formatCoord(x);
  const anchorY = formatCoord(y);
  return `<text x="${anchorX}" y="${anchorY}" fill="${textFill}" font-family="${FONT_FAMILY}" font-size="${LANE_LABEL_FONT_SIZE}" text-anchor="middle" dominant-baseline="middle" transform="rotate(-90 ${anchorX} ${anchorY})">${escapeXml(label)}</text>`;
}

function renderGraphmlSvg(
  graph: ParsedGraphml,
  dagreGraph: dagre.graphlib.Graph,
  dark: boolean,
): string {
  const colors = themeColors(dark);
  const containers = containerIds(graph.nodes);
  const renderedNodes: RenderedNode[] = [];

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const node of graph.nodes) {
    const layoutNode = dagreGraph.node(node.id);
    if (!layoutNode) {
      continue;
    }

    const labelOutset = containers.has(node.id) && !node.lanes?.length ? GROUP_LABEL_OUTSET : 0;
    minX = Math.min(minX, layoutNode.x - layoutNode.width / 2);
    minY = Math.min(minY, layoutNode.y - layoutNode.height / 2 - labelOutset);
    maxX = Math.max(maxX, layoutNode.x + layoutNode.width / 2);
    maxY = Math.max(maxY, layoutNode.y + layoutNode.height / 2);
    renderedNodes.push({
      node,
      x: layoutNode.x - layoutNode.width / 2,
      y: layoutNode.y - layoutNode.height / 2,
      width: layoutNode.width,
      height: layoutNode.height,
    });
  }

  const offsetX = GRAPH_MARGIN - minX;
  const offsetY = GRAPH_MARGIN - minY;
  for (const rendered of renderedNodes) {
    rendered.x += offsetX;
    rendered.y += offsetY;
  }

  const obstacles: AxisBox[] = [];
  for (const rendered of renderedNodes) {
    if (containers.has(rendered.node.id)) {
      if (!rendered.node.lanes?.length) {
        obstacles.push(
          groupLabelBox(rendered.x, rendered.y, rendered.node.label),
        );
      }
      continue;
    }

    obstacles.push({
      left: rendered.x,
      top: rendered.y,
      right: rendered.x + rendered.width,
      bottom: rendered.y + rendered.height,
    });
  }

  const edgeLayouts: EdgeLayout[] = graph.edges.flatMap((edge, index) => {
    const layoutEdge = dagreGraph.edge({
      v: edge.source,
      w: edge.target,
      name: `e${index}`,
    }) as { points?: PolyPoint[]; labelPoint?: PolyPoint; labelPinned?: boolean; rounded?: boolean } | undefined;
    if (!layoutEdge?.points?.length) {
      return [];
    }

    const labelPoint = layoutEdge.labelPoint;
    return [{
      index,
      source: edge.source,
      target: edge.target,
      label: edge.label,
      color: edge.color,
      directed: edge.directed,
      dashed: edge.dashed,
      points: layoutEdge.points.map((point: PolyPoint) => ({
        x: point.x + offsetX,
        y: point.y + offsetY,
      })),
      labelPoint: labelPoint
        ? { x: labelPoint.x + offsetX, y: labelPoint.y + offsetY }
        : undefined,
      labelPinned: layoutEdge.labelPinned ?? false,
      rounded: layoutEdge.rounded ?? false,
    }];
  });

  const placedLabels = placeEdgeLabels(edgeLayouts, obstacles);
  const contentBoxes: AxisBox[] = [
    ...renderedNodes.map((rendered) => ({
      left: rendered.x,
      top: containers.has(rendered.node.id) && !rendered.node.lanes?.length
        ? rendered.y - GROUP_LABEL_OUTSET
        : rendered.y,
      right: rendered.x + rendered.width,
      bottom: rendered.y + rendered.height,
    })),
    ...placedLabels.flatMap((label) => (label ? [labelBox(label)] : [])),
    ...edgeLayouts.flatMap((edge) =>
      edge.points.map((point) => ({
        left: point.x,
        top: point.y,
        right: point.x,
        bottom: point.y,
      })),
    ),
  ];

  let contentLeft = GRAPH_MARGIN;
  let contentTop = GRAPH_MARGIN;
  let contentRight = GRAPH_MARGIN;
  let contentBottom = GRAPH_MARGIN;
  for (const box of contentBoxes) {
    contentLeft = Math.min(contentLeft, box.left);
    contentTop = Math.min(contentTop, box.top);
    contentRight = Math.max(contentRight, box.right);
    contentBottom = Math.max(contentBottom, box.bottom);
  }

  const shiftX = GRAPH_MARGIN - contentLeft;
  const shiftY = GRAPH_MARGIN - contentTop;
  if (shiftX !== 0 || shiftY !== 0) {
    for (const rendered of renderedNodes) {
      rendered.x += shiftX;
      rendered.y += shiftY;
    }
    for (const edge of edgeLayouts) {
      for (const point of edge.points) {
        point.x += shiftX;
        point.y += shiftY;
      }
      if (edge.labelPoint) {
        edge.labelPoint.x += shiftX;
        edge.labelPoint.y += shiftY;
      }
    }
    for (const label of placedLabels) {
      if (!label) {
        continue;
      }
      label.cx += shiftX;
      label.cy += shiftY;
    }
  }

  const width = Math.max(contentRight - contentLeft + GRAPH_MARGIN * 2, 320);
  const height = Math.max(contentBottom - contentTop + GRAPH_MARGIN * 2, 240);
  const markerColors = new Set<string>([colors.edgeStroke]);
  for (const edge of edgeLayouts) {
    if (edge.directed) {
      markerColors.add(edge.color ?? colors.edgeStroke);
    }
  }

  const groupElements = renderedNodes
    .filter((rendered) => containers.has(rendered.node.id))
    .map((rendered) => {
      const label = escapeXml(rendered.node.label);
      const fill = rendered.node.fill ?? colors.groupFill;
      const stroke = rendered.node.stroke ?? colors.groupStroke;
      const lanes = (rendered.node.lanes ?? []).map((lane) => {
        const laneX = rendered.x + lane.x;
        const laneY = rendered.y + lane.y;
        const laneLabel = lane.label
          ? renderLaneLabel(
            lane.label,
            laneX + lane.labelBand / 2,
            laneY + lane.height / 2,
            textColorForFill(lane.fill, colors.textFill),
          )
          : "";
        return `<rect x="${formatCoord(laneX)}" y="${formatCoord(laneY)}" width="${formatCoord(lane.width)}" height="${formatCoord(lane.height)}" fill="${lane.fill}"/>
  ${laneLabel}`;
      }).join("\n");
      const titleFill = textColorForFill(fill, colors.textFill);
      const title = rendered.node.lanes?.length
        ? `<text x="${formatCoord(rendered.x + rendered.width / 2)}" y="${formatCoord(rendered.y + (rendered.node.headerHeight ?? 0) / 2)}" fill="${titleFill}" font-family="${FONT_FAMILY}" font-size="${GROUP_LABEL_FONT_SIZE}" text-anchor="middle" dominant-baseline="middle">${label}</text>`
        : `<text x="${formatCoord(rendered.x + GROUP_LABEL_INSET_X)}" y="${formatCoord(rendered.y - GROUP_LABEL_BASELINE_GAP)}" fill="${titleFill}" font-family="${FONT_FAMILY}" font-size="${GROUP_LABEL_FONT_SIZE}" text-anchor="start">${label}</text>`;
      return `<g class="graphml-group"${nodeDataAttributes(rendered.node)}>
  <rect x="${formatCoord(rendered.x)}" y="${formatCoord(rendered.y)}" width="${formatCoord(rendered.width)}" height="${formatCoord(rendered.height)}" rx="${NODE_RX}" fill="${fill}" stroke="${stroke}" stroke-width="${STROKE_WIDTH}"/>
  ${lanes}
  ${title}
</g>`;
    })
    .join("\n");

  const gradientByNode = new Map<GraphmlNode, string>();
  const gradientElements = renderedNodes
    .flatMap((rendered, index) => {
      if (!rendered.node.fill || !rendered.node.fill2 || containers.has(rendered.node.id)) {
        return [];
      }

      const id = gradientId(index);
      gradientByNode.set(rendered.node, id);
      return [`<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${rendered.node.fill}"/>
      <stop offset="100%" stop-color="${rendered.node.fill2}"/>
    </linearGradient>`];
    })
    .join("\n");

  const nodeElements = renderedNodes
    .filter((rendered) => !containers.has(rendered.node.id))
    .map((rendered) => {
      const fill = rendered.node.fill ?? colors.nodeFill;
      const stroke = rendered.node.stroke ?? colors.nodeStroke;
      const textFill = rendered.node.fill
        ? textColorForFill(fill, colors.textFill)
        : colors.textFill;
      const gradient = gradientByNode.get(rendered.node);
      const paint = gradient ? `url(#${gradient})` : fill;
      const shape = renderNodeShape(
        rendered.node.shape,
        rendered.x,
        rendered.y,
        rendered.width,
        rendered.height,
        paint,
        stroke,
        rendered.node.dashed,
      );

      return `<g class="graphml-node"${nodeDataAttributes(rendered.node)}>
  ${shape}
  ${renderNodeLabel(
    rendered.node.label,
    rendered.node.shape,
    rendered.x,
    rendered.y,
    rendered.width,
    rendered.height,
    textFill,
  )}
</g>`;
    })
    .join("\n");

  const edgeElements = edgeLayouts
    .map((edge, index) => {
      const path = edge.rounded
        ? roundedPath(edge.points, LINK_CORNER)
        : buildEdgePath(edge.points);
      const stroke = edge.color ?? colors.edgeStroke;
      const marker = edge.directed
        ? ` marker-end="url(#${markerId(stroke)})"`
        : "";
      const dash = edge.dashed ? ` stroke-dasharray="${DASHED_STROKE_PATTERN}"` : "";
      const label = placedLabels[index];
      const labelMarkup = label
        ? `<rect class="graphml-edge-label" x="${formatCoord(label.cx - label.width / 2)}" y="${formatCoord(label.cy - label.height / 2)}" width="${formatCoord(label.width)}" height="${formatCoord(label.height)}" rx="${NODE_RX}" fill="${colors.canvas}"/>
  <text x="${formatCoord(label.cx)}" y="${formatCoord(label.cy)}" fill="${edge.rounded ? stroke : colors.textFill}" font-family="${FONT_FAMILY}" font-size="${EDGE_LABEL_FONT_SIZE}" text-anchor="middle" dominant-baseline="middle">${escapeXml(label.text)}</text>`
        : "";

      return `<g class="graphml-edge" data-edge-index="${edge.index}" data-edge-source="${escapeXml(edge.source)}" data-edge-target="${escapeXml(edge.target)}">
  <path d="${path}" fill="none" stroke="${stroke}" stroke-width="${EDGE_STROKE_WIDTH}"${dash}${marker}/>
  ${labelMarkup}
</g>`;
    })
    .join("\n");

  const markerElements = [...markerColors]
    .map(
      (color) => `<marker id="${markerId(color)}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M 0 0 L 8 4 L 0 8 z" fill="${color}"/>
    </marker>`,
    )
    .join("\n");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${formatCoord(width)}" height="${formatCoord(height)}" viewBox="0 0 ${formatCoord(width)} ${formatCoord(height)}" data-graph-origin="${formatCoord(offsetX + shiftX)} ${formatCoord(offsetY + shiftY)}" role="img">
  <defs>
    ${gradientElements}
    ${markerElements}
  </defs>
  ${groupElements}
  ${edgeElements}
  ${nodeElements}
</svg>`;
}

export async function renderGraphmlToSvg(
  source: string,
  options: { dark?: boolean; direction?: GraphmlRankDirection } = {},
): Promise<string> {
  const graph = parseGraphml(source);
  const placed = placeGraph(graph, parseRankDirection(options.direction ?? graph.direction));
  return applyMarkedAspectFrame(
    source,
    renderGraphmlSvg(placed, layoutPlacedGraph(placed), Boolean(options.dark)),
  );
}
