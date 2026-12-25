import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import robots from '@/app/robots';
import { getSiteUrl, publicPageMetadata, toDescription } from '@/lib/seo/site';
import { buildChapterMetadata, buildWorkMetadata } from '@/lib/seo/work-metadata';
import { SITEMAP_MAX_CHAPTERS, SITEMAP_MAX_WORKS, SITEMAP_STATIC_PATHS, loadSitemapEntries } from '@/lib/seo/sitemap-data';

type Row = Record<string, unknown>;
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const BODY = '유료 회차 본문 비밀 문장';

/** 필터를 실제로 적용하는 가짜 DB. RLS가 막는 행(비공개 작품)은 rows에 넣지 않는 것으로 나타낸다. */
function fakeDb(tables: { works?: Row[]; chapters?: Row[] }, options: { fail?: string; names?: Row[] } = {}) {
  const selects: string[] = [];
  const rpcs: string[] = [];
  const from = (table: 'works' | 'chapters') => {
    let rows = [...(tables[table] ?? [])];
    let columns: string[] = [];
    const result = () => options.fail === table
      ? { data: null, error: { message: 'down' } }
      : { data: rows.map((row) => Object.fromEntries(columns.map((c) => [c, row[c] ?? null]))), error: null };
    const query = {
      select: (value: string) => { selects.push(value); columns = value.split(',').map((c) => c.trim()); return query; },
      eq: (c: string, v: unknown) => { rows = rows.filter((row) => (row[c] ?? false) === v); return query; },
      is: (c: string, v: unknown) => { rows = rows.filter((row) => (row[c] ?? null) === v); return query; },
      gt: (c: string, v: string) => { rows = rows.filter((row) => String(row[c]) > v); return query; },
      order: (c: string) => { rows.sort((a, b) => (String(a[c]) < String(b[c]) ? -1 : 1)); return query; },
      limit: (n: number) => { rows = rows.slice(0, n); return Promise.resolve(result()); },
      maybeSingle: () => { const r = result(); return Promise.resolve({ ...r, data: r.data?.[0] ?? null }); },
    };
    return query;
  };
  const rpc = (name: string, args: { p_owner_ids?: string[] }) => {
    rpcs.push(name);
    return Promise.resolve({ data: (options.names ?? []).filter((n) => args.p_owner_ids?.includes(n.owner_id as string)), error: null });
  };
  return { db: { from, rpc } as unknown as SupabaseClient, selects, rpcs };
}

const work = (n: number, extra: Row = {}): Row => ({
  id: uuid(n), title: `작품${n}`, synopsis: `소개${n}`, owner_id: uuid(900 + n), updated_at: '2026-12-01T00:00:00Z', ...extra,
});
const chapter = (n: number, workNo: number, extra: Row = {}): Row => ({
  id: uuid(n), work_id: uuid(workNo), title: `${n}번 회차`, is_published: true, price_tier: null, content: BODY,
  published_at: '2026-12-10T00:00:00Z', ...extra,
});

beforeEach(() => vi.stubEnv('SITE_URL', 'https://example.com'));
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe('기준 주소 SITE_URL', () => {
  it.each([undefined, '', '  ', 'example.com', 'ftp://example.com'])('%s 이면 null이다', (raw) => {
    expect(getSiteUrl(raw ?? '')).toBeNull();
  });
  it('경로를 버리고 origin만 쓴다', () => {
    expect(getSiteUrl(' https://example.com/path?x=1 ')?.href).toBe('https://example.com/');
  });
});

describe('robots.txt', () => {
  const rules = () => robots().rules as { allow: string; disallow: string[] };
  const blocked = (path: string) => rules().disallow.some((prefix) => path.startsWith(prefix));

  it('비공개 화면을 막는다', () => {
    for (const path of ['/studio/x', '/settings/wallet', '/library', '/login', '/signup', '/auth/consent', '/oauth/consent', '/api/x', '/mcp', '/write/start']) {
      expect(blocked(path), path).toBe(true);
    }
  });
  it('공개 화면은 막지 않는다', () => {
    for (const path of ['/author/x', '/works/x/chapters/y', '/search', ...SITEMAP_STATIC_PATHS]) {
      expect(blocked(path), path).toBe(false);
    }
  });
  it('관리자 주소는 알리지 않는다', () => expect(JSON.stringify(robots())).not.toContain('admin'));
  it('기준 주소가 있을 때만 사이트맵을 알린다', () => {
    expect(robots().sitemap).toBe('https://example.com/sitemap.xml');
    vi.stubEnv('SITE_URL', '');
    expect(robots()).not.toHaveProperty('sitemap');
  });
});

