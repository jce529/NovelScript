/**
 * 31-01 (D-16·D-17·D-18): shared CSV serialization for the economy and earnings downloads.
 *
 * - UTF-8 BOM so Excel opens Korean headers correctly; CRLF rows; RFC 4180 quoting.
 * - Formula injection: a string cell whose first non-space character is `=`, `+`, `-`, `@`, tab or CR gets a
 *   leading `'` so spreadsheets treat it as text. Numbers (deltas, negative refund credits) are written as
 *   numbers and keep their sign.
 * - Times are KST `YYYY-MM-DD HH:mm`.
 * The row APIs carry no buyer id or individual purchase time field (D-10).
 */

export const CSV_BOM = '﻿';

export const ECONOMY_CSV_HEADER = ['일시', '종류', '내역', '작품', '모델', '증감', '잔액'] as const;
export const EARNINGS_CSV_HEADER = ['작품', '회차', '소장가', '대여가', '소장 건수', '대여 건수', '작가 크레딧'] as const;

export type CsvCell = string | number | null | undefined;

const FORMULA_START = /^\s*[=+\-@\t\r]/;
/** Tab is quoted too: some importers split on tabs, which would start a new (formula) cell mid-value. */
const NEEDS_QUOTES = /[",\r\n\t]/;
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

export function escapeCsvCell(cell: CsvCell): string {
  if (cell === null || cell === undefined) return '';
  if (typeof cell === 'number') {
    if (!Number.isFinite(cell)) return '';
    return String(cell);
  }
  let value = String(cell);
  if (FORMULA_START.test(value)) value = `'${value}`;
  return NEEDS_QUOTES.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function toCsv(header: readonly string[], rows: readonly (readonly CsvCell[])[]): string {
  const lines = [header, ...rows].map((row) => row.map(escapeCsvCell).join(','));
  return `${CSV_BOM}${lines.join('\r\n')}\r\n`;
}

function kstParts(value: Date | string) {
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) throw new RangeError('invalid date');
  const kst = new Date(date.getTime() + KST_OFFSET_MS);
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    ymd: `${kst.getUTCFullYear()}-${pad(kst.getUTCMonth() + 1)}-${pad(kst.getUTCDate())}`,
    hm: `${pad(kst.getUTCHours())}:${pad(kst.getUTCMinutes())}`,
  };
}

/** KST `YYYY-MM-DD HH:mm`. */
export function formatKstDateTime(value: Date | string): string {
  const { ymd, hm } = kstParts(value);
  return `${ymd} ${hm}`;
}

/** KST `YYYYMMDD` for file names (`economy-지금기간-20261216.csv`). */
export function kstFileDate(value: Date = new Date()): string {
  return kstParts(value).ymd.replace(/-/g, '');
}

/** `attachment` header value with an ASCII fallback and the RFC 5987 UTF-8 name (Korean file names). */
export function csvContentDisposition(filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

/** Common response headers for both CSV routes: UTF-8 text/csv, attachment, never cached. */
export function csvResponseHeaders(filename: string): HeadersInit {
  return {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': csvContentDisposition(filename),
    'Cache-Control': 'no-store',
  };
}
