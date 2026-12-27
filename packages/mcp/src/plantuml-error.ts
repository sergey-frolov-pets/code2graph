const TEXT_NODE = /<text\b([^>]*)>([^<]*)<\/text>/g;
const ERROR_LOCATION = /^\s*\[From .*\(line (\d+)\)\s*\]\s*$/;
const ERROR_FILL = /\bfill="(?:#FF0000|red)"/i;
const BANNER = /^PlantUML version /;

function decodeXml(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#160;|\u00a0/g, " ")
    .replace(/&amp;/g, "&");
}

/**
 * PlantUML does not throw on a bad source: it draws the error as an SVG.
 * Returns the message from such a picture, or null for a real diagram.
 */
export function readPlantUmlError(svg: string): string | null {
  const texts = [...svg.matchAll(TEXT_NODE)].map((match) => ({
    attrs: match[1],
    text: decodeXml(match[2]),
  }));
  if (!texts.some(({ text }) => BANNER.test(text))) return null;
  const location = texts.map(({ text }) => ERROR_LOCATION.exec(text)).find(Boolean);
  if (!location) return null;

  const reason = texts
    .filter(({ attrs }) => ERROR_FILL.test(attrs))
    .map(({ text }) => text.trim())
    .filter(Boolean)
    .join(" ");
  return `line ${location[1]}: ${reason || "syntax error"}`;
}
