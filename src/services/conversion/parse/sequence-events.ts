import type { DiagramSequenceEvent } from "@/services/conversion/diagram-ir";

const OPENERS = /^(alt|opt|loop|par2?|break|critical|group|rect|box)\b\s*(.*)$/i;
const SPLITTERS = /^(else|and|option|also)\b\s*(.*)$/i;
const END = /^end(?:\s+box)?$/i;

/**
 * Порядок событий диаграммы последовательности между сообщениями:
 * рамки с их концами, заметки, разделители и активации.
 */
export class SequenceEventRecorder {
  readonly events: DiagramSequenceEvent[] = [];
  private readonly open: boolean[] = [];

  /** Рамки и их ветви. Возвращает true, если строка была про рамку. */
  readFrame(line: string, at: number): boolean {
    const opener = OPENERS.exec(line);
    if (opener) {
      const kind = opener[1]!.toLowerCase();
      // rect и box только подкрашивают фон, но закрываются тем же end.
      const visible = kind !== "rect" && kind !== "box";
      this.open.push(visible);
      if (visible) {
        this.events.push({ type: "open", frame: kind.replace("par2", "par"), label: opener[2]?.trim(), at });
      }
      return true;
    }
    const splitter = SPLITTERS.exec(line);
    if (splitter && this.open.length > 0) {
      this.events.push({ type: "split", label: splitter[2]?.trim(), at });
      return true;
    }
    if (END.test(line)) {
      if (this.open.pop()) {
        this.events.push({ type: "close", at });
      }
      return true;
    }
    return false;
  }

  note(label: string, nodes: string[], side: string, at: number): void {
    this.events.push({ type: "note", label, nodes, side, at });
  }

  divider(label: string, at: number): void {
    this.events.push({ type: "divider", label, at });
  }

  activate(node: string, at: number): void {
    this.events.push({ type: "activate", nodes: [node], at });
  }

  deactivate(node: string, at: number): void {
    this.events.push({ type: "deactivate", nodes: [node], at });
  }
}

/** Вид наконечника по записи стрелки PlantUML или Mermaid. */
export function sequenceArrowHead(arrow: string): "arrow" | "open" | "cross" | "circle" | "none" {
  if (/x/i.test(arrow)) {
    return "cross";
  }
  if (/o/i.test(arrow)) {
    return "circle";
  }
  if (arrow.includes(")")) {
    return "open";
  }
  return "arrow";
}
