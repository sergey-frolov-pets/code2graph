import {
  computed,
  inject,
  onMounted,
  onUnmounted,
  provide,
  ref,
  watch,
  type ComputedRef,
  type InjectionKey,
  type Ref,
} from "vue";
import { isLocaleKey, type TranslateFn } from "@/locales/types";
import { useAiSourceApply } from "@/composables/useAiSourceApply";
import { useAppDialog } from "@/composables/useAppDialog";
import { useAppModals } from "@/composables/useAppModals";
import { useDiagramDocument } from "@/composables/useDiagramDocument";
import { useDiagramExport } from "@/composables/useDiagramExport";
import { useDiagramLibrary } from "@/composables/useDiagramLibrary";
import { useDiagramRender } from "@/composables/useDiagramRender";
import { useEditorHistory } from "@/composables/useEditorHistory";
import { useEditorDocuments } from "@/composables/editor/useEditorDocuments";
import { useSessionChanges } from "@/composables/editor/useSessionChanges";
import {
  buildSessionProjection,
  sessionPreviewText,
} from "@/services/editor/session-changes";
import { useEditorSourceHistory } from "@/composables/useEditorSourceHistory";
import { useLlmKeysGuide } from "@/composables/useLlmKeysGuide";
import { useLocale } from "@/composables/useLocale";
import { usePersistedSettings } from "@/composables/usePersistedSettings";
import { useSyntaxValidation } from "@/composables/useSyntaxValidation";
import { getLibraryApiBaseUrl } from "@/config/library-api";
import { setDocumentFeatureSnapshot } from "@/composables/useFeatureGate";
import { SESSION_CHANGE_TRACKING_ENABLED } from "@/constants/editor-settings";
import type { EngineDownloadProgress } from "@/services/engine-download";
import type { DiagramFormat } from "@/constants/diagram-formats";
import { getDiagramFormatDefinition } from "@/constants/diagram-formats";
import { resolveDiagramFileName } from "@/utils/diagram-files";
import { PENDING_SHARE_STORAGE_KEY } from "@/constants/library-share";
import { PENDING_SUBSCRIPTION_STORAGE_KEY } from "@/constants/library-subscription";
import {
  createClipboardDiagramUi,
  type ClipboardDiagramUi,
} from "@/composables/useClipboardDiagram";
import {
  createDiagramDataLinkUi,
  type DiagramDataLinkUi,
} from "@/composables/useDiagramDataLink";
import {
  createLibraryServerLinkOpen,
  type LibraryServerLinkOpenUi,
} from "@/composables/library/useLibraryServerLinkOpen";
import {
  DATA_LINK_SOURCE_KEYWORD,
  DATA_LINK_SOURCE_UPDATED_EVENT,
} from "@/services/local-data-link/constants";
import { consumeLandingSample } from "@/services/landing-sample";
import { parseAppRoute } from "@/router";
import { scheduleEngineWarmup } from "@/pwa/engine-warmup";
import { loadSampleLibrary, releaseSampleLibrary } from "@/languages/sample-library";
import { upsertDataLinkMarker } from "@/services/local-data-link/source-marker";
import type { DataLinkMarkerUpdatedDetail } from "@/services/local-data-link/sync-diagram-source";

