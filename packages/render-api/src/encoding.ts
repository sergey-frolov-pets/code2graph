import { deflateRawSync, inflateRawSync } from "node:zlib";

/**
 * URL-path encoding of diagram source: raw deflate + base64url, no padding.
 * Same idea as mermaid-ink pako encoding, but self-contained so an agent
 * can build it with any zlib implementation.
 */
export function encodeSourcePath(source: string): string {
  return (
    deflateRawSync(Buffer.from(source, "utf8"), { level: 9 })
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "")
  );
}

export function decodeSourcePath(encoded: string): string {
  const pad = encoded.length % 4 === 0 ? "" : "=".repeat(4 - (encoded.length % 4));
  const compressed = Buffer.from(
    encoded.replace(/-/g, "+").replace(/_/g, "/") + pad,
    "base64",
  );
  return Buffer.from(inflateRawSync(compressed)).toString("utf8");
}
