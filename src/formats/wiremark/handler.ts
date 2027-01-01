import { renderWiremarkHighlightedLine } from "@/utils/wiremark-highlight";
import type {
  CompletionItem,
  CompletionPrefixInfo,
} from "@/utils/completion-types";
import type { FormatHandler } from "../types";

const emptyCompletionPrefix = (column: number): CompletionPrefixInfo => ({
  prefix: "",
  replaceStart: column,
  mode: "word",
});

export const wiremarkFormatHandler: FormatHandler = {
  id: "wiremark",
  supportsSyntaxValidation: true,
  supportsOnlineRender: false,
  validate(source: string) {
    // Полный разбор делает validateSyntax: @wiremark/core грузится лениво.
    return { valid: Boolean(source.trim()), errors: [], errorLines: [] };
  },
  async validateSyntax(source) {
    const { validateWiremarkSyntax } = await import(
      "@/services/wiremark/syntax-validation"
    );
    return validateWiremarkSyntax(source);
  },
  highlightLine(line: string) {
    return renderWiremarkHighlightedLine(line);
  },
  extractCompletionPrefix(_line, column) {
    return emptyCompletionPrefix(column);
  },
  getCompletions(): CompletionItem[] {
    return [];
  },
  isEngineReady() {
    return true;
  },
  async bootEngine() {
    await import("@/services/wiremark/wiremark-engine");
  },
  async render(source, context) {
    const { renderWiremarkToSvg } = await import(
      "@/services/wiremark/wiremark-engine"
    );
    return renderWiremarkToSvg(source, { dark: context.diagramDarkMode });
  },
};
