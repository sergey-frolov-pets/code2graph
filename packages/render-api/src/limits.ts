/** Maximum accepted request URL length (bytes) for the render endpoint. */
export const MAX_URL_LENGTH = 8_192;

/** Query parameter carrying the auth token. */
export const TOKEN_QUERY_PARAM = "token";

/** Environment variable holding comma-separated valid tokens. */
export const RENDER_API_TOKENS_ENV = "RENDER_API_TOKENS";

/** Supported output extensions mapped to image formats. */
export const EXTENSION_FORMATS = {
  svg: "svg",
  png: "png",
} as const;

export type OutputExtension = keyof typeof EXTENSION_FORMATS;

/** Same language set as the MCP tool (AGENT_DIAGRAM_LANGUAGES). */
export const SUPPORTED_LANGUAGES = [
  "plantuml",
  "mermaid",
  "graphml",
  "wiremark",
  "d2",
  "structurizr",
] as const;

export type RenderLanguage = (typeof SUPPORTED_LANGUAGES)[number];
