/** How long a local render may take before it is aborted. */
export const RENDER_TIMEOUT_MS = 20_000;

/** Reject rendered payloads larger than this so a tool result stays usable. */
export const MAX_RENDER_BYTES = 4_000_000;

/** Widest PNG preview. */
export const PREVIEW_WIDTH_PX = 1_200;

/** Small diagrams are enlarged at most this many times. */
export const PREVIEW_MAX_SCALE = 2;

/** Pixel budget of a preview: keeps tall diagrams fast and light. */
export const PREVIEW_MAX_PIXELS = 4_000_000;

/** Chromium cannot capture a screenshot taller than its texture limit. */
export const PREVIEW_MAX_SIDE_PX = 16_000;

export const PREVIEW_BACKGROUND = "#ffffff";

export const PNG_MIME_TYPE = "image/png";

export const SVG_MIME_TYPE = "image/svg+xml";

export const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47] as const;

/** Truncate renderer error bodies before they reach the tool result. */
export const ERROR_BODY_LIMIT = 200;