export interface AppShellContext {
  t: TranslateFn;
  source: Ref<string>;
  diagramFormat: Ref<DiagramFormat>;
  layout: Ref<import("@/constants").LayoutEngine>;
  renderMode: Ref<import("@/constants/render-settings").RenderMode>;
  uiDarkMode: Ref<boolean>;
  diagramDarkMode: Ref<boolean>;
  editorFontSize: Ref<import("@/constants/editor-settings").EditorFontSize>;
  editorFontFamilyId: Ref<import("@/constants/editor-settings").EditorFontFamilyId>;
  editorSyntaxHighlight: Ref<boolean>;
  editorAutocomplete: Ref<boolean>;
  editorSurfaceMode: Ref<import("@/constants/editor-settings").EditorSurfaceMode>;
  previewBackground: Ref<string>;
  /** Цвет текста диаграммы; пусто — подбирается под фон. */
  diagramTextColor: Ref<string>;
  diagramFontFamily: Ref<string>;
  diagramFontWeight: Ref<string>;
  diagramFontStyle: Ref<string>;
  editorFontFamily: ComputedRef<string>;
  svg: Ref<string>;
  error: Ref<string>;
  isRendering: Ref<boolean>;
  engineDownload: Ref<EngineDownloadProgress | null>;
  renderedOnlineSite: Ref<string>;
  isValidating: Ref<boolean>;
  syntaxResult: Ref<import("@/utils/plantuml-syntax").SyntaxCheckResult | null>;
  syntaxErrorLines: Ref<number[]>;
  loadedFileName: Ref<string>;
  linkedLibraryDiagramId: Ref<string | null>;
  activeMobilePanel: Ref<"editor" | "preview">;
  canSave: ComputedRef<boolean>;
  canExport: ComputedRef<boolean>;
  canUndo: ComputedRef<boolean>;
  canRedo: ComputedRef<boolean>;
  formatDefinition: ComputedRef<ReturnType<typeof getDiagramFormatDefinition>>;
  modals: ReturnType<typeof useAppModals>;
  llmKeysGuide: ReturnType<typeof useLlmKeysGuide>;
  applySourceUndo: () => void;
  applySourceRedo: () => void;
  onConvertApply: (payload: { source: string; format: DiagramFormat }) => void;
  onFileLoaded: (payload: {
    content: string;
    fileName: string;
    format?: DiagramFormat;
    diagramId?: string;
  }) => void;
  onEditorFileLoaded: (payload: {
    content: string;
    fileName: string;
    format: DiagramFormat;
  }) => void;
  openSaveToLibraryModal: () => void;
  onEditorClearedWithLink: () => void;
  onImportError: (message: string) => void;
  runSyntaxValidation: () => Promise<void>;
  applyAiPlantUml: (
    source: string,
    label: string,
    format?: DiagramFormat,
  ) => void;
  applyWizardDiagram: (
    source: string,
    label: string,
    format?: DiagramFormat,
  ) => void;
  applyWizardDiagramToNewTab: (
    source: string,
    label: string,
    format?: DiagramFormat,
  ) => void;
  openFrameDiagram: (payload: { label: string; source: string }) => void;
  editorDocuments: ReturnType<typeof useEditorDocuments>["documents"];
  activeDocumentId: ReturnType<typeof useEditorDocuments>["activeDocumentId"];
  activeDocumentTitle: ComputedRef<string>;
  switchEditorTab: (documentId: string) => void;
  closeEditorTab: (documentId: string) => void;
  savePuml: () => Promise<void>;
  onVersionRestore: (source: string) => void;
  renderDiagram: () => Promise<void>;
  renderOnlineOnce: () => Promise<void>;
  exportSvg: () => Promise<void>;
  exportPng: () => void;
  copyPng: () => Promise<boolean>;
  boot: () => void;
  dataLink: DiagramDataLinkUi;
  clipboardDiagram: ClipboardDiagramUi;
  libraryLink: LibraryServerLinkOpenUi;
}

export const APP_SHELL_KEY: InjectionKey<AppShellContext> = Symbol("app-shell");

export function provideAppShell(shell: AppShellContext): void {
  provide(APP_SHELL_KEY, shell);
}

export function useAppShellContext(): AppShellContext {
  const shell = inject(APP_SHELL_KEY);
  if (!shell) {
    throw new Error("useAppShellContext must be used within App");
  }

  return shell;
}

