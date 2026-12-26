const TEXT_NODE = /<text\b([^>]*)>([^<]*)<\/text>/g;
const ERROR_LOCATION = /^\s*\[From .*\(line \d+\)\s*\]\s*$/;
const ERROR_FILL = /\bfill="(?:#FF0000|red)"/i;
const SOURCE_FILL = /\bfill="#33FF02"/i;
const BANNER = /^PlantUML version /;
/** The whole picture for a broken @startjson or @startyaml. */
const DATA_ERROR = /^Your data does not sound like .+ data$/;
/** The help page for a directive the engine does not have, such as @startdot. */
const HELP_PAGE_MARKERS = ["Possible causes:", "Suggested actions:"];

function decodeXml(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#160;|\u00a0/g, " ")
    .replace(/&amp;/g, "&");
}

/**
 * Line of the user's source. The engine counts lines after includes are
 * expanded, so its own number is far off for a C4 diagram.
 */
function findSourceLine(source: string, failed: string): number | null {
  const found = source
    .split(/\r\n|\r|\n/)
    .flatMap((line, index) => (line.trim() === failed ? [index + 1] : []));
  return found.length === 1 ? found[0] : null;
}

/**
 * PlantUML does not throw on a bad source: it draws the error as an SVG.
 * Returns the message from such a picture, or null for a real diagram.
 */
export function readPlantUmlError(svg: string, source: string): string | null {
  const texts = [...svg.matchAll(TEXT_NODE)].map((match) => ({
    attrs: match[1],
    text: decodeXml(match[2]).trim(),
  })).filter(({ text }) => text);
  if (texts.length === 1 && DATA_ERROR.test(texts[0].text)) return texts[0].text;
  if (HELP_PAGE_MARKERS.every((marker) => texts.some(({ text }) => text === marker))) {
    const end = texts.findIndex(({ text }) => text === HELP_PAGE_MARKERS[0]);
    return texts.slice(0, end).map(({ text }) => text).join(" ") || "unsupported directive";
  }
  if (!texts.some(({ text }) => BANNER.test(text))) return null;
  if (!texts.some(({ text }) => ERROR_LOCATION.test(text))) return null;

  const reason = texts
    .filter(({ attrs }) => ERROR_FILL.test(attrs))
    .map(({ text }) => text)
    .join(" ");
  // The page lists the source up to the line that failed.
  const failed = texts.filter(({ attrs }) => SOURCE_FILL.test(attrs)).at(-1)?.text ?? "";
  const line = findSourceLine(source, failed);
  return `${line === null ? "" : `line ${line}: `}${reason || "syntax error"}: ${failed}`;
}
