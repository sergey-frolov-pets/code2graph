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
import {
  arrowMarkerId,
  buildCurvePath,
  edgeTexts,
  edgeTextSize,
  renderArrowMarker,
  renderEdgeText,
  renderTextLayout,
  renderVector,
  type GraphmlArrowKind,
  type GraphmlNodeVisual,
  type Ink,
} from "@/services/graphml/graphml-visual";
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
  LIGHT_TEXT,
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
  visual?: GraphmlNodeVisual,
): string {
  if (shape === "none") {
    return "";
  }

  const pattern = visual?.dash ?? (dashed ? DASHED_STROKE_PATTERN : undefined);
  const dash = pattern ? ` stroke-dasharray="${pattern}"` : "";
  const strokeWidth = formatCoord(visual?.strokeWidth ?? STROKE_WIDTH);
  const paint = `fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}"${dash}`;
  if (shape === "ellipse") {
    return `<ellipse cx="${formatCoord(x + width / 2)}" cy="${formatCoord(y + height / 2)}" rx="${formatCoord(width / 2)}" ry="${formatCoord(height / 2)}" ${paint}/>`;
  }

  if (shape === "rectangle") {
    return `<rect x="${formatCoord(x)}" y="${formatCoord(y)}" width="${formatCoord(width)}" height="${formatCoord(height)}" rx="${formatCoord(visual?.radius ?? NODE_RX)}" ${paint}/>`;
  }

  if (shape === "note") {
    const fold = noteFoldSize(width, height);
    const outline = shapeOutline(shape, x, y, width, height);
    const foldX = formatCoord(x + width - fold);
    const foldY = formatCoord(y + fold);
    return `${renderPolygon(outline, paint)}
  <line x1="${foldX}" y1="${formatCoord(y)}" x2="${foldX}" y2="${foldY}" stroke="${stroke}" stroke-width="${strokeWidth}"/>
  <line x1="${foldX}" y1="${foldY}" x2="${formatCoord(x + width)}" y2="${foldY}" stroke="${stroke}" stroke-width="${strokeWidth}"/>`;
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

const INK_DARK_MAX = 110;
const INK_LIGHT_MIN = 205;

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
    if ((node.lanes?.length ?? 0) > 0 || node.visual?.back) {
      ids.add(node.id);
    }
  }

  return ids;
}

/** Чернила, которые сливаются с холстом, меняет на цвет темы. */
function canvasInk(dark: boolean, themeInk: string): Ink {
  return (value) => {
    if (!value.startsWith("#")) {
      return value;
    }
    const readsOnDark = textColorForFill(value, themeInk) === LIGHT_TEXT;
    const channels = [1, 3, 5].map((at) => Number.parseInt(value.slice(at, at + 2), 16));
    const low = Math.min(...channels);
    const high = Math.max(...channels);
    return dark ? (high < INK_DARK_MAX && !readsOnDark ? themeInk : value) : low > INK_LIGHT_MIN ? themeInk : value;
  };
}

/** Узлы, которые лежат прямо на холсте: у них и у их групп нет заливки. */
function unfilledIds(nodes: GraphmlNode[]): Set<string> {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const filled = (node: GraphmlNode): boolean =>
    (!node.visual?.noFill && node.shape !== "none" && Boolean(node.fill)) ||
    Boolean(node.visual?.vector?.items.some((item) => item.type === "path" && item.fill !== "none"));
  const ids = new Set<string>();
  for (const node of nodes) {
    let current: GraphmlNode | undefined = node;
    while (current && !filled(current)) {
      current = current.parentId ? byId.get(current.parentId) : undefined;
    }
    if (!current) {
      ids.add(node.id);
    }
  }
  return ids;
}

