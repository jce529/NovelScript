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

// A-09: 0077 keeps the 0069 fill and makes the DB the only source of dates for signed-in callers.
describe('0077 chapter publish dates guard', () => {
  const guard = readFileSync('supabase/migrations/0077_chapter_publish_dates_guard.sql', 'utf8').replace(/\r\n/g, '\n');
  const actions = readFileSync('lib/chapters/actions.ts', 'utf8');

  it('ignores client dates when auth.uid() is set and still fills a missing published_at', () => {
    expect(guard).toMatch(/if auth\.uid\(\) is not null then/);
    expect(guard).toMatch(/new\.published_at := old\.published_at;/);
    expect(guard).toMatch(/if new\.is_published and new\.published_at is null then\s+new\.published_at := now\(\);/);
    expect(guard).toMatch(/before insert or update of is_published, published_at, unpublished_at on public\.chapters/);
  });

  it('does not rewrite stored dates and the app no longer sends them', () => {
    expect(guard).not.toMatch(/update public\.chapters/);
    expect(actions).not.toMatch(/published_at: new Date/);
  });
});
