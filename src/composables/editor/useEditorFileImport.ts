import { computed, ref, type Ref } from "vue";
import { reportOpen, trackDiagramOpen } from "@/analytics";
import { detectDiagramFormatFromSource } from "@/utils/diagram-format";
import type { SampleSelection } from "@/constants/sample-diagrams";
import {
  loadSampleLibrary,
  sampleLibrary,
  type SampleLibrary,
} from "@/languages/sample-library";
import {
  detectFormatFromFileName,
  getDiagramFormatDefinition,
  type DiagramFormat,
} from "@/constants/diagram-formats";
import { useAppDialog } from "@/composables/useAppDialog";
import { useLocale } from "@/composables/useLocale";
import { isLocaleKey, type LocaleKey } from "@/locales/types";
import { resolveLocalizedErrorMessage } from "@/utils/localized-app-error";
import { loadDiagramFromFile, resolveDiagramFileName } from "@/utils/diagram-files";

export function useEditorFileImport(options: {
  source: Ref<string>;
  diagramFormat: Ref<DiagramFormat>;
  resetFolds: () => void;
  onFileLoaded: (payload: {
    content: string;
    fileName: string;
    format: DiagramFormat;
  }) => void;
  onImportError: (message: string) => void;
  onCleared: () => void;
}) {
  const { source, diagramFormat, resetFolds, onFileLoaded, onImportError, onCleared } =
    options;

  const { confirm } = useAppDialog();
  const { t, locale } = useLocale();

  const fileInputRef = ref<HTMLInputElement | null>(null);
  const isDragOver = ref(false);

  const canClear = computed(() => Boolean(source.value.trim()));

  function openFilePicker(): void {
    fileInputRef.value?.click();
  }

  async function importFile(file: File): Promise<void> {
    try {
      const loaded = await loadDiagramFromFile(file);
      const detected =
        detectDiagramFormatFromSource(loaded.content) ??
        detectFormatFromFileName(file.name);
      if (detected) {
        trackDiagramOpen(detected, loaded.content);
      } else {
        reportOpen("unknown");
      }
      resetFolds();
      source.value = loaded.content;
      diagramFormat.value = loaded.format;
      onFileLoaded(loaded);
    } catch (importError) {
      onImportError(
        resolveLocalizedErrorMessage(importError, t, "file.openFailed"),
      );
    }
  }

  async function handleSelectedFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";

    if (!file) {
      return;
    }

    await importFile(file);
  }

  function onDragOver(event: DragEvent): void {
    event.preventDefault();
    isDragOver.value = true;
  }

  function onDragLeave(): void {
    isDragOver.value = false;
  }

  async function onDrop(event: DragEvent): Promise<void> {
    event.preventDefault();
    isDragOver.value = false;

    const file = event.dataTransfer?.files?.[0];
    if (!file) {
      return;
    }

    await importFile(file);
  }

  function sampleTitleKey(selection: SampleSelection): LocaleKey {
    const key = `samples.${selection.format}.${selection.id}`;
    return isLocaleKey(key) ? key : "editor.samples";
  }

  let librarySerial = 0;

  /** Пока примеры не загружены, ждём их. Новый выбор отменяет прежний. */
  function withSampleLibrary(action: (library: SampleLibrary) => void): void {
    const serial = ++librarySerial;
    if (sampleLibrary.value) {
      action(sampleLibrary.value);
      return;
    }
    loadSampleLibrary()
      .then((library) => {
        if (serial === librarySerial) {
          action(library);
        }
      })
      .catch(() => onImportError(t("file.openFailed")));
  }

  function changeFormat(format: DiagramFormat): void {
    if (format === diagramFormat.value) {
      return;
    }
    withSampleLibrary((library) => applyFormat(format, library));
  }

  function applyFormat(format: DiagramFormat, library: SampleLibrary): void {

    const shouldReplace =
      !source.value.trim() ||
      library.isSampleDiagramSource(source.value) ||
      library.isDefaultSource(source.value);
    const catalog = library.getSampleCatalog(format);
    const firstSampleId = catalog?.ids[0];

    if (shouldReplace && catalog && firstSampleId) {
      applySample({ format, id: firstSampleId }, library);
      return;
    }

    if (shouldReplace) {
      resetFolds();
      source.value = "";
      diagramFormat.value = format;
      onFileLoaded({
        content: "",
        fileName: getDiagramFormatDefinition(format).defaultFileName,
        format,
      });
      return;
    }

    diagramFormat.value = format;
  }

  function loadSample(selection: SampleSelection): void {
    withSampleLibrary((library) => applySample(selection, library));
  }

  function applySample(selection: SampleSelection, library: SampleLibrary): void {
    const sample = library.getSampleSource(selection, locale.value);
    const labelKey = sampleTitleKey(selection);

    resetFolds();
    source.value = sample;
    diagramFormat.value = selection.format;
    onFileLoaded({
      content: sample,
      fileName: resolveDiagramFileName(
        library.getDefaultFileNameForSample(selection, t(labelKey)),
        selection.format,
      ),
      format: selection.format,
    });
  }

  function clearEditor(): void {
    source.value = "";
    diagramFormat.value = "plantuml";
    resetFolds();
    onCleared();
  }

  async function requestClear(): Promise<void> {
    if (!canClear.value) {
      return;
    }

    const library = await loadSampleLibrary().catch(() => null);
    if (library?.isSampleDiagramSource(source.value)) {
      clearEditor();
      return;
    }

    const confirmed = await confirm({
      title: t("editor.clearTitle"),
      message: t("editor.clearMessage"),
      confirmLabel: t("editor.clear"),
      variant: "danger",
    });

    if (confirmed) {
      clearEditor();
    }
  }

  return {
    fileInputRef,
    isDragOver,
    canClear,
    openFilePicker,
    handleSelectedFile,
    onDragOver,
    onDragLeave,
    onDrop,
    loadSample,
    changeFormat,
    requestClear,
  };
}
