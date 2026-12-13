import { timingSafeEqual } from "node:crypto";
import { RENDER_API_TOKENS_ENV } from "./limits.js";

/**
 * Constant-time token check against a comma-separated allow-list from env.
 * Empty allow-list disables the endpoint entirely (401 for everyone).
 */
export function createTokenChecker(env: NodeJS.ProcessEnv = process.env) {
  const tokens = (env[RENDER_API_TOKENS_ENV] ?? "")
    .split(",")
    .map((token) => token.trim())
    .filter(Boolean);

  return function isValidToken(provided: string | undefined): boolean {
    if (!provided || tokens.length === 0) {
      return false;
    }
    const providedBytes = Buffer.from(provided, "utf8");
    return tokens.some((token) => {
      const tokenBytes = Buffer.from(token, "utf8");
      return (
        tokenBytes.length === providedBytes.length &&
        timingSafeEqual(tokenBytes, providedBytes)
      );
    });
  };
}
