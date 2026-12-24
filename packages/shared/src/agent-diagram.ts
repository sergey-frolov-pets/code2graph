/**
 * Diagram languages the site editor can open, and the wizard types each one
 * accepts. The MCP server and the in-app wizard both read this table.
 */

import {
  checkDiagramBudget,
  type DiagramBudgetReport,
  type DiagramComplexityCounts,
} from "./diagram-budget.js";
import {
  DIAGRAM_PATTERNS,
  detectDiagramPattern,
  getDiagramPattern,
} from "./diagram-patterns.js";
import {
  DEFAULT_DIAGRAM_AUDIENCE,
  DEFAULT_DIAGRAM_DETAIL,
  DEFAULT_DIAGRAM_SIZE,
  DIAGRAM_AUDIENCES,
  DIAGRAM_DETAILS,
  DIAGRAM_SIZES,
  DIAGRAM_SIZE_PRESETS,
  audienceRule,
  checkDiagramDetail,
  diagramDetailBudget,
  diagramFidelity,
  isDiagramAudience,
  isDiagramDetail,
  isDiagramSize,
  type DiagramAudience,
  type DiagramDetail,
  type DiagramSize,
  type DiagramSizePreset,
} from "./diagram-handles.js";
import type { DiagramBudget } from "./diagram-budget.js";

export const AGENT_DIAGRAM_LANGUAGES = [
  "plantuml",
  "mermaid",
  "graphml",
  "wiremark",
  "d2",
  "structurizr",
] as const;

export type AgentDiagramLanguage = (typeof AGENT_DIAGRAM_LANGUAGES)[number];

export const AGENT_DIAGRAM_TYPES = [
  "sequence",
  "class",
  "component",
  "activity",
  "state",
  "c4_context",
  "c4_container",
  "gantt",
  "mindmap",
  "er",
  "graph",
  "flowchart",
  "pie",
  "journey",
  "gitgraph",
  "timeline",
  "sankey",
  "xychart",
  "block",
  "requirement",
  "quadrant",
  "architecture",
  "packet",
  "usecase",
  "deployment",
  "object",
  "timing",
  "wbs",
  "nwdiag",
  "archimate",
  "wireframe",
] as const;

export type AgentDiagramType = (typeof AGENT_DIAGRAM_TYPES)[number];

export const AGENT_DIAGRAM_DIRECTIONS = ["TB", "LR"] as const;

export type AgentDiagramDirection = (typeof AGENT_DIAGRAM_DIRECTIONS)[number];

export type AgentDiagramLocale = "ru" | "en";

export const SCAFFOLD_LOCALES = [
  "en",
  "ru",
  "es",
  "zh",
  "ja",
  "hi",
  "pt",
  "de",
  "ar",
] as const;

export type ScaffoldLocale = (typeof SCAFFOLD_LOCALES)[number];

const SCAFFOLD_WORDS = {
  user: {
    en: "User",
    ru: "Пользователь",
    es: "Usuario",
    zh: "用户",
    ja: "ユーザー",
    hi: "उपयोगकर्ता",
    pt: "Usuário",
    de: "Benutzer",
    ar: "مستخدم",
  },
  database: {
    en: "Database",
    ru: "База",
    es: "Base de datos",
    zh: "数据库",
    ja: "データベース",
    hi: "डेटाबेस",
    pt: "Banco de dados",
    de: "Datenbank",
    ar: "قاعدة البيانات",
  },
  shop: {
    en: "Shop",
    ru: "Магазин",
    es: "Tienda",
    zh: "商店",
    ja: "店舗",
    hi: "दुकान",
    pt: "Loja",
    de: "Shop",
    ar: "متجر",
  },
  order: {
    en: "Order",
    ru: "Заказ",
    es: "Pedido",
    zh: "订单",
    ja: "注文",
    hi: "ऑर्डर",
    pt: "Pedido",
    de: "Bestellung",
    ar: "طلب",
  },
  places: {
    en: "places",
    ru: "оформляет",
    es: "realiza",
    zh: "下单",
    ja: "注文する",
    hi: "देता है",
    pt: "faz",
    de: "gibt auf",
    ar: "يقدّم",
  },
  web: {
    en: "Web",
    ru: "Веб",
    es: "Web",
    zh: "Web",
    ja: "Web",
    hi: "Web",
    pt: "Web",
    de: "Web",
    ar: "Web",
  },
  customer: {
    en: "Customer",
    ru: "Покупатель",
    es: "Cliente",
    zh: "顾客",
    ja: "顧客",
    hi: "ग्राहक",
    pt: "Cliente",
    de: "Kunde",
    ar: "عميل",
  },
  mail: {
    en: "Mail",
    ru: "Почта",
    es: "Correo",
    zh: "邮件",
    ja: "メール",
    hi: "मेल",
    pt: "E-mail",
    de: "Mail",
    ar: "بريد",
  },
  screen: {
    en: "Screen",
    ru: "Экран",
    es: "Pantalla",
    zh: "屏幕",
    ja: "画面",
    hi: "स्क्रीन",
    pt: "Tela",
    de: "Bildschirm",
    ar: "شاشة",
  },
  continue: {
    en: "Continue",
    ru: "Дальше",
    es: "Continuar",
    zh: "继续",
    ja: "続ける",
    hi: "आगे",
    pt: "Continuar",
    de: "Weiter",
    ar: "متابعة",
  },
} as const satisfies Record<string, Record<ScaffoldLocale, string>>;

