import {
  SequenceEventRecorder,
  sequenceArrowHead,
} from "@/services/conversion/parse/sequence-events";
import type { DiagramFormat } from "@/constants/diagram-formats";
import { detectDiagramDirection } from "@/services/conversion/classify-diagram-kind";
import {
  createEmptyDiagramIR,
  type DiagramEntityAttribute,
  type DiagramGroup,
  type DiagramIR,
  type DiagramNote,
  type DiagramSequenceBlock,
  uniqueDiagramId,
} from "@/services/conversion/diagram-ir";
import { unquote } from "@/services/conversion/parse/parse-mermaid-structural";

export function parseStateMermaid(
  source: string,
  format: DiagramFormat,
): DiagramIR {
  const ir = createEmptyDiagramIR("state");
  ir.direction = detectDiagramDirection(source, format);
  ir.metadata = { sourceFormat: format };
  const usedIds = new Set<string>();
  const idByAlias = new Map<string, string>();
  const groups: DiagramGroup[] = [];
  const groupStack: string[] = [];
  const notes: DiagramNote[] = [];
  let inNoteTarget: string | undefined;
  let inNoteLines: string[] = [];
  let inNote = false;

  function ensureState(
    rawRef: string,
    explicitLabel?: string,
    groupId?: string,
  ): string {
    const clean = unquote(rawRef);
    if (!clean || clean === "[*]") {
      return "";
    }
    const existing = idByAlias.get(clean);
    if (existing) {
      const node = ir.nodes.find((entry) => entry.id === existing);
      if (node) {
        if (explicitLabel && node.label === node.id) {
          node.label = explicitLabel;
        }
        if (groupId && !node.groupId) {
          node.groupId = groupId;
        }
      }
      return existing;
    }

    const id = uniqueDiagramId(clean, usedIds);
    idByAlias.set(clean, id);
    idByAlias.set(id, id);
    ir.nodes.push({
      id,
      label: explicitLabel || clean,
      groupId,
      matchConfidence: 1,
    });
    return id;
  }

  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (
      !line ||
      line.startsWith("%%") ||
      /^stateDiagram(?:-v2)?\b/i.test(line) ||
      /^direction\s+/i.test(line)
    ) {
      continue;
    }

    if (inNote) {
      if (/^end\s+note\b/i.test(line)) {
        if (inNoteLines.length > 0) {
          notes.push({
            targetId: inNoteTarget,
            text: inNoteLines.join("\n"),
          });
        }
        inNote = false;
        inNoteTarget = undefined;
        inNoteLines = [];
      } else {
        inNoteLines.push(line);
      }
      continue;
    }

    const singleNoteMatch = line.match(
      /^note\s+(?:left|right|top|bottom)\s+of\s+([\p{L}\p{N}_"-]+)\s*:\s*(.+)$/iu,
    );
    if (singleNoteMatch) {
      notes.push({
        targetId: unquote(singleNoteMatch[1]),
        text: singleNoteMatch[2].trim(),
      });
      continue;
    }

    const multiNoteStart = line.match(
      /^note\s+(?:left|right|top|bottom)\s+of\s+([\p{L}\p{N}_"-]+)\s*$/iu,
    );
    if (multiNoteStart) {
      inNote = true;
      inNoteTarget = unquote(multiNoteStart[1]);
      inNoteLines = [];
      continue;
    }

    if (line === "}") {
      groupStack.pop();
      continue;
    }

    const currentGroup = groupStack[groupStack.length - 1];

    const compositeDecl = line.match(
      /^state\s+(?:"([^"]+)"\s+as\s+)?([\p{L}\p{N}_-]+)\s*\{$/iu,
    );
    if (compositeDecl) {
      const alias = compositeDecl[2].trim();
      const label = compositeDecl[1]?.trim() || alias;
      const grpId = uniqueDiagramId(alias, usedIds);
      groups.push({
        id: grpId,
        label,
        parentId: currentGroup,
        kind: "composite",
      });
      ensureState(alias, label, currentGroup);
      groupStack.push(grpId);
      continue;
    }

    const stateDecl = line.match(
      /^state\s+(?:"([^"]+)"\s+as\s+)?([\p{L}\p{N}_-]+)(?:\s*<<\s*([^>]+?)\s*>>)?$/iu,
    );
    if (stateDecl) {
      const alias = stateDecl[2].trim();
      const label = stateDecl[1]?.trim() || alias;
      const stereo = stateDecl[3]?.trim().toLowerCase();
      const id = ensureState(alias, label, currentGroup);
      idByAlias.set(label, id);
      if (stereo) {
        const node = ir.nodes.find((entry) => entry.id === id);
        if (node) {
          node.kind =
            stereo === "choice" || stereo === "fork" || stereo === "join"
              ? "decision"
              : node.kind;
          node.semantic = { ...node.semantic, stereotype: stereo };
        }
      }
      continue;
    }

    const transMatch = line.match(
      /^(\[\*\]|[\p{L}\p{N}_-]+)\s*-->\s*(\[\*\]|[\p{L}\p{N}_-]+)(?:\s*:\s*(.+))?$/u,
    );
    if (transMatch) {
      const fromRaw = transMatch[1].trim();
      const toRaw = transMatch[2].trim();
      const label = transMatch[3]?.trim();

      if (fromRaw === "[*]" && toRaw !== "[*]") {
        const toId = ensureState(toRaw, undefined, currentGroup);
        const node = ir.nodes.find((entry) => entry.id === toId);
        if (node) {
          node.semantic = { ...node.semantic, isInitial: true };
        }
        continue;
      }

      if (toRaw === "[*]" && fromRaw !== "[*]") {
        const fromId = ensureState(fromRaw, undefined, currentGroup);
        const node = ir.nodes.find((entry) => entry.id === fromId);
        if (node) {
          node.semantic = { ...node.semantic, isFinal: true };
        }
        continue;
      }

      if (fromRaw === "[*]" || toRaw === "[*]") {
        continue;
      }

      const sourceId = ensureState(fromRaw, undefined, currentGroup);
      const targetId = ensureState(toRaw, undefined, currentGroup);
      if (sourceId && targetId) {
        ir.edges.push({
          id: `e${ir.edges.length + 1}`,
          source: sourceId,
          target: targetId,
          label,
          matchConfidence: 1,
        });
      }
      continue;
    }

    const descMatch = line.match(/^([\p{L}\p{N}_-]+)\s*:\s*(.+)$/u);
    if (descMatch && descMatch[1] !== "stateDiagram" && descMatch[1] !== "stateDiagram-v2") {
      const stateId = ensureState(descMatch[1], undefined, currentGroup);
      const node = ir.nodes.find((entry) => entry.id === stateId);
      if (node) {
        const prev = (node.semantic?.descriptions as string[] | undefined) ?? [];
        node.semantic = {
          ...node.semantic,
          descriptions: [...prev, descMatch[2].trim()],
        };
      }
    }
  }

  const groupIds = new Set(groups.map((g) => g.id));
  const populatedGroups = groups.filter((grp) =>
    ir.nodes.some((n) => n.groupId === grp.id && n.id !== grp.id),
  );
  if (populatedGroups.length > 0) {
    ir.groups = populatedGroups;
    const populatedIds = new Set(populatedGroups.map((g) => g.id));
    for (const node of ir.nodes) {
      if (node.groupId && !populatedIds.has(node.groupId)) {
        node.groupId = undefined;
      }
    }
  } else {
    for (const node of ir.nodes) {
      if (node.groupId && groupIds.has(node.groupId)) {
        node.groupId = undefined;
      }
    }
  }

  if (notes.length > 0) {
    ir.extras = { ...ir.extras, notes };
  }

  return ir;
}

export function parseSequenceMermaid(
  source: string,
  format: DiagramFormat,
): DiagramIR {
  const ir = createEmptyDiagramIR("sequence");
  ir.metadata = { sourceFormat: format };
  const usedIds = new Set<string>();
  const idByAlias = new Map<string, string>();
  const sequenceBlocks: DiagramSequenceBlock[] = [];
  const notes: DiagramNote[] = [];
  const recorder = new SequenceEventRecorder();
  let numbered = false;

  function ensureParticipant(
    rawAlias: string,
    explicitLabel?: string,
    participantType = "participant",
  ): string {
    const cleanAlias = unquote(rawAlias);
    if (!cleanAlias) {
      return "";
    }
    const existing = idByAlias.get(cleanAlias);
    if (existing) {
      if (explicitLabel) {
        const node = ir.nodes.find((entry) => entry.id === existing);
        if (node && node.label === node.id) {
          node.label = explicitLabel;
        }
      }
      return existing;
    }

    const id = uniqueDiagramId(cleanAlias, usedIds);
    const label = explicitLabel || cleanAlias;
    idByAlias.set(cleanAlias, id);
    idByAlias.set(label, id);
    ir.nodes.push({
      id,
      label,
      kind: "actor",
      semantic: { participantType: participantType.toLowerCase() },
      matchConfidence: 1,
    });
    return id;
  }

  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("%%") || /^sequenceDiagram\b/i.test(line)) {
      continue;
    }

    if (/^title\s*:?\s*(.+)$/i.test(line)) {
      const m = line.match(/^title\s*:?\s*(.+)$/i);
      if (m) {
        ir.extras = { ...ir.extras, title: unquote(m[1]) };
      }
      continue;
    }

    if (/^autonumber\b/i.test(line)) {
      numbered = true;
      continue;
    }

    const isFrameLine = recorder.readFrame(line, ir.edges.length);
    const blockMatch = line.match(
      /^(alt|else|opt|loop|par)\b(?:\s+(.*))?$/i,
    );
    if (blockMatch) {
      sequenceBlocks.push({
        type: blockMatch[1].toLowerCase() as DiagramSequenceBlock["type"],
        label: blockMatch[2]?.trim(),
        afterEdgeIndex: ir.edges.length - 1,
      });
      continue;
    }
    if (isFrameLine) {
      continue;
    }

    const activation = line.match(/^(activate|deactivate)\s+([\p{L}\p{N}_-]+)$/iu);
    if (activation) {
      const id = ensureParticipant(activation[2]!);
      if (activation[1]!.toLowerCase() === "activate") {
        recorder.activate(id, ir.edges.length);
      } else {
        recorder.deactivate(id, ir.edges.length);
      }
      continue;
    }

    const noteMatch = line.match(
      /^note\s+(left\s+of|right\s+of|over)\s+([^:]+)\s*:\s*(.+)$/i,
    );
    if (noteMatch) {
      const targetRaw = noteMatch[2].split(",")[0]?.trim();
      const text = noteMatch[3].trim();
      notes.push({
        targetId: targetRaw ? unquote(targetRaw) : undefined,
        text,
      });
      sequenceBlocks.push({
        type: "note",
        label: text,
        afterEdgeIndex: ir.edges.length - 1,
      });
      recorder.note(
        text,
        noteMatch[2].split(",").flatMap((part) => idByAlias.get(unquote(part.trim())) ?? []),
        noteMatch[1].toLowerCase().split(/\s/)[0]!,
        ir.edges.length,
      );
      continue;
    }

    const declMatch = line.match(
      /^(?:create\s+)?(participant|actor|boundary|control|entity|database|collections|queue)\s+([\p{L}\p{N}_-]+)(?:\s+as\s+(.+))?$/iu,
    );
    if (declMatch) {
      const pType = declMatch[1];
      const alias = declMatch[2].trim();
      const label = declMatch[3] ? unquote(declMatch[3]) : alias;
      ensureParticipant(alias, label, pType);
      continue;
    }

    const msgMatch = line.match(
      /^([\p{L}\p{N}_-]+?)\s*(<<-->>|<<->>|-->>|->>|-->|->|--x|-x|--\)|-\))\s*([+-]?)\s*([\p{L}\p{N}_-]+)\s*:\s*(.+)$/u,
    );
    if (msgMatch) {
      const fromAlias = msgMatch[1].trim();
      const arrow = msgMatch[2];
      const toAlias = msgMatch[4].trim();
      const message = msgMatch[5].trim();

      const sourceId = ensureParticipant(fromAlias);
      const targetId = ensureParticipant(toAlias);
      if (!sourceId || !targetId) {
        continue;
      }

      ir.edges.push({
        id: `e${ir.edges.length + 1}`,
        source: sourceId,
        target: targetId,
        label: message,
        kind: "message",
        semantic: {
          dashed: arrow.includes("--"),
          // «->» и «-->» в Mermaid рисуются без наконечника.
          ...(/^--?>$/.test(arrow)
            ? { head: "none" }
            : sequenceArrowHead(arrow) !== "arrow" ? { head: sequenceArrowHead(arrow) } : {}),
          ...(arrow.startsWith("<<") ? { bidirectional: true } : {}),
        },
        matchConfidence: 1,
      });
      if (msgMatch[3] === "+") {
        recorder.activate(targetId, ir.edges.length);
      } else if (msgMatch[3] === "-") {
        recorder.deactivate(sourceId, ir.edges.length);
      }
    }
  }

  if (numbered) {
    ir.extras = { ...ir.extras, sequenceNumbered: true };
  }
  if (recorder.events.length > 0) {
    ir.extras = { ...ir.extras, sequenceEvents: recorder.events };
  }
  if (sequenceBlocks.length > 0 || notes.length > 0) {
    ir.extras = {
      ...ir.extras,
      sequenceBlocks: sequenceBlocks.length > 0 ? sequenceBlocks : undefined,
      notes: notes.length > 0 ? notes : undefined,
    };
  }

  return ir;
}

