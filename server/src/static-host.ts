import path from "node:path";
import type { Hono } from "hono";
import {
  DEPLOYMENT_API_BASE_URL,
  PUBLIC_ORIGIN,
  STATIC_DIR,
} from "./config.js";
import { filePolicy, PAGE_PERMISSIONS_POLICY } from "./page-security.js";
import {
  etagMatches,
  isCompressible,
  pickEncoding,
  readCompressed,
  readFileVersion,
  readRaw,
} from "./static-files.js";

export function deploymentDocument(): {
  apiBaseUrl: string;
  publicOrigin: string;
} {
  return {
    apiBaseUrl: DEPLOYMENT_API_BASE_URL,
    publicOrigin: PUBLIC_ORIGIN,
  };
}

export function cacheControl(filePath: string): string {
  const base = path.basename(filePath);
  // Оболочка, воркер и маркер релиза должны перепроверяться. Иначе браузер
  // час отдаёт старый sw.js и index.html, а приложение «не обновляет версию».
  // no-cache оставляет 304, поэтому совпавший релиз не качается целиком.
  if (
    base === "index.html" ||
    base === "404.html" ||
    base === "sw.js" ||
    base === "release.json" ||
    base === "deployment.json"
  ) {
    return "no-cache";
  }
  // Хеш в имени чанка и vendor/* можно кэшировать надолго.
  if (
    filePath.includes(`${path.sep}assets${path.sep}`) ||
    filePath.includes(`${path.sep}vendor${path.sep}`)
  ) {
    return "public, max-age=31536000, immutable";
  }
  return "public, max-age=3600";
}

function contentType(filePath: string): string {
  if (filePath.endsWith(".html")) return "text/html; charset=utf-8";
  if (filePath.endsWith(".js")) return "text/javascript; charset=utf-8";
  if (filePath.endsWith(".css")) return "text/css; charset=utf-8";
  if (filePath.endsWith(".json")) return "application/json; charset=utf-8";
  if (filePath.endsWith(".svg")) return "image/svg+xml";
  if (filePath.endsWith(".png")) return "image/png";
  if (filePath.endsWith(".webmanifest")) return "application/manifest+json";
  if (filePath.endsWith(".woff2")) return "font/woff2";
  return "application/octet-stream";
}

export function registerStaticHost(
  app: Hono,
  staticDir: string = STATIC_DIR,
): void {
  app.get("/deployment.json", (context) => context.json(deploymentDocument()));

  if (!staticDir) {
    return;
  }

  const root = path.resolve(staticDir);
  app.get("*", async (context) => {
    const requestPath = context.req.path;
    if (requestPath.startsWith("/api/") || requestPath === "/api") {
      return context.notFound();
    }

    const relative = decodeURIComponent(requestPath).replace(/^\/+/, "");
    const candidate = path.resolve(root, relative);
    const rootPrefix = root.endsWith(path.sep) ? root : `${root}${path.sep}`;
    if (candidate !== root && !candidate.startsWith(rootPrefix)) {
      return context.text("Bad path", 400);
    }

    let filePath = candidate;
    let version = await readFileVersion(filePath);
    if (!version) {
      filePath = path.join(root, "index.html");
      version = await readFileVersion(filePath);
    }
    if (!version) {
      return context.notFound();
    }

    const type = contentType(filePath);
    const compressible = isCompressible(type, version.size);
    context.header("Cache-Control", cacheControl(filePath));
    context.header("ETag", version.etag);
    context.header("Content-Security-Policy", await filePolicy(filePath, version));
    context.header("Permissions-Policy", PAGE_PERMISSIONS_POLICY);
    if (compressible) {
      context.header("Vary", "Accept-Encoding", { append: true });
    }
    if (etagMatches(context.req.header("If-None-Match"), version.etag)) {
      return context.body(null, 304);
    }

    context.header("Content-Type", type);
    const encoding = compressible
      ? pickEncoding(context.req.header("Accept-Encoding"))
      : null;
    if (!encoding) {
      return context.body(await readRaw(filePath));
    }
    context.header("Content-Encoding", encoding);
    return context.body(await readCompressed(filePath, version, encoding));
  });
}
