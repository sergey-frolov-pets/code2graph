/** How long a local render may take before it is aborted. */
export const RENDER_TIMEOUT_MS = 20_000;

/** Reject rendered payloads larger than this so a tool result stays usable. */
export const MAX_RENDER_BYTES = 4_000_000;

/** PNG previews are drawn at up to this scale, within the two limits below. */
export const MAX_PREVIEW_SCALE = 2;

export const MAX_PREVIEW_PIXELS = 4_000_000;

/** Longer sides are refused by image consumers and by the browser itself. */
export const MAX_PREVIEW_SIDE_PX = 8_000;

export const PREVIEW_BACKGROUND = "#ffffff";

export const PNG_MIME_TYPE = "image/png";

export const SVG_MIME_TYPE = "image/svg+xml";

export const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47] as const;

/** Truncate renderer error bodies before they reach the tool result. */
export const ERROR_BODY_LIMIT = 200;
