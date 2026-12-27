import { Hono } from "hono";
import {
  generateDiagramScaffold,
  isAgentDiagramLanguage,
  isAgentDiagramType,
  listDiagramFormats,
  planDiagram,
  type AgentDiagramDirection,
  type AgentDiagramLocale,
} from "../../../packages/shared/src/agent-diagram.js";
import type { DiagramComplexityCounts } from "../../../packages/shared/src/diagram-budget.js";
import { AGENT_API_ALLOW_PUBLIC, AGENT_API_TOKEN } from "../config.js";

export const agentRouter = new Hono();

/**
 * The agent API is closed unless explicitly opened:
 * - a token is configured (Bearer required), or
 * - AGENT_API_ALLOW_PUBLIC=true (deliberate opt-in for a public endpoint).
 * A missing token no longer means "everyone is welcome".
 */
function isAuthorized(header: string | undefined): boolean {
  if (AGENT_API_TOKEN) {
    return header === `Bearer ${AGENT_API_TOKEN}`;
  }

  return AGENT_API_ALLOW_PUBLIC;
}

function readLocale(value: unknown): AgentDiagramLocale | undefined {
  return value === "ru" || value === "en" ? value : undefined;
}

function readDirection(value: unknown): AgentDiagramDirection | undefined {
  return value === "TB" || value === "LR" ? value : undefined;
}

const COMPLEXITY_KEYS = [
  "nodes",
  "edges",
  "lifelines",
  "entities",
  "lanes",
  "depth",
  "steps",
] as const;

function readComplexity(value: unknown): DiagramComplexityCounts | undefined {
  if (!value || typeof value !== "object") {
    return undefined;
  }

  const counts: DiagramComplexityCounts = {};
  let seen = false;
  for (const key of COMPLEXITY_KEYS) {
    const raw = (value as Record<string, unknown>)[key];
    if (typeof raw === "number" && Number.isFinite(raw) && raw >= 0) {
      counts[key] = Math.round(raw);
      seen = true;
    }
  }

  return seen ? counts : undefined;
}

agentRouter.use("*", async (context, next) => {
  if (!isAuthorized(context.req.header("Authorization"))) {
    return context.json({ error: "unauthorized" }, 401);
  }

  await next();
});

agentRouter.get("/formats", (context) => {
  return context.json({ formats: listDiagramFormats() });
});

agentRouter.post("/diagrams/plan", async (context) => {
  const body = await context.req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return context.json({ error: "invalid_json" }, 400);
  }

  const request = "request" in body && typeof body.request === "string"
    ? body.request
    : "";
  const source = "source" in body && typeof body.source === "string"
    ? body.source
    : undefined;
  const format = "format" in body && typeof body.format === "string"
    ? body.format
    : undefined;
  const diagramType =
    "diagramType" in body && typeof body.diagramType === "string"
      ? body.diagramType
      : undefined;

  if (format && !isAgentDiagramLanguage(format)) {
    return context.json({ error: "unknown_format" }, 400);
  }

  if (diagramType && !isAgentDiagramType(diagramType)) {
    return context.json({ error: "unknown_diagram_type" }, 400);
  }

  const pattern = "pattern" in body && typeof body.pattern === "string"
    ? body.pattern
    : undefined;
  const complexity = readComplexity("complexity" in body ? body.complexity : undefined);
  const size = readHandle(body, "size");
  const detail = readHandle(body, "detail");
  const audience = readHandle(body, "audience");

  return context.json(
    planDiagram({
      request,
      format,
      diagramType,
      pattern,
      complexity,
      size,
      detail,
      audience,
    }),
  );
});

agentRouter.post("/diagrams/scaffold", async (context) => {
  const body = await context.req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return context.json({ error: "invalid_json" }, 400);
  }

  const request = "request" in body && typeof body.request === "string"
    ? body.request
    : "";
  const source = "source" in body && typeof body.source === "string"
    ? body.source
    : undefined;
  const format = "format" in body && typeof body.format === "string"
    ? body.format
    : undefined;
  const diagramType =
    "diagramType" in body && typeof body.diagramType === "string"
      ? body.diagramType
      : undefined;
  const count = "count" in body && typeof body.count === "number"
    ? body.count
    : undefined;

  if (format && !isAgentDiagramLanguage(format)) {
    return context.json({ error: "unknown_format" }, 400);
  }

  if (diagramType && !isAgentDiagramType(diagramType)) {
    return context.json({ error: "unknown_diagram_type" }, 400);
  }

  const result = generateDiagramScaffold({
    request,
    source,
    format,
    diagramType,
    locale: readLocale("locale" in body ? body.locale : undefined),
    direction: readDirection("direction" in body ? body.direction : undefined),
    count,
    size: readHandle(body, "size"),
    detail: readHandle(body, "detail"),
    audience: readHandle(body, "audience"),
  });

  return context.json({
    ...result.plan,
    source: result.scaffold.source,
    fileName: result.scaffold.fileName,
    warnings: result.scaffold.warnings,
    fidelity: result.scaffold.fidelity,
  });
});

function readHandle(body: Record<string, unknown>, key: string): string | undefined {
  const value = body[key];
  return typeof value === "string" ? value : undefined;
}
