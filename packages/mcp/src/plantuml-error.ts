/**
 * PlantUML сообщает об ошибке в исходнике обычным SVG с текстом ошибки.
 * Здесь такой SVG отличается от диаграммы по разметке служебной страницы,
 * а не по словам: подпись «Syntax Error» в самой диаграмме ошибкой не считается.
 */

const TEXT_ELEMENT_RE = /<text\b([^>]*)>([^<]*)<\/text>/g;
const ERROR_PAGE_LOCATION_RE = /^\[From .*\(line \d+\)\s*\]$/;
const ERROR_PAGE_SOURCE_FILL_RE = /fill="#33FF02"/i;
const ERROR_PAGE_MESSAGE_FILL_RE = /fill="#FF0000"/i;
const DATA_ERROR_RE = /^Your data does not sound like .+ data$/;
const CRASH_RE = /^PlantUML\b.*\bhas crashed/;
const HELP_PAGE_MARKERS = ["Possible causes:", "Suggested actions:"];

interface SvgText {
  attributes: string;
  text: string;
}

const XML_ENTITIES: Record<string, string> = {
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&apos;": "'",
  "&amp;": "&",
};

function decodeText(value: string): string {
  return value
    .replace(/&(?:#160|#xA0|nbsp);/gi, " ")
    .replace(/&(?:lt|gt|quot|apos|amp);/g, (entity) => XML_ENTITIES[entity])
    .replace(/\u00a0/g, " ")
    .trim();
}

function svgTexts(svg: string): SvgText[] {
  return Array.from(svg.matchAll(TEXT_ELEMENT_RE), (match) => ({
    attributes: match[1],
    text: decodeText(match[2]),
  })).filter((item) => item.text);
}

/** Номер строки в исходнике пользователя: после include нумерация движка сдвинута. */
function sourceLineNumber(source: string, failedLine: string): number | null {
  const matches = source
    .split(/\r\n|\r|\n/)
    .flatMap((line, index) => (line.trim() === failedLine ? [index + 1] : []));
  return matches.length === 1 ? matches[0] : null;
}

/** Текст ошибки, если SVG это страница ошибки PlantUML, иначе null. */
export function findPlantUmlError(svg: string, source: string): string | null {
  const texts = svgTexts(svg);

  const isSourcePage =
    texts.some((item) => ERROR_PAGE_LOCATION_RE.test(item.text)) &&
    texts.some((item) => ERROR_PAGE_SOURCE_FILL_RE.test(item.attributes));
  if (isSourcePage) {
    const message = texts
      .filter((item) => ERROR_PAGE_MESSAGE_FILL_RE.test(item.attributes))
      .map((item) => item.text)
      .join(" ");
    const failedLine = texts
      .filter((item) => ERROR_PAGE_SOURCE_FILL_RE.test(item.attributes))
      .at(-1)?.text;
    if (!failedLine) return message || "PlantUML error";
    const line = sourceLineNumber(source, failedLine);
    const place = line === null ? "at" : `at line ${line}:`;
    return `${message || "PlantUML error"} ${place} ${failedLine}`;
  }

  if (texts.length === 1 && DATA_ERROR_RE.test(texts[0].text)) {
    return texts[0].text;
  }

  const crash = texts.find((item) => CRASH_RE.test(item.text));
  if (crash) return crash.text;

  if (HELP_PAGE_MARKERS.every((marker) => texts.some((item) => item.text === marker))) {
    const end = texts.findIndex((item) => item.text === HELP_PAGE_MARKERS[0]);
    return texts.slice(0, end).map((item) => item.text).join(" ") || "PlantUML error";
  }

  return null;
}