type ScaffoldWordKey = keyof typeof SCAFFOLD_WORDS;

/**
 * The base vocabulary reads as "mixed": plain nouns, no jargon. `engineer` adds
 * technical short forms, `executive` swaps mechanism names for outcomes. Only
 * ru and en are overridden; other languages keep the base word.
 */
const AUDIENCE_WORDS: Record<
  DiagramAudience,
  Partial<Record<ScaffoldWordKey, { ru: string; en: string }>>
> = {
  engineer: {
    database: { ru: "БД", en: "DB" },
  },
  mixed: {},
  executive: {
    user: { ru: "Покупатель", en: "Buyer" },
    database: { ru: "Учёт заказов", en: "Order records" },
    shop: { ru: "Витрина", en: "Storefront" },
    order: { ru: "Оформление заказа", en: "Checkout" },
    places: { ru: "оплачивает", en: "pays for" },
    customer: { ru: "Клиент", en: "Client" },
    mail: { ru: "Письмо о заказе", en: "Order email" },
    screen: { ru: "Витрина заказа", en: "Order screen" },
    continue: { ru: "Перейти к оплате", en: "Go to payment" },
  },
};

function scaffoldWord(
  locale: ScaffoldLocale,
  key: ScaffoldWordKey,
  audience: DiagramAudience = DEFAULT_DIAGRAM_AUDIENCE,
): string {
  if (locale === "ru" || locale === "en") {
    const override = AUDIENCE_WORDS[audience][key];
    if (override) {
      return override[locale];
    }
  }
  return SCAFFOLD_WORDS[key][locale];
}

function scaffoldIndexed(
  locale: ScaffoldLocale,
  kind: "step" | "component" | "field",
  index: number,
): string {
  const labels = {
    step: {
      en: "Step",
      ru: "Шаг",
      es: "Paso",
      zh: "步骤",
      ja: "手順",
      hi: "चरण",
      pt: "Passo",
      de: "Schritt",
      ar: "خطوة",
    },
    component: {
      en: "Component",
      ru: "Компонент",
      es: "Componente",
      zh: "组件",
      ja: "コンポーネント",
      hi: "घटक",
      pt: "Componente",
      de: "Komponente",
      ar: "مكوّن",
    },
    field: {
      en: "Field",
      ru: "Поле",
      es: "Campo",
      zh: "字段",
      ja: "フィールド",
      hi: "फ़ील्ड",
      pt: "Campo",
      de: "Feld",
      ar: "حقل",
    },
  } as const satisfies Record<string, Record<ScaffoldLocale, string>>;
  return `${labels[kind][locale]} ${index}`;
}

const DEFAULT_SCAFFOLD_COUNT = 3;
const MIN_SCAFFOLD_COUNT = 1;
const MAX_SCAFFOLD_COUNT = 8;

export const AGENT_TYPES_BY_LANGUAGE: Record<
  AgentDiagramLanguage,
  readonly AgentDiagramType[]
> = {
  plantuml: [
    "sequence",
    "class",
    "component",
    "activity",
    "state",
    "c4_context",
    "c4_container",
    "gantt",
    "mindmap",
    "er",
    "usecase",
    "deployment",
    "object",
    "timing",
    "wbs",
    "nwdiag",
    "archimate",
  ],
  mermaid: [
    "sequence",
    "class",
    "component",
    "activity",
    "state",
    "gantt",
    "mindmap",
    "er",
    "flowchart",
    "pie",
    "journey",
    "gitgraph",
    "timeline",
    "sankey",
    "xychart",
    "block",
    "c4_context",
    "requirement",
    "quadrant",
    "architecture",
    "packet",
  ],
  graphml: ["graph"],
  wiremark: ["wireframe"],
  d2: ["flowchart", "sequence", "class", "er", "architecture"],
  structurizr: ["c4_context", "c4_container", "component", "deployment"],
};

const FILE_NAMES: Record<AgentDiagramLanguage, string> = {
  plantuml: "diagram.puml",
  mermaid: "diagram.mmd",
  graphml: "diagram.graphml",
  wiremark: "diagram.wiremark",
  d2: "diagram.d2",
  structurizr: "diagram.dsl",
};

const FORMAT_LABELS: Record<AgentDiagramLanguage, string> = {
  plantuml: "PlantUML",
  mermaid: "Mermaid",
  graphml: "GraphML",
  wiremark: "WireMark",
  d2: "D2",
  structurizr: "Structurizr DSL",
};