export function parseErMermaid(
  source: string,
  format: DiagramFormat,
): DiagramIR {
  const ir = createEmptyDiagramIR("er");
  ir.direction = detectDiagramDirection(source, format);
  ir.metadata = { sourceFormat: format };
  const usedIds = new Set<string>();
  const idByLabel = new Map<string, string>();
  const entityAttributes: Record<string, DiagramEntityAttribute[]> = {};

  function ensureEntity(rawLabel: string): string {
    const label = unquote(rawLabel);
    const existing = idByLabel.get(label);
    if (existing) {
      return existing;
    }

    const id = uniqueDiagramId(label, usedIds);
    ir.nodes.push({
      id,
      label,
      matchConfidence: 1,
    });
    idByLabel.set(label, id);
    idByLabel.set(id, id);
    entityAttributes[id] = entityAttributes[id] ?? [];
    return id;
  }

  let currentEntityId: string | null = null;

  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (
      !line ||
      line.startsWith("%%") ||
      /^erDiagram\b/i.test(line) ||
      /^direction\s+/i.test(line)
    ) {
      continue;
    }

    if (line === "}") {
      currentEntityId = null;
      continue;
    }

    const relMatch = line.match(
      /^([\p{L}\p{N}_"-]+)\s+([|o}{]+(?:--|\.\.)[|o}{]+)\s+([\p{L}\p{N}_"-]+)(?:\s*:\s*(.+))?$/u,
    );
    if (relMatch && !currentEntityId) {
      const from = ensureEntity(relMatch[1]);
      const cardinality = relMatch[2].trim();
      const to = ensureEntity(relMatch[3]);
      const label = relMatch[4] ? unquote(relMatch[4]) : undefined;
      ir.edges.push({
        id: `e${ir.edges.length + 1}`,
        source: from,
        target: to,
        label,
        kind: "relation",
        semantic: { cardinality },
        matchConfidence: 1,
      });
      continue;
    }

    const entityBlockMatch = line.match(/^([\p{L}\p{N}_"-]+)\s*\{$/u);
    if (entityBlockMatch) {
      const name = unquote(entityBlockMatch[1]);
      if (name.toLowerCase() !== "erdiagram") {
        currentEntityId = ensureEntity(name);
      }
      continue;
    }

    if (currentEntityId) {
      const attrMatch = line.match(
        /^([\p{L}\p{N}_-]+)\s+([\p{L}\p{N}_-]+)(?:\s+(PK|FK|UK))?(?:\s+"([^"]*)")?$/iu,
      );
      if (attrMatch) {
        const type = attrMatch[1].trim();
        const name = attrMatch[2].trim();
        const keyFlag = attrMatch[3]?.toUpperCase();
        const comment = attrMatch[4]?.trim();
        entityAttributes[currentEntityId] = entityAttributes[currentEntityId] ?? [];
        entityAttributes[currentEntityId].push({
          name,
          type,
          isPrimaryKey: keyFlag === "PK",
          isForeignKey: keyFlag === "FK",
          comment,
        });
      }
    }
  }

  ir.extras = { ...ir.extras, entityAttributes };
  return ir;
}

export function parseGanttMermaid(
  source: string,
  format: DiagramFormat,
): DiagramIR {
  const ir = createEmptyDiagramIR("gantt");
  ir.metadata = { sourceFormat: format };
  const usedIds = new Set<string>();
  let previousId: string | null = null;
  let currentSection: string | undefined;

  const GANT_STATUS_TAGS = new Set(["done", "active", "crit", "milestone"]);

  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (
      !line ||
      line.startsWith("%%") ||
      /^(?:gantt|dateFormat|axisFormat|excludes|todayMarker|tickInterval|weekday)\b/i.test(
        line,
      )
    ) {
      continue;
    }

    const titleMatch = line.match(/^title\s+(.+)$/i);
    if (titleMatch) {
      ir.extras = { ...ir.extras, title: unquote(titleMatch[1]) };
      continue;
    }

    const sectionMatch = line.match(/^section\s+(.+)$/i);
    if (sectionMatch) {
      currentSection = sectionMatch[1].trim();
      continue;
    }

    const taskMatch = line.match(/^([^:]+)\s*:\s*(.+)$/);
    if (!taskMatch) {
      continue;
    }

    const label = taskMatch[1].trim();
    const rawMeta = taskMatch[2]
      .split(",")
      .map((token) => token.trim())
      .filter(Boolean);

    let status: string | undefined;
    let isMilestone = false;
    const remaining: string[] = [];

    for (const token of rawMeta) {
      const lower = token.toLowerCase();
      if (GANT_STATUS_TAGS.has(lower)) {
        if (lower === "milestone") {
          isMilestone = true;
        } else {
          status = lower;
        }
      } else {
        remaining.push(token);
      }
    }

    let taskId: string | undefined;
    let afterIds: string[] = [];
    let startDate: string | undefined;
    let duration: string | undefined;

    for (const token of remaining) {
      const afterMatch = token.match(/^after\s+(.+)$/i);
      if (afterMatch) {
        afterIds = afterMatch[1].trim().split(/\s+/).filter(Boolean);
        continue;
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(token)) {
        startDate = token;
        continue;
      }
      if (/^\d+\s*[dwmyh]$/i.test(token)) {
        duration = token;
        continue;
      }
      if (!taskId && /^[\p{L}\p{N}_-]+$/u.test(token)) {
        taskId = token;
      }
    }

    const id = uniqueDiagramId(taskId || label, usedIds);
    ir.nodes.push({
      id,
      label,
      kind: "task",
      semantic: {
        section: currentSection,
        status,
        milestone: isMilestone || undefined,
        startDate,
        duration,
      },
      matchConfidence: 1,
    });

    if (afterIds.length > 0) {
      for (const depId of afterIds) {
        const depNode = ir.nodes.find((node) => node.id === depId);
        if (depNode && depNode.id !== id) {
          ir.edges.push({
            id: `e${ir.edges.length + 1}`,
            source: depNode.id,
            target: id,
            matchConfidence: 1,
          });
        }
      }
    } else if (previousId && previousId !== id) {
      ir.edges.push({
        id: `e${ir.edges.length + 1}`,
        source: previousId,
        target: id,
        matchConfidence: 1,
      });
    }

    previousId = id;
  }

  return ir;
}