describe('sitemap.xml', () => {
  const load = async (db: SupabaseClient) => (await loadSitemapEntries(db, 'https://example.com'));

  it('공개 작품·회차·필명 있는 작가만 넣는다', async () => {
    const { db, selects } = fakeDb({
      works: [work(1), work(2, { admin_blinded: true }), work(3, { deleted_at: 'x' }), work(4, { is_branch_draft: true }), work(5)],
      chapters: [
        chapter(11, 1), chapter(12, 1, { price_tier: 1 }), chapter(13, 1, { is_published: false }),
        chapter(14, 1, { deleted_at: 'x' }), chapter(15, 1, { admin_blinded: true }), chapter(16, 2), chapter(17, 99),
      ],
    }, { names: [{ owner_id: uuid(901), pen_name: '필명' }, { owner_id: uuid(905), pen_name: null }] });
    const urls = (await load(db)).map((entry) => entry.url.replace('https://example.com', ''));
    expect(urls).toEqual([
      ...SITEMAP_STATIC_PATHS, `/works/${uuid(1)}`, `/works/${uuid(5)}`,
      `/works/${uuid(1)}/chapters/${uuid(11)}`, `/works/${uuid(1)}/chapters/${uuid(12)}`, `/author/${uuid(901)}`,
    ]);
    expect(selects.join()).not.toMatch(/content|title/);
  });

  it('작품 수정일은 마지막 회차 공개일까지 본다', async () => {
    const { db } = fakeDb({ works: [work(1)], chapters: [chapter(11, 1)] });
    expect((await load(db)).find((e) => e.url.endsWith(`/works/${uuid(1)}`))?.lastModified).toBe('2026-12-10T00:00:00Z');
  });

  it('1,000행을 넘어도 겹치거나 빠지지 않는다', async () => {
    const { db } = fakeDb({ works: [work(1)], chapters: Array.from({ length: 2500 }, (_, i) => chapter(1000 + i, 1)) });
    const urls = (await load(db)).map((e) => e.url).filter((url) => url.includes('/chapters/'));
    expect(new Set(urls).size).toBe(2500);
    expect(urls).toHaveLength(2500);
  });

  it('상한에서 멈추고 기록을 남기며, 합계는 규격 50,000개를 넘지 않는다', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { db } = fakeDb({ works: Array.from({ length: SITEMAP_MAX_WORKS + 5 }, (_, i) => work(i + 1)) });
    const urls = (await load(db)).filter((e) => e.url.includes('/works/'));
    expect(urls).toHaveLength(SITEMAP_MAX_WORKS);
    expect(warn).toHaveBeenCalledOnce();
    expect(SITEMAP_STATIC_PATHS.length + SITEMAP_MAX_WORKS * 2 + SITEMAP_MAX_CHAPTERS).toBeLessThanOrEqual(50_000);
  });

  it('조회에 실패하면 일부만 담긴 사이트맵 대신 오류를 낸다', async () => {
    await expect(load(fakeDb({ works: [work(1)] }, { fail: 'chapters' }).db)).rejects.toThrow('sitemap_chapters_unavailable');
  });
});

describe('작품·회차 메타데이터', () => {
  const ids = { workId: uuid(1), chapterId: uuid(11) };

  it('공개 작품은 제목·소개·대표 주소를 낸다', async () => {
    const meta = await buildWorkMetadata(fakeDb({ works: [work(1)] }).db, uuid(1));
    expect(meta).toMatchObject({ title: '작품1', description: '소개1', alternates: { canonical: `/works/${uuid(1)}` } });
    expect(meta.robots).toBeUndefined();
  });

  it('비공개(조회 안 됨)·블라인드·잘못된 주소는 똑같은 값이라 구분되지 않는다', async () => {
    const hidden = await buildWorkMetadata(fakeDb({}).db, uuid(1));
    const blinded = await buildWorkMetadata(fakeDb({ works: [work(1, { admin_blinded: true })] }).db, uuid(1));
    const invalid = await buildWorkMetadata(fakeDb({}).db, 'nope');
    expect(hidden).toEqual({ title: '작품', robots: { index: false, follow: false } });
    expect(blinded).toEqual(hidden);
    expect(invalid).toEqual(hidden);
  });

  it('유료 회차 메타데이터에 본문이 없고, 본문을 조회하지도 않는다', async () => {
    const { db, selects, rpcs } = fakeDb({ works: [work(1)], chapters: [chapter(11, 1, { price_tier: 1 })] });
    const meta = await buildChapterMetadata(db, ids);
    expect(meta).toMatchObject({ title: '11번 회차 - 작품1', description: '소개1' });
    expect(JSON.stringify(meta)).not.toContain(BODY);
    expect(selects.join()).not.toContain('content');
    expect(rpcs).toEqual([]);
  });

  it.each([
    ['미발행', { is_published: false }], ['삭제', { deleted_at: 'x' }],
    ['블라인드', { admin_blinded: true }], ['다른 작품의 회차', { work_id: uuid(2) }],
  ])('%s 회차는 제목을 내지 않는다', async (_label, extra) => {
    const meta = await buildChapterMetadata(fakeDb({ works: [work(1)], chapters: [chapter(11, 1, extra)] }).db, ids);
    expect(meta).toEqual({ title: '작품', robots: { index: false, follow: false } });
  });

  it('작품이 비공개면 공개 회차의 제목도 내지 않는다', async () => {
    const meta = await buildChapterMetadata(fakeDb({ chapters: [chapter(11, 1)] }).db, ids);
    expect(JSON.stringify(meta)).not.toContain('회차');
  });

  it('조회 장애는 noindex 없이 기본 제목만 낸다', async () => {
    expect(await buildWorkMetadata(fakeDb({}, { fail: 'works' }).db, uuid(1))).toEqual({ title: '작품' });
    expect(await buildChapterMetadata(fakeDb({ works: [work(1)] }, { fail: 'chapters' }).db, ids)).toEqual({ title: '작품' });
  });
});

describe('설명과 공유 정보', () => {
  it('공백을 정리하고 120자로 자르며, 비면 기본 문구를 쓴다', () => {
    expect(toDescription(' 가\n\n나 ')).toBe('가 나');
    expect(Array.from(toDescription('😀'.repeat(300)))).toHaveLength(120);
    expect(toDescription('  ', '기본')).toBe('기본');
  });
  it('화면마다 공유 그림과 서비스 이름이 함께 나간다', () => {
    expect(publicPageMetadata({ path: '/x', openGraph: { type: 'article' } }).openGraph).toMatchObject({
      siteName: 'NovelScript', type: 'article', url: '/x', images: [{ url: '/og-default.png' }],
    });
  });
});