const FORMAT_PATTERNS: ReadonlyArray<{
  format: AgentDiagramLanguage;
  pattern: RegExp;
}> = [
  { format: "structurizr", pattern: /structurizr|\.dsl\b|workspace\s*\{/i },
  { format: "d2", pattern: /\bd2\b|d2lang/i },
  {
    format: "wiremark",
    pattern: /wiremark|wireframe|вайрфрейм|макет(?:\s+экрана|\s+интерфейса)?/i,
  },
  { format: "graphml", pattern: /graphml|\byed\b|gephi/i },
  { format: "mermaid", pattern: /\bmermaid\b/i },
  { format: "plantuml", pattern: /plantuml|\.puml\b/i },
];

const TYPE_PATTERNS: ReadonlyArray<{
  type: AgentDiagramType;
  pattern: RegExp;
}> = [
  { type: "c4_container", pattern: /c4[\s-]*container|контейнер/i },
  { type: "c4_context", pattern: /c4[\s-]*context|системн\w*\s+контекст|\bc4\b/i },
  { type: "gitgraph", pattern: /git\s*graph|gitgraph|коммит/i },
  { type: "pie", pattern: /\bpie\b|кругов/i },
  { type: "sankey", pattern: /sankey|санке/i },
  { type: "journey", pattern: /user journey|journey|пользовательск\w+\s+пут/i },
  { type: "quadrant", pattern: /quadrant|квадрант/i },
  { type: "xychart", pattern: /xy\s*chart|xychart/i },
  { type: "timeline", pattern: /timeline|хронолог|временн\w+\s+шкал/i },
  { type: "gantt", pattern: /gantt|ган[тг]/i },
  { type: "mindmap", pattern: /mind\s*map|mindmap|интеллект-карт|ментальн/i },
  { type: "wireframe", pattern: /wireframe|вайрфрейм|макет/i },
  { type: "sequence", pattern: /sequence|последовательност/i },
  { type: "class", pattern: /class diagram|диаграмм\w*\s+класс|классов/i },
  { type: "er", pattern: /\ber\b|entity.relationship|sql\s*table|сущност/i },
  { type: "deployment", pattern: /deployment|разв[её]рт/i },
  { type: "component", pattern: /component|компонент/i },
  { type: "architecture", pattern: /architecture|архитектур/i },
  { type: "flowchart", pattern: /flowchart|flow chart|блок-схем/i },
  { type: "state", pattern: /state diagram|диаграмм\w*\s+состоя|состояни/i },
  { type: "activity", pattern: /activity|деятельност|процесс/i },
  { type: "usecase", pattern: /use\s*case|вариант\w*\s+использован/i },
  { type: "nwdiag", pattern: /nwdiag|сетев\w+\s+тополог/i },
  { type: "archimate", pattern: /archimate/i },
  { type: "wbs", pattern: /\bwbs\b|work breakdown|иерарх\w+\s+работ/i },
  { type: "timing", pattern: /timing|временн\w+\s+диаграм/i },
  { type: "object", pattern: /object diagram|диаграмм\w*\s+объект/i },
  { type: "requirement", pattern: /requirement|требован/i },
  { type: "packet", pattern: /\bpacket\b|пакет/i },
  { type: "graph", pattern: /\bgraphml\b|\bgraph\b|граф/i },
];

export interface DiagramFormatInfo {
  format: AgentDiagramLanguage;
  label: string;
  fileName: string;
  diagramTypes: readonly AgentDiagramType[];
}

export interface DiagramPlan {
  format: AgentDiagramLanguage;
  diagramType: AgentDiagramType;
  label: string;
  fileName: string;
  reason: string;
  warnings: string[];
  /** Frame preset: width, label size and node spacing for the renderer. */
  size: DiagramSize;
  sizePreset: DiagramSizePreset;
  /** Detail ceiling; advisory, the diagram itself is never trimmed. */
  detail: DiagramDetail;
  detailLimits: DiagramBudget;
  audience: DiagramAudience;
  audienceRule: string;
  /** One-line receipt: counts, detail verdict, size and audience. */
  fidelity: string;
  /** Semantic pattern that shaped the plan, when one was recognised. */
  pattern?: string;
  patternLabel?: string;
  patternReason?: string;
  /** Present only when the caller supplied complexity counts. */
  budget?: DiagramBudgetReport;
}

export interface DiagramScaffold {
  format: AgentDiagramLanguage;
  diagramType: AgentDiagramType;
  source: string;
  fileName: string;
  warnings: string[];
  /** Frame preset carried into the source as render hints. */
  size: DiagramSize;
  /** False when the format has no place for size hints. */
  sizeApplied: boolean;
  audience: DiagramAudience;
  fidelity: string;
}

export function isAgentDiagramLanguage(
  value: string,
): value is AgentDiagramLanguage {
  return (AGENT_DIAGRAM_LANGUAGES as readonly string[]).includes(value);
}

export function isAgentDiagramType(value: string): value is AgentDiagramType {
  return (AGENT_DIAGRAM_TYPES as readonly string[]).includes(value);
}

export function listDiagramFormats(): DiagramFormatInfo[] {
  return AGENT_DIAGRAM_LANGUAGES.map((format) => ({
    format,
    label: FORMAT_LABELS[format],
    fileName: FILE_NAMES[format],
    diagramTypes: AGENT_TYPES_BY_LANGUAGE[format],
  }));
}

export function diagramFormatLabel(format: AgentDiagramLanguage): string {
  return FORMAT_LABELS[format];
}

export function diagramFileName(format: AgentDiagramLanguage): string {
  return FILE_NAMES[format];
}

function languagesForType(type: AgentDiagramType): AgentDiagramLanguage[] {
  return AGENT_DIAGRAM_LANGUAGES.filter((format) =>
    AGENT_TYPES_BY_LANGUAGE[format].includes(type),
  );
}

function clampCount(count: number | undefined): number {
  if (count === undefined || !Number.isFinite(count)) {
    return DEFAULT_SCAFFOLD_COUNT;
  }

  return Math.min(
    MAX_SCAFFOLD_COUNT,
    Math.max(MIN_SCAFFOLD_COUNT, Math.round(count)),
  );
}

export function matchAgentDiagramLanguage(
  text: string,
): AgentDiagramLanguage | null {
  return detectExplicitFormat(text);
}

function detectExplicitFormat(request: string): AgentDiagramLanguage | null {
  for (const candidate of FORMAT_PATTERNS) {
    if (candidate.pattern.test(request)) {
      return candidate.format;
    }
  }

  return null;
}

function detectDiagramType(request: string): AgentDiagramType | null {
  for (const candidate of TYPE_PATTERNS) {
    if (candidate.pattern.test(request)) {
      return candidate.type;
    }
  }

  return null;
}

function defaultType(format: AgentDiagramLanguage): AgentDiagramType {
  return AGENT_TYPES_BY_LANGUAGE[format][0];
}

function resolveSize(value: string | undefined, warnings: string[]): DiagramSize {
  if (!value) {
    return DEFAULT_DIAGRAM_SIZE;
  }
  if (isDiagramSize(value)) {
    return value;
  }
  warnings.push(
    `Unknown size "${value}". Known sizes: ${DIAGRAM_SIZES.join(", ")}. Using ${DEFAULT_DIAGRAM_SIZE}.`,
  );
  return DEFAULT_DIAGRAM_SIZE;
}

function resolveDetail(value: string | undefined, warnings: string[]): DiagramDetail {
  if (!value) {
    return DEFAULT_DIAGRAM_DETAIL;
  }
  if (isDiagramDetail(value)) {
    return value;
  }
  warnings.push(
    `Unknown detail "${value}". Known levels: ${DIAGRAM_DETAILS.join(", ")}. Using ${DEFAULT_DIAGRAM_DETAIL}.`,
  );
  return DEFAULT_DIAGRAM_DETAIL;
}

function resolveAudience(value: string | undefined, warnings: string[]): DiagramAudience {
  if (!value) {
    return DEFAULT_DIAGRAM_AUDIENCE;
  }
  if (isDiagramAudience(value)) {
    return value;
  }
  warnings.push(
    `Unknown audience "${value}". Known audiences: ${DIAGRAM_AUDIENCES.join(", ")}. Using ${DEFAULT_DIAGRAM_AUDIENCE}.`,
  );
  return DEFAULT_DIAGRAM_AUDIENCE;
}

export function planDiagram(input: {
  request: string;
  format?: string;
  diagramType?: string;
  pattern?: string;
  complexity?: DiagramComplexityCounts;
  size?: string;
  detail?: string;
  audience?: string;
}): DiagramPlan {
  const request = input.request.trim();
  const warnings: string[] = [];
  const explicitArgument = input.format && isAgentDiagramLanguage(input.format)
    ? input.format
    : null;
  const explicitText = detectExplicitFormat(request);
  const requestedType =
    input.diagramType && isAgentDiagramType(input.diagramType)
      ? input.diagramType
      : detectDiagramType(request);

  // A pattern is either named by the caller or recognised in the request text.
  const namedPattern = input.pattern ? getDiagramPattern(input.pattern) : null;
  if (input.pattern && !namedPattern) {
    warnings.push(
      `Unknown pattern "${input.pattern}". Known patterns: ${DIAGRAM_PATTERNS.map((item) => item.id).join(", ")}.`,
    );
  }
  const pattern = namedPattern ?? detectDiagramPattern(request);
  if (pattern && requestedType && requestedType !== pattern.type) {
    warnings.push(
      `Request asks for ${requestedType}, while ${pattern.pattern} usually reads as ${pattern.type}. Keeping ${requestedType}.`,
    );
  }

  let format: AgentDiagramLanguage =
    explicitArgument ?? explicitText ?? "plantuml";
  let diagramType = requestedType ?? pattern?.type ?? defaultType(format);
  let reason = explicitArgument
    ? `Format ${format} was requested.`
    : explicitText
      ? `The request names ${FORMAT_LABELS[format]}.`
      : `${FORMAT_LABELS[format]} is the default when the request does not name a language.`;

  const owners = languagesForType(diagramType);
  if (!owners.includes(format)) {
    if (explicitArgument || explicitText) {
      const fallback = defaultType(format);
      warnings.push(
        `${diagramType} is not available in ${format}; using ${fallback}.`,
      );
      diagramType = fallback;
    } else if (owners.length > 0) {
      format = owners[0];
      reason = `${diagramType} is expressed in ${FORMAT_LABELS[format]}.`;
    }
  } else if (!explicitArgument && !explicitText && owners.length > 1) {
    format = owners[0];
    reason = `${diagramType} is available in several languages; ${FORMAT_LABELS[format]} is the default.`;
  } else if (requestedType) {
    reason = `${reason} Type ${diagramType} matches the request.`;
  }

  if (!request) {
    warnings.push("Empty request. Returning the default diagram for the format.");
  }

  const budget = input.complexity
    ? checkDiagramBudget(diagramType, input.complexity)
    : undefined;
  if (budget) {
    warnings.push(...budget.warnings);
  }

  const size = resolveSize(input.size, warnings);
  const detail = resolveDetail(input.detail, warnings);
  const audience = resolveAudience(input.audience, warnings);
  const detailReport = checkDiagramDetail(detail, input.complexity);
  warnings.push(...detailReport.warnings);
  const fidelity = diagramFidelity({
    format,
    diagramType,
    size,
    detail,
    audience,
    counts: input.complexity,
  });

  const planReason = pattern ? `${reason} ${pattern.reason}` : reason;

  return {
    format,
    diagramType,
    label: FORMAT_LABELS[format],
    fileName: FILE_NAMES[format],
    reason: planReason,
    warnings,
    size,
    sizePreset: DIAGRAM_SIZE_PRESETS[size],
    detail,
    detailLimits: diagramDetailBudget(detail),
    audience,
    audienceRule: audienceRule(audience),
    fidelity,
    ...(pattern
      ? {
          pattern: pattern.pattern,
          patternLabel: pattern.label,
          patternReason: pattern.reason,
        }
      : {}),
    ...(budget ? { budget } : {}),
  };
}

export interface RequestedDiagramChange {
  format: AgentDiagramLanguage;
  diagramType: AgentDiagramType | null;
  formatRequested: boolean;
  typeRequested: boolean;
  /** Type the user named that the chosen language cannot express. */
  droppedType: AgentDiagramType | null;
  /** True when the message asks to switch language and/or diagram type. */
  active: boolean;
}

const DIAGRAM_SWITCH_INTENT =
  /перевед|передел|перелож|смен|конверт|преврат|сделай|переключ|хочу|нужн|давай|в формате|на языке|язык\w*|формат\w*|convert|switch|rewrite|turn\s+(?:this|it)\s+into|change\s+(?:the\s+)?(?:diagram|type|language|format)|make\s+(?:this|it)\s+(?:a|an)\b|\bas\s+an?\b/i;

/**
 * Detects an explicit request to change diagram language or type without
 * treating a passing mention ("explain mermaid") as a switch.
 * Keeps the current language when it can express the requested type.
 */
export function resolveRequestedDiagramChange(input: {
  request: string;
  currentFormat: AgentDiagramLanguage;
}): RequestedDiagramChange {
  const request = input.request.trim();
  const explicitFormat = detectExplicitFormat(request);
  const requestedType = detectDiagramType(request);
  const formatRequested = explicitFormat !== null;
  const typeRequested = requestedType !== null;
  const intent = DIAGRAM_SWITCH_INTENT.test(request);
  const active =
    request.length > 0 &&
    (formatRequested || typeRequested) &&
    (intent || (formatRequested && typeRequested));

  if (!active) {
    return {
      format: input.currentFormat,
      diagramType: null,
      formatRequested: false,
      typeRequested: false,
      droppedType: null,
      active: false,
    };
  }

  let format: AgentDiagramLanguage = explicitFormat ?? input.currentFormat;
  let diagramType = requestedType;
  let droppedType: AgentDiagramType | null = null;

  if (diagramType && !AGENT_TYPES_BY_LANGUAGE[format].includes(diagramType)) {
    if (explicitFormat) {
      droppedType = diagramType;
      diagramType = defaultType(format);
    } else {
      const owner = languagesForType(diagramType)[0];
      if (owner) {
        format = owner;
      }
    }
  }

  return {
    format,
    diagramType,
    formatRequested,
    typeRequested,
    droppedType,
    active: true,
  };
}

function autolayout(direction: AgentDiagramDirection): "lr" | "tb" {
  return direction === "LR" ? "lr" : "tb";
}

function d2Direction(direction: AgentDiagramDirection): "right" | "down" {
  return direction === "LR" ? "right" : "down";
}

function scaffoldD2(
  diagramType: AgentDiagramType,
  locale: ScaffoldLocale,
  direction: AgentDiagramDirection,
  count: number,
  audience: DiagramAudience = DEFAULT_DIAGRAM_AUDIENCE,
): string {
  const flow = d2Direction(direction);
  const user = scaffoldWord(locale, "user", audience);
  const api = "API";
  const database = scaffoldWord(locale, "database", audience);

  if (diagramType === "sequence") {
    return [
      `direction: ${flow}`,
      "",
      "checkout: {",
      "  shape: sequence_diagram",
      `  buyer: "${user}"`,
      `  shop: "${scaffoldWord(locale, "shop", audience)}"`,
      `  buyer -> shop: "${scaffoldWord(locale, "order", audience)}"`,
      "}",
    ].join("\n");
  }

  if (diagramType === "class") {
    return [
      `direction: ${flow}`,
      "",
      `User: "${user}" {`,
      "  shape: class",
      "  +id: int",
      "  +name: string",
      "}",
      "",
      `Order: "${scaffoldWord(locale, "order", audience)}" {`,
      "  shape: class",
      "  +id: int",
      "}",
      "",
      `User -> Order: "${scaffoldWord(locale, "places", audience)}"`,
    ].join("\n");
  }

  if (diagramType === "er") {
    return [
      `direction: ${flow}`,
      "",
      "users: users {",
      "  shape: sql_table",
      "  id: int {constraint: primary_key}",
      "  name: string",
      "}",
      "",
      "orders: orders {",
      "  shape: sql_table",
      "  id: int {constraint: primary_key}",
      "  user_id: int {constraint: foreign_key}",
      "}",
      "",
      "users.id -> orders.user_id",
    ].join("\n");
  }

  if (diagramType === "architecture") {
    return [
      `direction: ${flow}`,
      "",
      "network: {",
      `  web: "${scaffoldWord(locale, "web", audience)}"`,
      `  api: "${api}" {`,
      "    shape: hexagon",
      "  }",
      `  db: "${database}" {`,
      "    shape: cylinder",
      "  }",
      "}",
      "",
      "network.web -> network.api",
      "network.api -> network.db",
    ].join("\n");
  }

  const lines = [`direction: ${flow}`, ""];
  for (let index = 1; index <= count; index += 1) {
    const label = scaffoldIndexed(locale, "step", index);
    lines.push(`step${index}: "${label}"`);
  }
  lines.push("");
  for (let index = 1; index < count; index += 1) {
    lines.push(`step${index} -> step${index + 1}`);
  }
  return lines.join("\n");
}

function scaffoldStructurizr(
  diagramType: AgentDiagramType,
  locale: ScaffoldLocale,
  direction: AgentDiagramDirection,
  count: number,
  audience: DiagramAudience = DEFAULT_DIAGRAM_AUDIENCE,
): string {
  const layout = autolayout(direction);
  const customer = scaffoldWord(locale, "customer", audience);
  const shop = scaffoldWord(locale, "shop", audience);
  const mail = scaffoldWord(locale, "mail", audience);

  if (diagramType === "c4_container") {
    return [
      `workspace "${shop}" "Containers" {`,
      "    model {",
      `        customer = person "${customer}" "Places orders."`,
      `        shop = softwareSystem "${shop}" "Online shop." {`,
      `            web = container "Web" "Customer interface." "React"`,
      `            api = container "API" "Orders and catalog." "Java"`,
      `            db = container "Database" "Orders and products." "PostgreSQL" {`,
      `                tags "Database"`,
      "            }",
      "        }",
      `        customer -> web "Opens the site" "HTTPS"`,
      `        web -> api "Calls" "JSON/HTTPS"`,
      `        api -> db "Reads and writes" "JDBC"`,
      "    }",
      "    views {",
      `        container shop "Containers" {`,
      "            include *",
      `            autolayout ${layout}`,
      "        }",
      "    }",
      "}",
    ].join("\n");
  }

  if (diagramType === "component") {
    const components = Math.max(2, Math.min(count, MAX_SCAFFOLD_COUNT));
    const lines = [
      `workspace "${shop}" "Components" {`,
      "    model {",
      `        shop = softwareSystem "${shop}" "Online shop." {`,
      `            api = container "API" "Order service." "Java" {`,
    ];
    for (let index = 1; index <= components; index += 1) {
      const name = scaffoldIndexed(locale, "component", index);
      lines.push(
        `                part${index} = component "${name}" "Handles part ${index}." "Spring Bean"`,
      );
    }
    for (let index = 1; index < components; index += 1) {
      lines.push(`                part${index} -> part${index + 1} "Calls"`);
    }
    lines.push(
      "            }",
      "        }",
      "    }",
      "    views {",
      `        component api "Components" {`,
      "            include *",
      `            autolayout ${layout}`,
      "        }",
      "    }",
      "}",
    );
    return lines.join("\n");
  }

  if (diagramType === "deployment") {
    return [
      `workspace "${shop}" "Deployment" {`,
      "    model {",
      `        shop = softwareSystem "${shop}" "Online shop." {`,
      `            web = container "Web" "Customer interface." "React"`,
      `            db = container "Database" "Stores orders." "PostgreSQL" {`,
      `                tags "Database"`,
      "            }",
      "        }",
      `        live = deploymentEnvironment "Production" {`,
      `            cluster = deploymentNode "Cluster" "Kubernetes cluster." "Kubernetes" {`,
      "                containerInstance web",
      `                dbNode = deploymentNode "Database" "PostgreSQL node." "VM" {`,
      "                    containerInstance db",
      "                }",
      "            }",
      "        }",
      "    }",
      "    views {",
      `        deployment shop live "Deployment" {`,
      "            include *",
      `            autolayout ${layout}`,
      "        }",
      "    }",
      "}",
    ].join("\n");
  }

  const systems = Math.max(2, Math.min(count, MAX_SCAFFOLD_COUNT));
  const lines = [
    `workspace "${shop}" "Context" {`,
    "    model {",
    `        customer = person "${customer}" "Places orders."`,
    `        shop = softwareSystem "${shop}" "Handles orders."`,
    `        mail = softwareSystem "${mail}" "Sends messages."`,
    `        customer -> shop "Places an order"`,
    `        shop -> mail "Sends a message"`,
  ];
  for (let index = 3; index <= systems; index += 1) {
    lines.push(
      `        ext${index} = softwareSystem "External ${index}" "Outside system."`,
    );
    lines.push(`        shop -> ext${index} "Uses"`);
  }
  lines.push(
    "    }",
    "    views {",
    `        systemContext shop "Context" {`,
    "            include *",
    `            autolayout ${layout}`,
    "        }",
    "    }",
    "}",
  );
  return lines.join("\n");
}

function scaffoldWiremark(
  locale: ScaffoldLocale,
  count: number,
  audience: DiagramAudience = DEFAULT_DIAGRAM_AUDIENCE,
): string {
  const title = scaffoldWord(locale, "screen", audience);
  const action = scaffoldWord(locale, "continue", audience);
  const lines = [
    "Wireframe #screen mobile",
    "  Stack column gap=2",
    `    Typography h4 "${title}"`,
  ];
  for (let index = 1; index <= count; index += 1) {
    const label = scaffoldIndexed(locale, "field", index);
    lines.push(`    TextField "${label}"`);
  }
  lines.push(`    Button "${action}" contained`);
  return lines.join("\n");
}

function scaffoldGraphml(direction: AgentDiagramDirection, count: number): string {
  const lines = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<graphml xmlns="http://graphml.graphdrawing.org/xmlns">`,
    `  <graph edgedefault="directed" rankdir="${direction}">`,
  ];
  for (let index = 1; index <= count; index += 1) {
    lines.push(`    <node id="n${index}"/>`);
  }
  for (let index = 1; index < count; index += 1) {
    lines.push(`    <edge source="n${index}" target="n${index + 1}"/>`);
  }
  lines.push("  </graph>", "</graphml>");
  return lines.join("\n");
}

function scaffoldMermaid(
  diagramType: AgentDiagramType,
  direction: AgentDiagramDirection,
): string {
  const flow = direction === "LR" ? "LR" : "TB";
  switch (diagramType) {
    case "sequence":
      return "sequenceDiagram\n  Alice->>Bob: Hello";
    case "class":
      return "classDiagram\n  class User {\n    +id int\n    +name()\n  }";
    case "state":
      return "stateDiagram-v2\n  [*] --> Idle\n  Idle --> Active";
    case "er":
      return "erDiagram\n  USER ||--o{ ORDER : places";
    case "gantt":
      return "gantt\n  title Plan\n  section Work\n  Task :a1, 2026-01-01, 3d";
    case "mindmap":
      return "mindmap\n  root((Topic))\n    Branch";
    case "pie":
      return "pie\n  title Shares\n  \"A\" : 40\n  \"B\" : 60";
    case "journey":
      return "journey\n  title Day\n  section Use\n    Open: 5: User";
    case "gitgraph":
      return "gitGraph\n  commit\n  branch feature\n  checkout feature\n  commit\n  checkout main\n  merge feature";
    case "timeline":
      return "timeline\n  title History\n  2024 : Start\n  2026 : Now";
    case "c4_context":
      return "C4Context\n  Person(user, \"User\")\n  System(app, \"App\")\n  Rel(user, app, \"Uses\")";
    case "architecture":
      return "architecture-beta\n  group cloud(cloud)[Cloud]\n  service api(server)[API] in cloud";
    default:
      return `flowchart ${flow}\n  start([Start]) --> step[Step] --> finish([End])`;
  }
}

function scaffoldPlantUml(
  diagramType: AgentDiagramType,
  direction: AgentDiagramDirection,
): string {
  const flow = direction === "LR" ? "left to right direction" : "top to bottom direction";
  switch (diagramType) {
    case "mindmap":
      return `@startmindmap\n${flow}\n* Topic\n** Branch\n@endmindmap`;
    case "gantt":
      return "@startgantt\n[Task] lasts 3 days\n@endgantt";
    case "wbs":
      return "@startwbs\n* Project\n** Work\n@endwbs";
    case "nwdiag":
      return "@startnwdiag\nnetwork {\n  web [address = 192.168.0.1]\n  db [address = 192.168.0.2]\n}\n@endnwdiag";
    case "sequence":
      return "@startuml\nAlice -> Bob : Hello\n@enduml";
    case "class":
      return "@startuml\nclass User {\n  id\n}\nclass Order\nUser --> Order\n@enduml";
    default:
      return `@startuml\n${flow}\nstart\n:Step;\nstop\n@enduml`;
  }
}

const SIZE_HINT_FORMATS: ReadonlySet<AgentDiagramLanguage> = new Set([
  "plantuml",
  "mermaid",
  "d2",
]);

function audienceNote(
  format: AgentDiagramLanguage,
  audience: DiagramAudience,
): string | null {
  if (audience === DEFAULT_DIAGRAM_AUDIENCE) {
    return null;
  }
  const rule = audienceRule(audience);
  switch (format) {
    case "plantuml":
      return `' audience ${audience}: ${rule}`;
    case "mermaid":
      return `%% audience ${audience}: ${rule}`;
    case "d2":
      return `# audience ${audience}: ${rule}`;
    case "graphml":
      return `<!-- audience ${audience}: ${rule} -->`;
    default:
      return null;
  }
}