export function useAppShell(): AppShellContext {
  const linkedLibraryDiagramId = ref<string | null>(null);
  const activeMobilePanel = ref<"editor" | "preview">("editor");
  const diagramFormat = ref<DiagramFormat>("plantuml");
  const suppressSourceHistory = ref(0);

  const { alert } = useAppDialog();
  const { t, locale } = useLocale();
  const llmKeysGuide = useLlmKeysGuide();
  const modals = useAppModals();

  const {
    canUndo,
    canRedo,
    undo: undoHistory,
    redo: redoHistory,
    clearHistory,
    pushHistoryEntry,
    setActiveDocument,
    forgetDocument,
  } = useEditorHistory();

  const historyEditLabel = computed(() => t("editor.history.edit"));

  function withSuppressedSourceHistory(action: () => void): void {
    suppressSourceHistory.value += 1;
    try {
      action();
    } finally {
      suppressSourceHistory.value -= 1;
    }
  }

  const {
    source,
    layout,
    renderMode,
    uiDarkMode,
    diagramDarkMode,
    editorFontSize,
    editorFontFamilyId,
    editorSyntaxHighlight,
    editorAutocomplete,
    editorSurfaceMode,
    previewBackground,
    diagramTextColor,
    diagramFontFamily,
    diagramFontWeight,
    diagramFontStyle,
    editorFontFamily,
    persistSettings,
    restoreSettings,
  } = usePersistedSettings();

  const { flushPendingHistory, cancelPendingHistory } = useEditorSourceHistory({
    source,
    diagramFormat,
    pushHistoryEntry,
    historyEditLabel,
    isSuppressed: computed(() => suppressSourceHistory.value > 0),
  });

  function clearEditorHistory(): void {
    cancelPendingHistory();
    clearHistory();
  }

  const formatDefinition = computed(() =>
    getDiagramFormatDefinition(diagramFormat.value),
  );

  const sessionChanges = useSessionChanges();
  const sessionPreviewSource = computed(() => {
    if (!SESSION_CHANGE_TRACKING_ENABLED) {
      return source.value;
    }

    const projection = buildSessionProjection({
      baseline: sessionChanges.baseline.value ?? source.value,
      current: source.value,
      fileShowsBaseline: sessionChanges.fileShowsBaseline.value,
      flippedHunkIds: sessionChanges.flippedHunkIds.value,
    });
    return sessionPreviewText(projection.lines);
  });

  const {
    svg,
    error,
    isRendering,
    engineDownload,
    renderedOnlineSite,
    renderDiagram,
    renderOnlineOnce,
    scheduleRender,
    bootEngine,
  } = useDiagramRender({
    source,
    renderSource: SESSION_CHANGE_TRACKING_ENABLED
      ? sessionPreviewSource
      : undefined,
    diagramFormat,
    layout,
    diagramDarkMode,
    renderMode,
    // Фон диаграммы = фон предпросмотра: в окне «Внешний вид» это одна настройка.
    diagramBackground: previewBackground,
    diagramTextColor,
    diagramFontFamily,
    diagramFontWeight,
    diagramFontStyle,
    locale,
    t,
    onPersist: persistSettings,
    dashboardDiagramId: linkedLibraryDiagramId,
  });

  const {
    isValidating,
    syntaxResult,
    syntaxErrorLines,
    validateSyntax,
  } = useSyntaxValidation({ source, diagramFormat, layout, diagramDarkMode, renderMode });

  const {
    loadedFileName,
    canSave,
    applyLoadedSource,
    onEditorCleared,
    initializeIncomingSources,
    restoreDocumentMetadata,
    prepareRestoredSource,
    savePuml,
    onVersionRestore,
  } = useDiagramDocument({
    source,
    diagramFormat,
    error,
    syntaxErrorLines,
    persistSettings,
    scheduleRender,
    clearHistory: clearEditorHistory,
  });

  const editorDocumentsApi = useEditorDocuments({
    source,
    diagramFormat,
    loadedFileName,
    onPersist: persistSettings,
  });

  function initEditorDocumentsOnBoot(): void {
    editorDocumentsApi.initDocuments();
  }

  watch(
    () => editorDocumentsApi.activeDocumentId.value,
    (documentId) => {
      if (documentId) {
        setActiveDocument(documentId);
        if (SESSION_CHANGE_TRACKING_ENABLED) {
          sessionChanges.setActiveDocument(documentId);
          sessionChanges.ensureBaseline(source.value, documentId);
        }
      }
    },
    { immediate: true },
  );

  const activeDocumentTitle = computed(
    () => editorDocumentsApi.activeDocument.value?.label ?? "",
  );

  const { canExport, exportSvg, exportPng, copyPng } = useDiagramExport({
    svg,
    error,
    isRendering,
    previewBackground,
    a11y: { title: activeDocumentTitle },
  });

  const {
    applyAiPlantUml,
    applyWizardDiagram,
    onWizardDiagramApplied,
  } = useAiSourceApply({
    source,
    diagramFormat,
    error,
    syntaxErrorLines,
    persistSettings,
    scheduleRender,
    pushHistoryEntry,
  });

  function applySourceUndo(): void {
    flushPendingHistory();
    withSuppressedSourceHistory(() => {
      const previous = undoHistory(source.value, diagramFormat.value);
      if (!previous) {
        return;
      }
      source.value = previous.source;
      if (previous.format !== undefined) {
        diagramFormat.value = previous.format;
      }
      syntaxErrorLines.value = [];
      persistSettings();
      scheduleRender();
    });
  }

  function applySourceRedo(): void {
    flushPendingHistory();
    withSuppressedSourceHistory(() => {
      const next = redoHistory(source.value, diagramFormat.value);
      if (!next) {
        return;
      }
      source.value = next.source;
      if (next.format !== undefined) {
        diagramFormat.value = next.format;
      }
      syntaxErrorLines.value = [];
      persistSettings();
      scheduleRender();
    });
  }

  function onConvertApply(payload: { source: string; format: DiagramFormat }): void {
    flushPendingHistory();
    const before = source.value;
    const beforeFormat = diagramFormat.value;

    withSuppressedSourceHistory(() => {
      source.value = payload.source;
      diagramFormat.value = payload.format;
      loadedFileName.value = getDiagramFormatDefinition(payload.format).defaultFileName;
      syntaxErrorLines.value = [];
      error.value = "";
    });

    if (before === source.value && beforeFormat === diagramFormat.value) {
      return;
    }

    pushHistoryEntry({
      before,
      after: source.value,
      beforeFormat,
      afterFormat: diagramFormat.value,
      label: t("conversion.historyLabel"),
    });
    persistSettings();
    scheduleRender();
  }

  function onFileLoaded(payload: {
    content: string;
    fileName: string;
    format?: DiagramFormat;
    diagramId?: string;
    features?: import("@shared/features").FeatureMap;
  }): void {
    setDocumentFeatureSnapshot(payload.features ?? null);
    flushPendingHistory();
    withSuppressedSourceHistory(() => {
      applyLoadedSource(payload.content, payload.fileName, payload.format);
    });
    if (SESSION_CHANGE_TRACKING_ENABLED) {
      sessionChanges.resetBaseline(payload.content);
    }
    linkedLibraryDiagramId.value = payload.diagramId ?? null;
  }

  function onEditorFileLoaded(payload: {
    content: string;
    fileName: string;
    format: DiagramFormat;
  }): void {
    onFileLoaded(payload);
  }

  function openSaveToLibraryModal(): void {
    void useDiagramLibrary().refresh();
    modals.openSaveToLibraryModal();
  }

  function onEditorClearedWithLink(): void {
    linkedLibraryDiagramId.value = null;
    onEditorCleared();
    if (SESSION_CHANGE_TRACKING_ENABLED) {
      sessionChanges.resetBaseline(source.value);
    }
  }

  function onImportError(message: string): void {
    void alert({
      title: t("app.importError"),
      message,
      variant: "error",
    });
  }

  async function runSyntaxValidation(): Promise<void> {
    modals.isSyntaxModalOpen.value = true;
    await validateSyntax();
  }

  function applyAiPlantUmlWithHistory(
    plantuml: string,
    label: string,
    nextFormat?: DiagramFormat,
  ): void {
    flushPendingHistory();
    withSuppressedSourceHistory(() => {
      applyAiPlantUml(plantuml, label, nextFormat);
      if (!nextFormat || diagramFormat.value !== nextFormat) {
        return;
      }
      const resolvedName = resolveDiagramFileName(loadedFileName.value, nextFormat);
      if (resolvedName !== loadedFileName.value) {
        loadedFileName.value = resolvedName;
      }
    });
  }

  function applyWizardDiagramWithHistory(
    wizardSource: string,
    label: string,
    format?: DiagramFormat,
  ): void {
    flushPendingHistory();
    withSuppressedSourceHistory(() => {
      applyWizardDiagram(wizardSource, label, format);
    });
  }

  function switchEditorTab(documentId: string): void {
    flushPendingHistory();
    withSuppressedSourceHistory(() => {
      editorDocumentsApi.switchTab(documentId);
    });
  }

  function closeEditorTab(documentId: string): void {
    if (editorDocumentsApi.documents.value.length <= 1) {
      return;
    }

    flushPendingHistory();
    withSuppressedSourceHistory(() => {
      editorDocumentsApi.closeTab(documentId);
    });
    forgetDocument(documentId);
    if (SESSION_CHANGE_TRACKING_ENABLED) {
      sessionChanges.forgetDocument(documentId);
    }
  }

  function applyWizardDiagramToNewTab(
    wizardSource: string,
    label: string,
    format: DiagramFormat = "plantuml",
  ): void {
    flushPendingHistory();
    withSuppressedSourceHistory(() => {
      const documentId = editorDocumentsApi.openNewTab({
        source: wizardSource,
        label,
        format,
      });
      if (SESSION_CHANGE_TRACKING_ENABLED) {
        sessionChanges.resetBaseline(wizardSource, documentId);
      }
      error.value = "";
      syntaxErrorLines.value = [];
      scheduleRender();
      onWizardDiagramApplied();
    });
  }

  function openFrameDiagram(payload: { label: string; source: string }): void {
    flushPendingHistory();
    withSuppressedSourceHistory(() => {
      const documentId = editorDocumentsApi.openNewTab({
        source: payload.source,
        label: payload.label,
        format: "mermaid",
      });
      if (SESSION_CHANGE_TRACKING_ENABLED) {
        sessionChanges.resetBaseline(payload.source, documentId);
      }
      error.value = "";
      syntaxErrorLines.value = [];
      scheduleRender();
    });
  }

  function onVersionRestoreWithHistory(content: string): void {
    flushPendingHistory();
    withSuppressedSourceHistory(() => {
      onVersionRestore(content);
    });
  }

  async function handleShareLinkOnBoot(): Promise<void> {
    const params = new URLSearchParams(window.location.search);
    const shareToken = params.get("share");
    const subscriptionToken = params.get("sub");

    if (!getLibraryApiBaseUrl()) {
      return;
    }

    try {
      if (shareToken) {
        sessionStorage.setItem(PENDING_SHARE_STORAGE_KEY, shareToken);
        modals.openLibraryModal();
        return;
      }

      if (subscriptionToken) {
        sessionStorage.setItem(PENDING_SUBSCRIPTION_STORAGE_KEY, subscriptionToken);
        modals.openLibraryModal();
      }
    } catch (bootError) {
      void alert({
        title: t("library.shareOpenErrorTitle"),
        message:
          bootError instanceof Error
            ? bootError.message
            : t("library.shareOpenError"),
        variant: "error",
      });
    }
  }

  const dataLink = createDiagramDataLinkUi({
    t,
    linkedLibraryDiagramId,
    activeMobilePanel,
    openLibraryModal: () => {
      modals.openLibraryModal();
    },
    onFileLoaded,
  });

  const libraryLink = createLibraryServerLinkOpen({
    t,
    onFileLoaded,
    openOfflineChooser: (diagram) => dataLink.openServerOfflineChooser(diagram),
  });

  const clipboardDiagram = createClipboardDiagramUi({
    t,
    alert,
    activeMobilePanel,
    applyToNewTab: applyWizardDiagramToNewTab,
  });

  function onDataLinkMarkerUpdated(event: Event): void {
    const detail = (event as CustomEvent<DataLinkMarkerUpdatedDetail>).detail;
    if (!detail || detail.diagram.id !== linkedLibraryDiagramId.value) {
      return;
    }
    const related =
      source.value === detail.previousSource ||
      source.value.includes(DATA_LINK_SOURCE_KEYWORD);
    if (!related) {
      return;
    }
    const next = upsertDataLinkMarker(
      source.value,
      diagramFormat.value,
      detail.marker,
    );
    if (next === source.value) {
      return;
    }
    withSuppressedSourceHistory(() => {
      source.value = next;
    });
    scheduleRender();
  }

  function onLibraryLinkNavigation(): void {
    void libraryLink.openFromLocation();
  }

  onMounted(() => {
    window.addEventListener(DATA_LINK_SOURCE_UPDATED_EVENT, onDataLinkMarkerUpdated);
    window.addEventListener("popstate", onLibraryLinkNavigation);
  });
  onUnmounted(() => {
    window.removeEventListener(DATA_LINK_SOURCE_UPDATED_EVENT, onDataLinkMarkerUpdated);
    window.removeEventListener("popstate", onLibraryLinkNavigation);
  });

  async function openSampleFromLocation(): Promise<void> {
    const parsed = parseAppRoute({
      hash: window.location.hash,
      pathname: window.location.pathname,
      search: window.location.search,
    });
    if (parsed.name !== "sample" || !parsed.diagramSlug) {
      return;
    }
    const library = await loadSampleLibrary().catch(() => null);
    const selection = library?.parseSamplePublicSlug(parsed.diagramSlug);
    if (!library || !selection) {
      return;
    }
    const sampleSource = library.getSampleSource(selection, locale.value);
    const labelKey = `samples.${selection.format}.${selection.id}`;
    applyWizardDiagramToNewTab(
      sampleSource,
      isLocaleKey(labelKey) ? t(labelKey) : selection.id,
      selection.format,
    );
    activeMobilePanel.value = "preview";
    dataLink.expandSignal.value += 1;
  }

  function boot(): void {
    restoreDocumentMetadata();
    restoreSettings();
    prepareRestoredSource();
    initEditorDocumentsOnBoot();
    const landingSample = consumeLandingSample();
    if (landingSample) {
      applyWizardDiagramToNewTab(
        landingSample.source,
        landingSample.label,
        landingSample.format,
      );
    }
    void openSampleFromLocation();
    void initializeIncomingSources();
    // Сначала движок диаграммы на экране: остальное не должно отбирать у него сеть.
    void bootEngine().finally(() => {
      scheduleEngineWarmup();
      releaseSampleLibrary();
      void loadSampleLibrary().catch(() => undefined);
    });
    void handleShareLinkOnBoot();
    void dataLink.openFromHash();
    void libraryLink.openFromLocation();
    void clipboardDiagram.openFromLocation();
  }

  return {
    t,
    source,
    diagramFormat,
    layout,
    renderMode,
    uiDarkMode,
    diagramDarkMode,
    editorFontSize,
    editorFontFamilyId,
    editorSyntaxHighlight,
    editorAutocomplete,
    editorSurfaceMode,
    previewBackground,
    diagramTextColor,
    diagramFontFamily,
    diagramFontWeight,
    diagramFontStyle,
    editorFontFamily,
    svg,
    error,
    isRendering,
    engineDownload,
    renderedOnlineSite,
    isValidating,
    syntaxResult,
    syntaxErrorLines,
    loadedFileName,
    linkedLibraryDiagramId,
    activeMobilePanel,
    canSave,
    canExport,
    canUndo,
    canRedo,
    formatDefinition,
    modals,
    llmKeysGuide,
    applySourceUndo,
    applySourceRedo,
    onConvertApply,
    onFileLoaded,
    onEditorFileLoaded,
    openSaveToLibraryModal,
    onEditorClearedWithLink,
    onImportError,
    runSyntaxValidation,
    applyAiPlantUml: applyAiPlantUmlWithHistory,
    applyWizardDiagram: applyWizardDiagramWithHistory,
    applyWizardDiagramToNewTab,
    openFrameDiagram,
    editorDocuments: editorDocumentsApi.documents,
    activeDocumentId: editorDocumentsApi.activeDocumentId,
    activeDocumentTitle,
    switchEditorTab,
    closeEditorTab,
    savePuml,
    onVersionRestore: onVersionRestoreWithHistory,
    renderDiagram,
    renderOnlineOnce,
    exportSvg,
    exportPng,
    copyPng,
    boot,
    dataLink,
    clipboardDiagram,
    libraryLink,
  };
}