function hasOuterLabel(node: GraphmlNode): boolean {
  return !node.lanes?.length && !node.visual?.textLayout && !node.visual?.noLabel;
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
  const ink = canvasInk(dark, colors.textFill);
  const onCanvas = unfilledIds(graph.nodes);
  const renderedNodes: RenderedNode[] = [];
  /** Подпись без фона может лежать поверх чужой залитой фигуры. */
  const coversFill = (node: GraphmlNode): boolean => {
    const own = renderedNodes.find((rendered) => rendered.node === node);
    const x = own ? own.x + own.width / 2 : 0;
    const y = own ? own.y + own.height / 2 : 0;
    return renderedNodes.some(
      (rendered) =>
        rendered.node !== node && rendered.node.fill && !rendered.node.visual?.noFill &&
        rendered.node.shape !== "none" &&
        x > rendered.x && x < rendered.x + rendered.width &&
        y > rendered.y && y < rendered.y + rendered.height,
    );
  };
  const nodeInk = (node: GraphmlNode): Ink => (onCanvas.has(node.id) && !coversFill(node) ? ink : (value) => value);
  const containers = containerIds(graph.nodes);

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const node of graph.nodes) {
    const layoutNode = dagreGraph.node(node.id);
    if (!layoutNode) {
      continue;
    }

    const labelOutset = containers.has(node.id) && hasOuterLabel(node) ? GROUP_LABEL_OUTSET : 0;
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
      if (hasOuterLabel(rendered.node)) {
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
      visual: edge.visual,
    }];
  });

  const hasOwnLabelPlace = (edge: EdgeLayout): boolean => Boolean(edge.visual?.labelOffset);
  const placedLabels = placeEdgeLabels(
    edgeLayouts.map((edge) => (hasOwnLabelPlace(edge) ? { ...edge, label: undefined } : edge)),
    obstacles,
  );
  const contentBoxes: AxisBox[] = [
    ...renderedNodes.map((rendered) => ({
      left: rendered.x,
      top: containers.has(rendered.node.id) && hasOuterLabel(rendered.node)
        ? rendered.y - GROUP_LABEL_OUTSET
        : rendered.y,
      right: rendered.x + rendered.width,
      bottom: rendered.y + rendered.height,
    })),
    ...placedLabels.flatMap((label) => (label ? [labelBox(label)] : [])),
    ...edgeLayouts.flatMap((edge) =>
      edge.visual
        ? edgeTexts(edge.label, edge.visual, edge.points).map((placed) => {
          const size = edgeTextSize(placed.text, edge.visual?.labelSize ?? EDGE_LABEL_FONT_SIZE);
          return {
            left: placed.x - size.width / 2,
            top: placed.y - size.height / 2,
            right: placed.x + size.width / 2,
            bottom: placed.y + size.height / 2,
          };
        })
        : [],
    ),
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
  const arrowMarkers = new Map<string, string>();
  const markerRef = (kind: GraphmlArrowKind | undefined, stroke: string): string => {
    if (!kind || kind === "none") {
      return "";
    }
    const id = arrowMarkerId(kind, stroke);
    arrowMarkers.set(id, renderArrowMarker(kind, stroke, colors.canvas));
    return `url(#${id})`;
  };
  for (const edge of edgeLayouts) {
    if (edge.directed) {
      markerColors.add(edge.color ?? colors.edgeStroke);
    }
  }

  const groupElements = renderedNodes
    .filter((rendered) => containers.has(rendered.node.id))
    .map((rendered) => {
      const label = escapeXml(rendered.node.label);
      const visual = rendered.node.visual;
      const fill = visual?.noFill ? "none" : rendered.node.fill ?? colors.groupFill;
      const groupInk = nodeInk(rendered.node);
      const ownStroke = rendered.node.stroke ?? colors.groupStroke;
      const stroke = visual?.noStroke
        ? "none"
        : visual?.noFill
          ? groupInk(ownStroke)
          : ownStroke;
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
      const laidOut = renderTextLayout(
        rendered.node.label,
        visual?.textLayout,
        rendered.x,
        rendered.y,
        groupInk,
      );
      const title = rendered.node.lanes?.length
        ? `<text x="${formatCoord(rendered.x + rendered.width / 2)}" y="${formatCoord(rendered.y + (rendered.node.headerHeight ?? 0) / 2)}" fill="${titleFill}" font-family="${FONT_FAMILY}" font-size="${GROUP_LABEL_FONT_SIZE}" text-anchor="middle" dominant-baseline="middle">${label}</text>`
        : `<text x="${formatCoord(rendered.x + GROUP_LABEL_INSET_X)}" y="${formatCoord(rendered.y - GROUP_LABEL_BASELINE_GAP)}" fill="${titleFill}" font-family="${FONT_FAMILY}" font-size="${GROUP_LABEL_FONT_SIZE}" text-anchor="start">${label}</text>`;
      const frame = visual
        ? renderNodeShape(
          rendered.node.shape,
          rendered.x,
          rendered.y,
          rendered.width,
          rendered.height,
          fill,
          stroke,
          rendered.node.dashed,
          visual,
        )
        : `<rect x="${formatCoord(rendered.x)}" y="${formatCoord(rendered.y)}" width="${formatCoord(rendered.width)}" height="${formatCoord(rendered.height)}" rx="${NODE_RX}" fill="${fill}" stroke="${stroke}" stroke-width="${STROKE_WIDTH}"/>`;
      const vector = visual?.vector
        ? renderVector(
          visual.vector,
          rendered.x,
          rendered.y,
          rendered.width,
          rendered.height,
          groupInk,
        )
        : "";
      return `<g class="graphml-group"${nodeDataAttributes(rendered.node)}>
  ${frame}${vector}
  ${lanes}
  ${visual?.noLabel ? "" : laidOut ?? title}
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
      const visual = rendered.node.visual;
      const ownInk = nodeInk(rendered.node);
      const fill = visual?.noFill ? "none" : rendered.node.fill ?? colors.nodeFill;
      const ownStroke = rendered.node.stroke ?? colors.nodeStroke;
      const stroke = visual?.noStroke
        ? "none"
        : visual?.noFill
          ? ownInk(ownStroke)
          : ownStroke;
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
        visual,
      );
      const vector = visual?.vector
        ? renderVector(
          visual.vector,
          rendered.x,
          rendered.y,
          rendered.width,
          rendered.height,
          ownInk,
        )
        : "";
      const laidOut = renderTextLayout(
        rendered.node.label,
        visual?.textLayout,
        rendered.x,
        rendered.y,
        ownInk,
      );

      return `<g class="graphml-node"${nodeDataAttributes(rendered.node)}>
  ${shape}${vector}
  ${visual?.noLabel ? "" : laidOut ?? renderNodeLabel(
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
      const visual = edge.visual;
      const path = edge.rounded
        ? roundedPath(edge.points, LINK_CORNER)
        : buildCurvePath(edge.points, visual?.curve) ?? buildEdgePath(edge.points);
      const stroke = visual && edge.color ? ink(edge.color) : edge.color ?? colors.edgeStroke;
      const ownArrows = Boolean(visual?.sourceArrow ?? visual?.targetArrow);
      const startMarker = markerRef(visual?.sourceArrow, stroke);
      const endMarker = ownArrows
        ? markerRef(visual?.targetArrow, stroke)
        : edge.directed
          ? `url(#${markerId(stroke)})`
          : "";
      const marker = `${startMarker ? ` marker-start="${startMarker}"` : ""}${
        endMarker ? ` marker-end="${endMarker}"` : ""
      }`;
      const pattern = visual?.dash ?? (edge.dashed ? DASHED_STROKE_PATTERN : undefined);
      const dash = pattern ? ` stroke-dasharray="${pattern}"` : "";
      const ownTexts = visual
        ? edgeTexts(edge.label, visual, edge.points)
          .map((placed) =>
            `<g data-edge-text="${placed.role}">${renderEdgeText(
              placed,
              visual.labelSize ?? EDGE_LABEL_FONT_SIZE,
              visual.labelFill && visual.labelFill !== "none"
                ? visual.labelColor ?? textColorForFill(visual.labelFill, colors.textFill)
                : ink(visual.labelColor ?? colors.textFill),
              visual.labelFill,
              placed.role === "label" ? visual.labelStyles : undefined,
            )}</g>`)
          .join("")
        : "";
      const label = placedLabels[index];
      const labelSize = visual?.labelSize ?? EDGE_LABEL_FONT_SIZE;
      const labelWidth = (label?.width ?? 0) * labelSize / EDGE_LABEL_FONT_SIZE;
      const labelHeight = (label?.height ?? 0) * labelSize / EDGE_LABEL_FONT_SIZE;
      const labelMarkup = label
        ? `<rect class="graphml-edge-label" x="${formatCoord(label.cx - labelWidth / 2)}" y="${formatCoord(label.cy - labelHeight / 2)}" width="${formatCoord(labelWidth)}" height="${formatCoord(labelHeight)}" rx="${NODE_RX}" fill="${colors.canvas}"/>
  <text x="${formatCoord(label.cx)}" y="${formatCoord(label.cy)}" fill="${edge.rounded ? stroke : colors.textFill}" font-family="${FONT_FAMILY}" font-size="${formatCoord(labelSize)}" text-anchor="middle" dominant-baseline="middle">${escapeXml(label.text)}</text>`
        : "";

      return `<g class="graphml-edge" data-edge-index="${edge.index}" data-edge-source="${escapeXml(edge.source)}" data-edge-target="${escapeXml(edge.target)}">
  <path d="${path}" fill="none" stroke="${stroke}" stroke-width="${formatCoord(visual?.width ?? EDGE_STROKE_WIDTH)}"${dash}${marker}/>
  ${labelMarkup}${ownTexts}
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
    ${[...arrowMarkers.values()].join("\n    ")}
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
