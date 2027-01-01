import { createHash } from "node:crypto";
import { readRaw, type StaticFileVersion } from "./static-files.js";

/**
 * Политика для файлов сайта, который раздаёт сам сервер (STATIC_DIR, Docker).
 *
 * Политика API (`security-headers.ts`) запрещает любые скрипты, и страница с ней
 * не открывается. Здесь разрешено то, что сайту нужно для работы:
 * - свои скрипты, встроенные скрипты этой страницы (по хешу) и счётчик;
 * - `unsafe-eval`: на нём работают WebAssembly и движки диаграмм;
 * - воркеры из blob: так запускается D2;
 * - любые http(s) адреса для запросов и картинок: адреса серверов PlantUML,
 *   моделей, `!include` и иконок задаёт пользователь.
 */
const INLINE_SCRIPT = /<script(?![^>]*\ssrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi;
const COUNTER_ORIGIN = /var origin = "([^"]*)";[\s\S]*?dataset\.goatcounter/;

function inlineScriptHashes(html: string): string[] {
  // Браузер считает хеш после замены CRLF на LF.
  const normalized = html.replace(/\r\n?/g, "\n");
  return Array.from(normalized.matchAll(INLINE_SCRIPT), ([, code]) => {
    const digest = createHash("sha256").update(code, "utf8").digest("base64");
    return `'sha256-${digest}'`;
  });
}

/**
 * Адрес счётчика вшит в index.html при сборке (VITE_GOATCOUNTER_URL),
 * см. `analyticsSnippet` в scripts/lib/single-html-core.mjs.
 */
function counterOrigin(html: string): string[] {
  const configured = COUNTER_ORIGIN.exec(html)?.[1].trim();
  if (!configured) return [];
  try {
    const { origin, protocol } = new URL(configured);
    return protocol === "https:" || protocol === "http:" ? [origin] : [];
  } catch {
    return [];
  }
}

export function pageContentSecurityPolicy(html = ""): string {
  const scripts = [
    "'self'",
    "'unsafe-eval'",
    ...new Set(inlineScriptHashes(html)),
    ...counterOrigin(html),
  ];
  return [
    "default-src 'self'",
    `script-src ${scripts.join(" ")}`,
    "worker-src 'self' blob:",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: http: https:",
    "font-src 'self' data:",
    "connect-src 'self' data: blob: http: https:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join("; ");
}

/** Диктовка в чате требует микрофон. */
export const PAGE_PERMISSIONS_POLICY =
  "camera=(), microphone=(self), geolocation=(), payment=()";

const ASSET_POLICY = pageContentSecurityPolicy();
const policies = new Map<string, { etag: string; policy: string }>();

/** Хеши зависят от текста страницы, поэтому политика живёт до её изменения. */
export async function filePolicy(
  filePath: string,
  version: StaticFileVersion,
): Promise<string> {
  if (!filePath.endsWith(".html")) return ASSET_POLICY;
  const cached = policies.get(filePath);
  if (cached && cached.etag === version.etag) return cached.policy;
  const html = Buffer.from(await readRaw(filePath)).toString("utf8");
  const policy = pageContentSecurityPolicy(html);
  policies.set(filePath, { etag: version.etag, policy });
  return policy;
}
