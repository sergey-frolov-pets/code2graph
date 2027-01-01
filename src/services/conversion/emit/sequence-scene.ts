/** Диаграмма последовательности без превью: раскладывает IR на линии жизни, сообщения и рамки. */
import type {
  DiagramIR,
  DiagramNode,
  DiagramSequenceEvent,
} from "@/services/conversion/diagram-ir";
import { uniqueDiagramId } from "@/services/conversion/diagram-ir";
import { normalizeHexColor } from "@/services/conversion/emit/graphml-layout-ir";
import type { GraphmlScene, SceneEdge, SceneNode } from "@/services/conversion/trace/scene";
import type { GraphmlArrowKind, TextRun, VectorItem } from "@/services/graphml/graphml-visual";

const MARGIN = 24;
const CHAR = 7.2;
const FONT = 13;
const LINE = 16;
const HEAD_HEIGHT = 44;
const ICON_HEIGHT = 46;
const HEAD_MIN = 84;
const COLUMN_GAP = 40;
const ROW = 40;
const SELF_WIDTH = 40;
const SELF_DROP = 20;
const ACTIVATION = 10;
const FRAME_PAD = 18;
const INK = "#334155";
const LINE_COLOR = "#64748b";
const HEAD_FILL = "#eef2ff";
const HEAD_STROKE = "#6366f1";
const NOTE_FILL = "#fef9c3";
const NOTE_STROKE = "#ca8a04";
const ICON_TYPES = new Set(["actor", "database"]);

const HEADS: Record<string, GraphmlArrowKind> = {
  arrow: "arrowSolid",
  open: "open",
  cross: "cross",
  circle: "circle",
  none: "none",
};

interface Column {
  node: DiagramNode;
  label: string;
  x: number;
  width: number;
}

interface OpenFrame {
  frame: string;
  label: string;
  top: number;
  from: number;
  to: number;
  splits: Array<{ y: number; label: string }>;
}

function textWidth(text: string): number {
  return Math.max(...text.split("\n").map((line) => line.length), 0) * CHAR;
}

function cleanText(text: string | undefined): string {
  return (text ?? "").replace(/<br\s*\/?>|\\n/gi, "\n").trim();
}

function run(x: number, y: number, anchor: TextRun["anchor"] = "middle", style = ""): TextRun {
  return { x, y, size: FONT, anchor, style, color: "#1e293b", rotate: 0 };
}

function path(d: string, fill: string, stroke: string, dash = ""): VectorItem {
  return { type: "path", d, fill, stroke, width: 1.5, dash };
}

/** Человечек и цилиндр рисуются вектором над подписью, остальные участники — плашкой. */
function icon(type: string, width: number, fill: string, stroke: string): VectorItem[] {
  const c = width / 2;
  if (type === "actor") {
    return [
      path(`M${c - 8} 10C${c - 8} -0.6 ${c + 8} -0.6 ${c + 8} 10C${c + 8} 20.6 ${c - 8} 20.6 ${c - 8} 10Z`, fill, stroke),
      path(`M${c} 18L${c} 32M${c - 13} 24L${c + 13} 24M${c - 11} 44L${c} 32L${c + 11} 44`, "none", stroke),
    ];
  }
  const l = c - 18;
  const r = c + 18;
  return [
    path(`M${l} 8C${l} 1 ${r} 1 ${r} 8L${r} 38C${r} 45 ${l} 45 ${l} 38Z`, fill, stroke),
    path(`M${l} 8C${l} 15 ${r} 15 ${r} 8`, "none", stroke),
  ];
}

/** Ширины колонок: между соседями должны поместиться подписи их сообщений. */
function placeColumns(ir: DiagramIR): Column[] {
  const columns = ir.nodes.map((node) => {
    const label = cleanText(node.label) || node.id;
    return { node, label, x: 0, width: Math.max(HEAD_MIN, textWidth(label) + 28) };
  });
  const index = new Map(columns.map((column, i) => [column.node.id, i]));
  const gaps = columns.map((column, i) =>
    column.width / 2 + (columns[i + 1]?.width ?? 0) / 2 + COLUMN_GAP,
  );
  for (const edge of ir.edges) {
    const a = index.get(edge.source);
    const b = index.get(edge.target);
    if (a === undefined || b === undefined) {
      continue;
    }
    const need = textWidth(cleanText(edge.label)) + (a === b ? SELF_WIDTH + 24 : 36);
    const from = Math.min(a, b);
    const to = a === b ? a + 1 : Math.max(a, b);
    const have = gaps.slice(from, to).reduce((sum, gap) => sum + gap, 0);
    for (let i = from; i < to && have < need; i += 1) {
      gaps[i]! += (need - have) / (to - from);
    }
  }
  let x = MARGIN + (columns[0]?.width ?? 0) / 2;
  columns.forEach((column, i) => {
    column.x = x;
    x += gaps[i] ?? 0;
  });
  return columns;
}

