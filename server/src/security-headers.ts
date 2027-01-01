import type { MiddlewareHandler } from "hono";

/**
 * HTTP security headers for the library API.
 *
 * The API serves JSON only, so the policy can be strict: no scripts, no framing,
 * no referrer leakage. Site files served from STATIC_DIR set their own, wider
 * Content-Security-Policy and Permissions-Policy (see page-security.ts), and
 * this middleware keeps them.
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  "img-src 'self' data: blob:",
  "style-src 'self' 'unsafe-inline'",
  "connect-src 'self'",
  "font-src 'self' data:",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");

export function securityHeaders(): MiddlewareHandler {
  return async (context, next) => {
    await next();

    const headers = context.res.headers;
    if (!headers.has("Content-Security-Policy")) {
      headers.set("Content-Security-Policy", CONTENT_SECURITY_POLICY);
    }
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("X-Frame-Options", "DENY");
    headers.set("Referrer-Policy", "no-referrer");
    if (!headers.has("Permissions-Policy")) {
      headers.set(
        "Permissions-Policy",
        "camera=(), microphone=(), geolocation=(), payment=()",
      );
    }
    headers.set("Cross-Origin-Opener-Policy", "same-origin");
    headers.set("Cross-Origin-Resource-Policy", "same-site");
    headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  };
}
