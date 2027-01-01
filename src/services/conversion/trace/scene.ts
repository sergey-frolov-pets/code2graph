/** Сцена: плоское описание диаграммы, из которого пишется GraphML. */
import type { Box, Point } from "@/services/conversion/trace/geometry";
import type {
  GraphmlArrowKind,
  GraphmlCurve,
  GraphmlVector,
  TextRun,
} from "@/services/graphml/graphml-visual";
import type { GraphmlNodeShape } from "@/services/graphml/graphml-types";

export interface SceneNode {
  id: string;
  label: string;
  box: Box;
  shape: GraphmlNodeShape;
  parentId?: string;
  isGroup: boolean;
  fill: string;
  stroke: string;
  strokeWidth?: number;
  border?: "dashed" | "dotted";
  radius?: number;
  vector?: GraphmlVector;
  textLayout?: TextRun[];
  back?: boolean;
  kind?: string;
  stereotype?: string;
}

export interface SceneEdge {
  source: string;
  target: string;
  label?: string;
  sourceLabel?: string;
  targetLabel?: string;
  /** Полная линия: первый и последний пункт — концы у узлов. */
  points: Point[];
  curve?: GraphmlCurve;
  color: string;
  width: number;
  border?: "dashed" | "dotted";
  sourceArrow: GraphmlArrowKind;
  targetArrow: GraphmlArrowKind;
  labelAt?: Point;
  sourceLabelAt?: Point;
  targetLabelAt?: Point;
  labelSize?: number;
  labelColor?: string;
  labelFill?: string;
  /** Начертание по строкам: «b;i». */
  labelStyle?: string;
  kind?: string;
}

export interface GraphmlScene {
  title?: string;
  nodes: SceneNode[];
  edges: SceneEdge[];
}
