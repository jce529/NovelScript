import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { composeSystemInstruction } from '@/lib/ai/prompt';
import { GENRES } from '@/lib/works/genres';

describe('작품 장르 13개', () => {
  it('기존 8개에 새 5개를 더하고 기타가 마지막이다', () => {
    expect([...GENRES]).toEqual([
      '로맨스', '로맨스판타지', '판타지', '현대판타지', '무협', '미스터리/스릴러', '라이트노벨',
      '대체역사', 'SF', '스포츠', '공포', '드라마', '기타',
    ]);
  });

  it('works.genre를 마지막으로 정한 마이그레이션과 목록이 같다', () => {
    const latest = readdirSync('supabase/migrations').sort()
      .map((file) => readFileSync(`supabase/migrations/${file}`, 'utf8'))
      .filter((sql) => /check\s*\(genre is null or genre in/.test(sql))
      .at(-1)!;
    const list = /genre in \(([^)]*)\)/.exec(latest)![1];
    expect([...list.matchAll(/'([^']+)'/g)].map((m) => m[1])).toEqual([...GENRES]);
  });

  it('새 장르도 AI 지시문에 그대로 들어간다', () => {
    const text = composeSystemInstruction({ presetLevel: 'beginner', styleId: 'concise-hemingway', genre: '대체역사' });
    expect(text).toContain("이 작품의 장르는 '대체역사'입니다.");
  });
});