/** Старый IR хранит только начала рамок: без концов рисуем из него заметки и разделители. */
function eventsOf(ir: DiagramIR): DiagramSequenceEvent[] {
  return (
    ir.extras?.sequenceEvents ??
    (ir.extras?.sequenceBlocks ?? []).flatMap((block) =>
      block.type === "note" || block.type === "divider"
        ? [{ type: block.type, label: block.label, at: block.afterEdgeIndex + 1 }]
        : [],
    )
  );
}

export function buildSequenceScene(ir: DiagramIR): GraphmlScene {
  const ids = new Set(ir.nodes.map((node) => node.id));
  const columns = placeColumns(ir);
  const byId = new Map(columns.map((column) => [column.node.id, column]));
  const nodes: SceneNode[] = [];
  const edges: SceneEdge[] = [];
  const title = cleanText(ir.extras?.title);
  const left = MARGIN;
  const right = Math.max(...columns.map((column) => column.x + column.width / 2), left + HEAD_MIN);
  const add = (base: string, node: Omit<SceneNode, "id" | "isGroup" | "label"> & { label?: string }): SceneNode => {
    const made: SceneNode = { label: "", ...node, id: uniqueDiagramId(base, ids), isGroup: false };
    nodes.push(made);
    return made;
  };

  let y = MARGIN;
  if (title) {
    const width = Math.max(textWidth(title) * 1.15, 40);
    const x = Math.max(left, (left + right) / 2 - width / 2);
    add("title", {
      label: title,
      box: { x, y, width, height: 20 },
      shape: "none",
      fill: "none",
      stroke: "none",
      kind: "title",
      textLayout: [{ ...run(width / 2, 15, "middle", "b"), size: 15 }],
    });
    y += 32;
  }

  const head = (column: Column, top: number, id: string): SceneNode => {
    const type = String(column.node.semantic?.participantType ?? "participant");
    const fill = normalizeHexColor(column.node.visual?.fill) ?? HEAD_FILL;
    const stroke = normalizeHexColor(column.node.visual?.stroke) ?? HEAD_STROKE;
    const lines = column.label.split("\n");
    const withIcon = ICON_TYPES.has(type);
    const height = withIcon ? ICON_HEIGHT + lines.length * LINE : Math.max(HEAD_HEIGHT, lines.length * LINE + 20);
    const first = withIcon
      ? ICON_HEIGHT + 13
      : height / 2 - ((lines.length - 1) * LINE) / 2 + FONT * 0.35;
    return {
      id,
      label: column.label,
      box: { x: column.x - column.width / 2, y: top, width: column.width, height },
      shape: withIcon ? "none" : "rectangle",
      isGroup: false,
      fill: withIcon ? "none" : fill,
      stroke: withIcon ? "none" : stroke,
      radius: 4,
      kind: "actor",
      vector: withIcon
        ? { width: column.width, height, items: icon(type, column.width, fill, stroke) }
        : undefined,
      textLayout: lines.map((_, i) => run(column.width / 2, first + i * LINE)),
    };
  };

  const heads = columns.map((column) => head(column, y, column.node.id));
  const headHeight = Math.max(...heads.map((node) => node.box.height), 0);
  heads.forEach((node) => {
    node.box.y += headHeight - node.box.height;
  });
  nodes.push(...heads);
  const headBottom = y + headHeight;
  y = headBottom + 20;

  const open: OpenFrame[] = [];
  const active = new Map<string, number[]>();
  const pending = eventsOf(ir);
  let cursor = 0;

  const touch = (from: number, to: number): void => {
    for (const frame of open) {
      frame.from = Math.min(frame.from, from);
      frame.to = Math.max(frame.to, to);
    }
  };
  const closeFrame = (): void => {
    const frame = open.pop();
    if (!frame) {
      return;
    }
    const caption = frame.label ? `[${frame.label}]` : "";
    const tab = textWidth(frame.frame) + 26;
    const from = Number.isFinite(frame.from) ? frame.from : left;
    const to = Number.isFinite(frame.to) ? frame.to : right;
    const x = from - FRAME_PAD;
    const width = Math.max(to + FRAME_PAD - x, tab + textWidth(caption) + 20);
    const height = y - frame.top;
    const labels = [frame.frame, caption, ...frame.splits.map((split) => split.label)];
    const runs = [
      run(8, 14, "start", "b"),
      run(tab + 10, 14, "start"),
      ...frame.splits.map((split) => run(10, split.y - frame.top + 15, "start")),
    ];
    const label = labels.reduce(
      (text, part, i) => (i === 0 ? part : `${text}${i === 1 ? "\t" : "\n"}${part}`),
      "",
    );
    const items = [
      path(`M0 0L${tab} 0L${tab} 12L${tab - 8} 20L0 20Z`, "#e2e8f0", INK),
      ...frame.splits.map((split) =>
        path(`M0 ${split.y - frame.top}L${width} ${split.y - frame.top}`, "none", INK, "4 3"),
      ),
    ];
    add(frame.frame, {
      label,
      box: { x, y: frame.top, width, height },
      shape: "rectangle",
      fill: "none",
      stroke: INK,
      radius: 0,
      kind: "fragment",
      vector: { width, height, items },
      textLayout: runs,
    });
    // Внешняя рамка шире вложенной.
    touch(x, x + width);
    y += 14;
  };
  const stopActivation = (id: string, bottom: number): void => {
    const column = byId.get(id);
    const top = active.get(id)?.pop();
    if (!column || top === undefined) {
      return;
    }
    const nested = (active.get(id)?.length ?? 0) * (ACTIVATION / 2);
    add("activation", {
      box: { x: column.x - ACTIVATION / 2 + nested, y: top, width: ACTIVATION, height: Math.max(8, bottom - top) },
      shape: "rectangle",
      fill: "#ffffff",
      stroke: LINE_COLOR,
      radius: 0,
      kind: "activation",
    });
  };

  const handle = (event: DiagramSequenceEvent): void => {
    const label = cleanText(event.label);
    if (event.type === "open") {
      open.push({ frame: event.frame ?? "group", label, top: y, from: Infinity, to: -Infinity, splits: [] });
      y += 30;
    } else if (event.type === "split") {
      open[open.length - 1]?.splits.push({ y, label: label ? `[${label}]` : "" });
      y += 26;
    } else if (event.type === "close") {
      closeFrame();
    } else if (event.type === "divider") {
      const width = textWidth(label) + 28;
      const box = { x: (left + right) / 2 - width / 2, y: y + 2, width, height: 22 };
      add("divider", {
        box: { x: left, y: box.y + 9, width: right - left, height: 4 },
        shape: "none",
        fill: "none",
        stroke: "none",
        back: true,
        kind: "decoration",
        vector: {
          width: right - left,
          height: 4,
          items: [path(`M0 0L${right - left} 0M0 4L${right - left} 4`, "none", LINE_COLOR)],
        },
      });
      add("divider", {
        label,
        box,
        shape: "rectangle",
        fill: "#e2e8f0",
        stroke: LINE_COLOR,
        radius: 2,
        kind: "divider",
        textLayout: [run(width / 2, 15, "middle", "b")],
      });
      y += 42;
    } else if (event.type === "note") {
      const spots = (event.nodes ?? []).flatMap((id) => byId.get(id) ?? []);
      const xs = spots.map((column) => column.x);
      const lines = label.split("\n");
      const width = Math.max(textWidth(label) + 28, xs.length > 1 ? Math.max(...xs) - Math.min(...xs) + 60 : 60);
      const height = lines.length * LINE + 14;
      const middle = xs.length > 0 ? (Math.min(...xs) + Math.max(...xs)) / 2 : (left + right) / 2;
      const x = event.side === "right"
        ? Math.max(...xs, left) + 12
        : event.side === "left"
          ? Math.min(...xs, right) - width - 12
          : middle - width / 2;
      add("note", {
        label,
        box: { x, y, width, height },
        shape: "note",
        fill: NOTE_FILL,
        stroke: NOTE_STROKE,
        kind: "note",
        textLayout: lines.map((_, i) => run(width / 2, 19 + i * LINE)),
      });
      touch(x, x + width);
      y += height + 14;
    } else if (event.type === "activate") {
      const id = event.nodes?.[0] ?? "";
      const last = edges[edges.length - 1];
      const top = last && (last.target === id || last.source === id) ? last.points[last.points.length - 1]!.y : y;
      active.set(id, [...(active.get(id) ?? []), top]);
    } else {
      const last = edges[edges.length - 1];
      stopActivation(event.nodes?.[0] ?? "", last ? last.points[last.points.length - 1]!.y : y);
    }
  };

  const numbered = ir.extras?.sequenceNumbered === true;
  ir.edges.forEach((edge, i) => {
    while (cursor < pending.length && pending[cursor]!.at <= i) {
      handle(pending[cursor]!);
      cursor += 1;
    }
    const from = byId.get(edge.source);
    const to = byId.get(edge.target);
    if (!from || !to) {
      return;
    }
    const message = cleanText(edge.label);
    const label = numbered ? `${i + 1}. ${message}`.trim() : message;
    const lines = label ? label.split("\n").length : 0;
    y += Math.max(0, lines - 1) * LINE;
    const self = from === to;
    const at = y + 12;
    const points = self
      ? [
          { x: from.x, y: at },
          { x: from.x + SELF_WIDTH, y: at },
          { x: from.x + SELF_WIDTH, y: at + SELF_DROP },
          { x: from.x, y: at + SELF_DROP },
        ]
      : [{ x: from.x, y: at }, { x: to.x, y: at }];
    const arrow = HEADS[String(edge.semantic?.head ?? "arrow")] ?? "arrowSolid";
    edges.push({
      source: edge.source,
      target: edge.target,
      label: label || undefined,
      points,
      color: normalizeHexColor(edge.color) ?? INK,
      width: 1.5,
      border: edge.semantic?.dashed === true ? "dashed" : undefined,
      sourceArrow: edge.semantic?.bidirectional === true ? arrow : "none",
      targetArrow: arrow,
      labelAt: self
        ? { x: from.x + SELF_WIDTH + 8 + textWidth(label) / 2, y: at + SELF_DROP / 2 }
        : { x: (from.x + to.x) / 2, y: at - 3 - (lines * LINE) / 2 },
      labelSize: FONT,
      labelColor: "#1e293b",
      labelFill: "none",
      kind: "message",
    });
    touch(
      Math.min(from.x, to.x),
      self ? from.x + SELF_WIDTH + 12 + textWidth(label) : Math.max(from.x, to.x),
    );
    y = at + (self ? SELF_DROP : 0) + ROW - 12;
  });
  pending.slice(cursor).forEach(handle);
  while (open.length > 0) {
    closeFrame();
  }
  for (const [id, tops] of active) {
    while (tops.length > 0) {
      stopActivation(id, y);
    }
  }

  // Заметки ложатся на активации, а пустые рамки — поверх всего, чтобы ярлык был виден.
  const layer = (node: SceneNode): number =>
    node.kind === "fragment" ? 2 : node.kind === "activation" ? 0 : 1;
  nodes.sort((a, b) => layer(a) - layer(b));

  const bottom = y + 6;
  const tails = columns.map((column) => {
    const tail = head(column, bottom, uniqueDiagramId(`${column.node.id}_end`, ids));
    tail.kind = "lifelineEnd";
    return tail;
  });
  const lifelines = columns.map((column, i): SceneEdge => ({
    source: column.node.id,
    target: tails[i]!.id,
    points: [{ x: column.x, y: headBottom }, { x: column.x, y: bottom }],
    color: LINE_COLOR,
    width: 1,
    border: "dashed",
    sourceArrow: "none",
    targetArrow: "none",
    kind: "lifeline",
  }));
  return { title: title || undefined, nodes: [...nodes, ...tails], edges: [...lifelines, ...edges] };
}