/**
 * Size becomes source hints, not a crop: PlantUML skinparams, a Mermaid init
 * directive, a D2 pad. A format without such knobs keeps its own typography and
 * the caller gets a warning instead of a silently ignored handle.
 */
function applyOutputHandles(
  format: AgentDiagramLanguage,
  source: string,
  preset: DiagramSizePreset,
  audience: DiagramAudience,
): string {
  const note = audienceNote(format, audience);

  if (format === "plantuml") {
    const [head, ...rest] = source.split("\n");
    const hints = [`skinparam defaultFontSize ${preset.fontPx}`];
    if (head.startsWith("@startuml")) {
      hints.push(
        `skinparam nodesep ${preset.nodeSpacing}`,
        `skinparam ranksep ${preset.rankSpacing}`,
        `skinparam padding ${preset.pad}`,
      );
    }
    return [head, ...hints, ...(note ? [note] : []), ...rest].join("\n");
  }

  if (format === "mermaid") {
    const flowchart = /^(flowchart|graph)\b/.test(source.trimStart());
    const config = {
      themeVariables: { fontSize: `${preset.fontPx}px` },
      ...(flowchart
        ? {
            flowchart: {
              nodeSpacing: preset.nodeSpacing,
              rankSpacing: preset.rankSpacing,
              padding: preset.pad,
            },
          }
        : {}),
    };
    const header = `%%{init: ${JSON.stringify(config)}}%%`;
    return [header, ...(note ? [note] : []), source].join("\n");
  }

  if (format === "d2") {
    return [
      `vars: { d2-config: { pad: ${preset.pad} } }`,
      ...(note ? [note] : []),
      "",
      source,
    ].join("\n");
  }

  if (format === "graphml" && note) {
    return source.replace("?>", `?>\n${note}`);
  }

  return source;
}

