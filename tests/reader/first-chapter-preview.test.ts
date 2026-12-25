import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { FirstChapterPreview } from '@/components/reader/first-chapter-preview';
import { cutPreview, getFirstChapterPreview } from '@/lib/reader/first-chapter-preview';

const size = (text: string) => Array.from(text).length;
const sentence = (i: number) => `${i}번째 밤에도 검은 울지 않았고 서윤은 등불을 껐다.`;

describe('cutPreview', () => {
  it('짧은 첫 화는 그대로 보여 준다', () => {
    expect(cutPreview('  짧은 이야기.\r\n끝.  ', false)).toEqual({ text: '짧은 이야기.\n끝.', truncated: false });
  });

  it('400자에 가장 가까운 문장 끝에서 자르고 말줄임표를 붙이지 않는다', () => {
    const body = Array.from({ length: 40 }, (_, i) => sentence(i)).join(' ');
    const cut = cutPreview(body.slice(0, 600), true);
    expect(cut.truncated).toBe(true);
    expect(cut.text.endsWith('껐다.')).toBe(true);
    expect(Math.abs(size(cut.text) - 400)).toBeLessThanOrEqual(size(sentence(10)));
    expect(body.startsWith(cut.text)).toBe(true);
  });

  it('닫는 따옴표까지 넣고, 소수점은 문장 끝으로 보지 않는다', () => {
    const lead = `${'가'.repeat(9)} `.repeat(38);
    expect(cutPreview(`${lead}“문을 여시오.” ${'나'.repeat(300)}`, true).text.endsWith('여시오.”')).toBe(true);
    const decimal = cutPreview(`${lead}3.14 ${'나다 '.repeat(80)}`, true).text;
    expect(decimal.endsWith('3.')).toBe(false);
    expect(decimal.endsWith('…')).toBe(true);
  });

  it('문장 끝이 없으면 줄 끝, 그다음 단어 끝에서 자른다', () => {
    const line = '가나다 '.repeat(20).trim();
    const lines = cutPreview(Array.from({ length: 9 }, () => line).join('\n'), true).text;
    expect(lines.split('\n').every((l) => l === line)).toBe(true);
    const words = cutPreview('가나다라 '.repeat(120), true).text;
    expect(words.endsWith('가나다라…')).toBe(true);
    expect(size(words)).toBeLessThanOrEqual(401);
  });

  it('띄어쓰기가 없어도 그림 글자를 반으로 자르지 않는다', () => {
    const cut = cutPreview('🌙'.repeat(600), true).text;
    expect(size(cut)).toBe(401);
    expect(cut).not.toContain('\uFFFD');
    expect(cut.isWellFormed()).toBe(true);
  });
});

const client = (reply: { data?: unknown; error?: unknown }) => {
  const rpc = vi.fn(async () => ({ data: null, error: null, ...reply }));
  return { rpc, supabase: { rpc } as unknown as SupabaseClient };
};
const row = { chapter_id: 'c1', title: '그믐밤의 손님', order_index: 0, excerpt: '첫 줄.\n\n둘째 줄.', truncated: false };

describe('getFirstChapterPreview', () => {
  it('DB 함수 하나만 부르고 문단으로 나눈다', async () => {
    const { rpc, supabase } = client({ data: [row] });
    expect(await getFirstChapterPreview(supabase, 'w1')).toEqual({
      chapterId: 'c1', title: '그믐밤의 손님', number: 1, paragraphs: ['첫 줄.', '둘째 줄.'], truncated: false,
    });
    expect(rpc.mock.calls).toEqual([['get_first_chapter_preview', { p_work_id: 'w1' }]]);
  });

  it('볼 수 없는 회차, 빈 본문, 조회 실패는 모두 미리보기 없음이다', async () => {
    expect(await getFirstChapterPreview(client({ data: [] }).supabase, 'w1')).toBeNull();
    expect(await getFirstChapterPreview(client({ data: [{ ...row, excerpt: ' \n ' }] }).supabase, 'w1')).toBeNull();
    expect(await getFirstChapterPreview(client({ error: { message: 'x' } }).supabase, 'w1')).toBeNull();
    const broken = { rpc: async () => { throw new Error('down'); } } as unknown as SupabaseClient;
    expect(await getFirstChapterPreview(broken, 'w1')).toBeNull();
  });
});

describe('FirstChapterPreview', () => {
  it('제목, 회차 이름, 문단, 전체 보기 링크를 보여 준다', () => {
    const html = renderToStaticMarkup(React.createElement(FirstChapterPreview, {
      workId: 'w1', preview: { chapterId: 'c1', title: '그믐밤의 손님', number: 1, paragraphs: ['첫 줄.', '둘째 줄.'], truncated: true },
    }));
    expect(html).toContain('첫 화 미리보기');
    expect(html).toContain('1화. 그믐밤의 손님');
    expect(html).toContain('<p>첫 줄.</p><p>둘째 줄.</p>');
    expect(html).toContain('href="/works/w1/chapters/c1"');
    expect(html).toContain('1화 전체 보기');
  });

  it('검색 정보, 조회수, 읽기 진도 코드는 미리보기를 쓰지 않는다', () => {
    const metadata = readFileSync('lib/seo/work-metadata.ts', 'utf8');
    expect(metadata).not.toMatch(/first-chapter-preview|get_first_chapter_preview|content/);
    for (const file of ['lib/reader/first-chapter-preview.ts', 'components/reader/first-chapter-preview.tsx']) {
      expect(readFileSync(file, 'utf8')).not.toMatch(/record_|view_count|reading_progress|read_chapter_content|ViewTracker/);
    }
  });
});
