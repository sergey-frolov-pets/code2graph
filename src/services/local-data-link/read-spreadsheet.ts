import { parseCsv } from "@/services/local-data-link/parse-csv";
import {
  gridToTsv,
  parseSheetRange,
  sliceSheetGrid,
} from "@/services/local-data-link/sheet-range";

export type DataLinkReadCode =
  | "bad_range"
  | "empty"
  | "sheet_missing"
  | "read_failed";

export class DataLinkReadError extends Error {
  readonly sheet: string | undefined;

  constructor(
    readonly code: DataLinkReadCode,
    sheet?: string,
  ) {
    super(code);
    this.sheet = sheet;
  }
}

function isCsvFile(file: File): boolean {
  return /\.csv$/i.test(file.name) || file.type === "text/csv";
}

async function readXlsxGrid(
  file: File,
  sheet: string | null | undefined,
): Promise<readonly (readonly unknown[])[]> {
  const { readSheet, SheetNotFoundError } = await import(
    "read-excel-file/browser"
  );
  try {
    return await readSheet(file, sheet ?? 1, { trim: false });
  } catch (error) {
    if (error instanceof SheetNotFoundError) {
      throw new DataLinkReadError(
        "sheet_missing",
        typeof error.sheet === "string" ? error.sheet : sheet ?? "",
      );
    }
    throw error;
  }
}

export async function readSpreadsheetFileToTsv(
  file: File,
  rangeText: string,
  untilEmptyRow: boolean,
): Promise<string> {
  const range = parseSheetRange(rangeText);
  if (!range) {
    throw new DataLinkReadError("bad_range");
  }

  let grid: readonly (readonly unknown[])[];
  try {
    grid = isCsvFile(file)
      ? parseCsv(await file.text())
      : await readXlsxGrid(file, range.sheet);
  } catch (error) {
    throw error instanceof DataLinkReadError
      ? error
      : new DataLinkReadError("read_failed");
  }

  const sliced = sliceSheetGrid(grid, range, untilEmptyRow);
  if (sliced.length === 0 || sliced.every((row) => row.every((cell) => cell.trim() === ""))) {
    throw new DataLinkReadError("empty");
  }
  return gridToTsv(sliced);
}
