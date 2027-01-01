import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { promisify } from "node:util";
import { brotliCompress, constants, gzip } from "node:zlib";

const brotliAsync = promisify(brotliCompress);
const gzipAsync = promisify(gzip);

/** Меньше этого сжатие не окупает заголовков и работы. */
const MIN_COMPRESS_BYTES = 1024;
/** Уровень 5: близко к максимуму по размеру, но чанк в 13 МБ не ждёт минуту. */
const BROTLI_QUALITY = 5;
const GZIP_LEVEL = 6;
/** Потолок памяти под сжатые копии; при переполнении уходят давно не нужные. */
const MAX_CACHE_BYTES = 64 * 1024 * 1024;

const COMPRESSIBLE =
  /^(?:text\/|application\/(?:json|manifest\+json)|image\/svg\+xml)/;

export type StaticEncoding = "br" | "gzip";

export interface StaticFileVersion {
  etag: string;
  size: number;
}

interface CacheEntry {
  body: Promise<Uint8Array<ArrayBuffer>>;
  bytes: number;
}

const cache = new Map<string, CacheEntry>();
let cachedBytes = 0;

/** Размер и время правки обычного файла; null, если его нет или это каталог. */
export async function readFileVersion(
  filePath: string,
): Promise<StaticFileVersion | null> {
  const info = await stat(filePath).catch(() => null);
  if (!info?.isFile()) {
    return null;
  }
  const digest = createHash("sha1")
    .update(`${filePath}:${info.size}:${info.mtimeMs}`)
    .digest("base64url");
  // Слабый ETag: у сжатой и обычной копии одного файла он общий.
  return { etag: `W/"${digest}"`, size: info.size };
}

export function etagMatches(header: string | undefined, etag: string): boolean {
  if (!header) {
    return false;
  }
  const bare = etag.replace(/^W\//, "");
  return header
    .split(",")
    .map((item) => item.trim())
    .some((item) => item === "*" || item.replace(/^W\//, "") === bare);
}

export function isCompressible(contentType: string, size: number): boolean {
  return size >= MIN_COMPRESS_BYTES && COMPRESSIBLE.test(contentType);
}

/** Лучшее сжатие, которое принимает клиент; `q=0` означает отказ. */
export function pickEncoding(header: string | undefined): StaticEncoding | null {
  const accepted = new Map<string, number>();
  for (const part of (header ?? "").toLowerCase().split(",")) {
    const [name = "", ...params] = part.split(";").map((item) => item.trim());
    const quality = params.find((param) => param.startsWith("q="));
    accepted.set(name, quality ? Number(quality.slice(2)) : 1);
  }
  const allows = (name: string): boolean =>
    (accepted.get(name) ?? accepted.get("*") ?? 0) > 0;
  if (allows("br")) {
    return "br";
  }
  return allows("gzip") ? "gzip" : null;
}

async function compress(
  filePath: string,
  encoding: StaticEncoding,
): Promise<Uint8Array<ArrayBuffer>> {
  const source = await readFile(filePath);
  const packed =
    encoding === "br"
      ? await brotliAsync(source, {
          params: {
            [constants.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY,
            [constants.BROTLI_PARAM_SIZE_HINT]: source.byteLength,
          },
        })
      : await gzipAsync(source, { level: GZIP_LEVEL });
  return new Uint8Array(packed);
}

function dropEntry(key: string): void {
  const entry = cache.get(key);
  if (entry) {
    cachedBytes -= entry.bytes;
    cache.delete(key);
  }
}

function trimCache(): void {
  for (const key of cache.keys()) {
    if (cachedBytes <= MAX_CACHE_BYTES) {
      return;
    }
    dropEntry(key);
  }
}

/**
 * Сжатая копия файла. Каждый файл сжимается один раз на версию, одновременные
 * запросы ждут одну и ту же работу.
 */
export function readCompressed(
  filePath: string,
  version: StaticFileVersion,
  encoding: StaticEncoding,
): Promise<Uint8Array<ArrayBuffer>> {
  const key = `${encoding}:${version.etag}`;
  const known = cache.get(key);
  if (known) {
    // Map хранит порядок вставки: свежая запись переезжает в конец очереди.
    cache.delete(key);
    cache.set(key, known);
    return known.body;
  }

  const entry: CacheEntry = { body: compress(filePath, encoding), bytes: 0 };
  cache.set(key, entry);
  entry.body.then(
    (body) => {
      if (cache.get(key) === entry) {
        entry.bytes = body.byteLength;
        cachedBytes += entry.bytes;
        trimCache();
      }
    },
    () => dropEntry(key),
  );
  return entry.body;
}

export async function readRaw(
  filePath: string,
): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await readFile(filePath));
}
