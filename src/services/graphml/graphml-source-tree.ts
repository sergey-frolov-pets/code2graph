/**
 * Дерево тегов GraphML с позициями в исходном тексте.
 * Нужно, чтобы менять отдельные числа и не пересобирать весь файл:
 * отступы, комментарии и порядок атрибутов остаются авторскими.
 * Правильность XML проверяет `parseGraphml`, здесь она уже подразумевается.
 */
export interface SourceAttribute {
  value: string;
  valueStart: number;
  valueEnd: number;
}

export interface SourceElement {
  name: string;
  attributes: Map<string, SourceAttribute>;
  children: SourceElement[];
  /** Начало открывающего тега. */
  start: number;
  /** Позиция сразу после открывающего тега. */
  openEnd: number;
  /** Начало закрывающего тега; у `<node/>` совпадает с `openEnd`. */
  closeStart: number;
  /** Позиция сразу после элемента. */
  end: number;
  selfClosing: boolean;
}

export interface SourceEdit {
  start: number;
  end: number;
  text: string;
}

const ATTRIBUTE_PATTERN = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const TAG_NAME_PATTERN = /^<([^\s/>]+)/;

function localName(tagName: string): string {
  return tagName.slice(tagName.indexOf(":") + 1);
}

function skipPast(source: string, marker: string, from: number): number {
  const index = source.indexOf(marker, from);
  return index < 0 ? source.length : index + marker.length;
}

/** Конец конструкции на `<`, в которой `>` внутри кавычек и `[...]` не считается. */
function tagEnd(source: string, from: number): number {
  let quote = "";
  let brackets = 0;
  for (let index = from; index < source.length; index += 1) {
    const char = source[index];
    if (quote) {
      if (char === quote) {
        quote = "";
      }
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === "[") {
      brackets += 1;
    } else if (char === "]") {
      brackets -= 1;
    } else if (char === ">" && brackets <= 0) {
      return index + 1;
    }
  }
  return source.length;
}

function readAttributes(source: string, start: number, end: number): Map<string, SourceAttribute> {
  const attributes = new Map<string, SourceAttribute>();
  const tag = source.slice(start, end);
  for (const match of tag.matchAll(ATTRIBUTE_PATTERN)) {
    const raw = match[2] ?? match[3] ?? "";
    const valueEnd = start + match.index + match[0].length - 1;
    attributes.set(match[1] ?? "", {
      value: decodeXmlText(raw),
      valueStart: valueEnd - raw.length,
      valueEnd,
    });
  }
  return attributes;
}

export function readSourceTree(source: string): SourceElement | undefined {
  let root: SourceElement | undefined;
  const stack: SourceElement[] = [];
  let index = source.indexOf("<");

  while (index >= 0 && index < source.length) {
    let next: number;
    if (source.startsWith("<!--", index)) {
      next = skipPast(source, "-->", index + 4);
    } else if (source.startsWith("<![CDATA[", index)) {
      next = skipPast(source, "]]>", index);
    } else if (source.startsWith("<?", index)) {
      next = skipPast(source, "?>", index);
    } else if (source.startsWith("<!", index)) {
      next = tagEnd(source, index);
    } else if (source.startsWith("</", index)) {
      next = tagEnd(source, index);
      const element = stack.pop();
      if (element) {
        element.closeStart = index;
        element.end = next;
      }
    } else {
      next = tagEnd(source, index);
      const selfClosing = source[next - 2] === "/";
      const element: SourceElement = {
        name: localName(TAG_NAME_PATTERN.exec(source.slice(index, next))?.[1] ?? ""),
        attributes: readAttributes(source, index, next),
        children: [],
        start: index,
        openEnd: next,
        closeStart: next,
        end: next,
        selfClosing,
      };
      stack[stack.length - 1]?.children.push(element);
      root ??= element;
      if (!selfClosing) {
        stack.push(element);
      }
    }
    index = source.indexOf("<", next);
  }

  return root;
}

export function childrenNamed(element: SourceElement, name: string): SourceElement[] {
  return element.children.filter((child) => child.name === name);
}

export function descendantsNamed(element: SourceElement, name: string): SourceElement[] {
  return element.children.flatMap((child) => [
    ...(child.name === name ? [child] : []),
    ...descendantsNamed(child, name),
  ]);
}

/** Собственный текст элемента: сущности раскрыты, CDATA развёрнута, теги убраны. */
export function elementText(source: string, element: SourceElement): string {
  let text = "";
  let cursor = element.openEnd;
  for (const child of element.children) {
    text += source.slice(cursor, child.start);
    cursor = child.end;
  }
  text += source.slice(cursor, element.closeStart);
  return text
    .split(/(<!\[CDATA\[[\s\S]*?\]\]>)/)
    .map((part) =>
      part.startsWith("<![CDATA[")
        ? part.slice("<![CDATA[".length, -"]]>".length)
        : decodeXmlText(part.replace(/<!--[\s\S]*?-->/g, "")),
    )
    .join("")
    .trim();
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

export function decodeXmlText(value: string): string {
  return value.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (entity: string, body: string) => {
    if (body.startsWith("#")) {
      const code = /^#x/i.test(body)
        ? Number.parseInt(body.slice(2), 16)
        : Number.parseInt(body.slice(1), 10);
      return code <= 0x10ffff ? String.fromCodePoint(code) : entity;
    }
    return NAMED_ENTITIES[body] ?? entity;
  });
}

export function applySourceEdits(source: string, edits: SourceEdit[]): string {
  let result = "";
  let cursor = 0;
  for (const edit of [...edits].sort((left, right) => left.start - right.start)) {
    result += source.slice(cursor, edit.start) + edit.text;
    cursor = edit.end;
  }
  return result + source.slice(cursor);
}
