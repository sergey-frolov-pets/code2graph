import { loadMermaid } from "@/services/mermaid/mermaid-loader";
import { downloadEngineFilesInBackground } from "@/services/engine-download";
import { waitForServiceWorkerControl } from "@/pwa/serviceWorkerRegistration";

const START_DELAY_MS = 800;
/** Воркер сохраняет движки на устройстве, но ждать его долго не стоит. */
const WORKER_WAIT_MS = 3000;

/** Mermaid с самыми частыми типами диаграмм. */
const MERMAID_GROUPS = [
  "mermaid",
  "mermaid-ext",
  "mermaid:flowDiagram",
  "mermaid:elk",
  "mermaid:sequenceDiagram",
];

interface NetworkInformation {
  saveData?: boolean;
  effectiveType?: string;
}

function isTrafficPrecious(): boolean {
  const { connection } = navigator as Navigator & { connection?: NetworkInformation };
  return Boolean(
    connection?.saveData || /^(slow-)?2g$/.test(connection?.effectiveType ?? ""),
  );
}

let started = false;

/**
 * Качает движки в фоне, пока человек читает страницу. Без этого первая
 * диаграмма каждого формата ждёт мегабайты уже после нажатия. D2 сюда
 * не входит: он один весит больше всех остальных вместе.
 */
export function scheduleEngineWarmup(): void {
  if (started || window.location.protocol === "file:" || isTrafficPrecious()) {
    return;
  }
  started = true;
  window.setTimeout(() => void warmUp(), START_DELAY_MS);
}

async function warmUp(): Promise<void> {
  await waitForServiceWorkerControl(WORKER_WAIT_MS).catch(() => false);
  // По очереди: сначала лёгкий Mermaid, он готов через секунды, потом PlantUML.
  const steps: (() => Promise<unknown>)[] = [
    () => import("@/formats"),
    () => downloadEngineFilesInBackground(MERMAID_GROUPS),
    loadMermaid,
    () => downloadEngineFilesInBackground(["plantuml"]),
    () => downloadEngineFilesInBackground(["wiremark"]),
  ];
  for (const step of steps) {
    // Не вышло заранее, значит движок загрузится при первой диаграмме.
    await step().catch(() => undefined);
  }
}