export function scaffoldDiagram(input: {
  format: AgentDiagramLanguage;
  diagramType?: AgentDiagramType;
  /** Ready diagram source: skips scaffold generation, keeps output handles. */
  source?: string;
  locale?: ScaffoldLocale;
  direction?: AgentDiagramDirection;
  count?: number;
  size?: string;
  detail?: string;
  audience?: string;
}): DiagramScaffold {
  const warnings: string[] = [];
  const format = input.format;
  const allowed = AGENT_TYPES_BY_LANGUAGE[format];
  let diagramType = input.diagramType ?? allowed[0];
  if (!allowed.includes(diagramType)) {
    warnings.push(
      `${diagramType} is not available in ${format}; using ${allowed[0]}.`,
    );
    diagramType = allowed[0];
  }

  const locale = input.locale ?? "en";
  const direction = input.direction ?? "TB";
  const count = clampCount(input.count);
  const size = resolveSize(input.size, warnings);
  const detail = resolveDetail(input.detail, warnings);
  const audience = resolveAudience(input.audience, warnings);
  const sizeApplied = SIZE_HINT_FORMATS.has(format);
  if (!sizeApplied) {
    warnings.push(
      `Size hints (${size}) are not wired for ${FORMAT_LABELS[format]}; the source keeps its default typography.`,
    );
  }
  let source: string;

  if (typeof input.source === "string" && input.source.trim() !== "") {
    source = input.source;
  } else
  switch (format) {
    case "d2":
      source = scaffoldD2(diagramType, locale, direction, count, audience);
      break;
    case "structurizr":
      source = scaffoldStructurizr(diagramType, locale, direction, count, audience);
      break;
    case "wiremark":
      source = scaffoldWiremark(locale, count, audience);
      break;
    case "graphml":
      source = scaffoldGraphml(direction, count);
      break;
    case "mermaid":
      source = scaffoldMermaid(diagramType, direction);
      break;
    case "plantuml":
      source = scaffoldPlantUml(diagramType, direction);
      break;
    default:
      source = "";
  }

  source = applyOutputHandles(format, source, DIAGRAM_SIZE_PRESETS[size], audience);

  return {
    format,
    diagramType,
    source,
    fileName: FILE_NAMES[format],
    warnings,
    size,
    sizeApplied,
    audience,
    fidelity: diagramFidelity({
      format,
      diagramType,
      size,
      detail,
      audience,
      sizeApplied,
    }),
  };
}

export function generateDiagramScaffold(input: {
  request: string;
  format?: string;
  diagramType?: string;
  /** Ready diagram source: skips scaffold generation, keeps output handles. */
  source?: string;
  locale?: AgentDiagramLocale;
  direction?: AgentDiagramDirection;
  count?: number;
  size?: string;
  detail?: string;
  audience?: string;
}): { plan: DiagramPlan; scaffold: DiagramScaffold } {
  const plan = planDiagram(input);
  const scaffold = scaffoldDiagram({
    format: plan.format,
    diagramType: plan.diagramType,
    source: input.source,
    locale: input.locale,
    direction: input.direction,
    count: input.count,
    size: plan.size,
    detail: plan.detail,
    audience: plan.audience,
  });
  return {
    plan,
    scaffold: {
      ...scaffold,
      warnings: [...plan.warnings, ...scaffold.warnings],
      fidelity: plan.fidelity,
    },
  };
}
