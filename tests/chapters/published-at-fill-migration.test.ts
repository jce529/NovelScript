import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// BUG 21-02: a published chapter always has published_at (0069 backfill + fill trigger).
const sql = readFileSync('supabase/migrations/0069_chapters_published_at_fill.sql', 'utf8');

describe('0069 chapters published_at fill', () => {
  it('backfills published chapters with a null published_at from created_at', () => {
    expect(sql).toMatch(/update public\.chapters\s+set published_at = created_at\s+where is_published\s+and published_at is null;/);
  });

  it('fills a missing published_at on publish without overwriting an existing value', () => {
    expect(sql).toMatch(/if new\.is_published and new\.published_at is null then\s+new\.published_at := now\(\);/);
    expect(sql).toMatch(/before insert or update of is_published, published_at on public\.chapters/);
  });

  it('is an invoker trigger function the API roles cannot execute', () => {
    expect(sql).toMatch(/security invoker set search_path = ''/);
    expect(sql).not.toMatch(/language plpgsql security definer/i);
    expect(sql).toMatch(/revoke execute on function public\.fill_chapter_published_at\(\) from public, anon, authenticated;/);
  });
});
