import { describe, expect, it } from 'vitest';
import {
  CSV_BOM,
  EARNINGS_CSV_HEADER,
  ECONOMY_CSV_HEADER,
  csvContentDisposition,
  csvResponseHeaders,
  escapeCsvCell,
  formatKstDateTime,
  kstFileDate,
  toCsv,
} from '@/lib/economy/csv';

describe('escapeCsvCell', () => {
  it.each([
    ['=SUM(A1)', "'=SUM(A1)"],
    ['+1', "'+1"],
    ['-2', "'-2"],
    ['@cmd', "'@cmd"],
    ['  =x', "'  =x"],
  ])('prefixes formula-like string %j', (input, expected) => {
    expect(escapeCsvCell(input)).toBe(expected);
  });

  it('prefixes and quotes CR / tab leading strings', () => {
    expect(escapeCsvCell('\rhi')).toBe(`"'\rhi"`);
    expect(escapeCsvCell('\tx')).toBe(`"'\tx"`);
    expect(escapeCsvCell('\t=1+1')).toBe(`"'\t=1+1"`);
  });

  it('quotes a tab inside a value so tab-splitting importers keep one cell', () => {
    expect(escapeCsvCell('작품\t=1+1')).toBe('"작품\t=1+1"');
  });

  it('quotes commas, quotes and newlines', () => {
    expect(escapeCsvCell('a,b')).toBe('"a,b"');
    expect(escapeCsvCell('say "hi"')).toBe('"say ""hi"""');
    expect(escapeCsvCell('line1\nline2')).toBe('"line1\nline2"');
  });

  it('keeps numbers as numbers with their sign (deltas, refund credits)', () => {
    expect(escapeCsvCell(-27)).toBe('-27');
    expect(escapeCsvCell(108)).toBe('108');
    expect(escapeCsvCell(0)).toBe('0');
  });

  it('writes empty cells for null / undefined / non-finite', () => {
    expect(escapeCsvCell(null)).toBe('');
    expect(escapeCsvCell(undefined)).toBe('');
    expect(escapeCsvCell(Number.NaN)).toBe('');
  });

  it('leaves ordinary Korean text alone', () => {
    expect(escapeCsvCell('회차 구매 · 달빛 3화')).toBe('회차 구매 · 달빛 3화');
  });
});

describe('toCsv', () => {
  it('starts with the UTF-8 BOM, uses the fixed Korean headers and CRLF rows', () => {
    const csv = toCsv(ECONOMY_CSV_HEADER, [['2026-12-14 09:00', '소모', '=HYPERLINK("x")', '작품', '—', -12, 488]]);
    expect(csv.startsWith(CSV_BOM)).toBe(true);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toBe(
      `${CSV_BOM}일시,종류,내역,작품,모델,증감,잔액\r\n2026-12-14 09:00,소모,"'=HYPERLINK(""x"")",작품,—,-12,488\r\n`,
    );
  });

  it('fixes both header lists', () => {
    expect([...ECONOMY_CSV_HEADER]).toEqual(['일시', '종류', '내역', '작품', '모델', '증감', '잔액']);
    expect([...EARNINGS_CSV_HEADER]).toEqual(['작품', '회차', '소장가', '대여가', '소장 건수', '대여 건수', '작가 크레딧']);
  });

  it('has no buyer or individual purchase time column', () => {
    const header = [...ECONOMY_CSV_HEADER, ...EARNINGS_CSV_HEADER].join(',');
    expect(header).not.toMatch(/구매자|buyer|paid|결제 시각/i);
  });
});

describe('KST formatting', () => {
  it('formats in KST even when the UTC date differs', () => {
    expect(formatKstDateTime('2026-12-14T15:30:00Z')).toBe('2026-12-15 00:30');
    expect(formatKstDateTime('2026-12-14T14:59:00Z')).toBe('2026-12-14 23:59');
    expect(formatKstDateTime(new Date('2026-12-31T15:00:00Z'))).toBe('2027-01-01 00:00');
  });

  it('file dates are KST YYYYMMDD', () => {
    expect(kstFileDate(new Date('2026-12-15T15:00:00Z'))).toBe('20261216');
    expect(kstFileDate(new Date('2026-12-15T14:59:59Z'))).toBe('20261215');
  });

  it('rejects an invalid date', () => {
    expect(() => formatKstDateTime('nope')).toThrow(RangeError);
  });
});

describe('response headers', () => {
  it('is a no-store UTF-8 csv attachment with an encoded Korean name', () => {
    const headers = csvResponseHeaders('economy-지금기간-20261216.csv') as Record<string, string>;
    expect(headers['Content-Type']).toBe('text/csv; charset=utf-8');
    expect(headers['Cache-Control']).toBe('no-store');
    expect(headers['Content-Disposition']).toContain('attachment;');
    expect(headers['Content-Disposition']).toContain(`filename*=UTF-8''${encodeURIComponent('economy-지금기간-20261216.csv')}`);
    expect(csvContentDisposition('a"b.csv')).toContain('filename="ab.csv"');
  });
});
