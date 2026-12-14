import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * 22-01 / LIB-02 · LIB-04 (D-02 · D-06): static contract for 0061_reader_library.sql (unit project,
 * no database). The real behavior (row kept, race, RLS, OAuth) is proven on the disposable DB by
 * tests/reader/library.database.test.ts.
 */
const MIGRATIONS_DIR = path.join(process.cwd(), 'supabase', 'migrations');
const FILE = path.join(MIGRATIONS_DIR, '0061_reader_library.sql');

function source(): string {
  if (!existsSync(FILE)) throw new Error('0061_reader_library.sql is missing');
  return readFileSync(FILE, 'utf8').replace(/^﻿/, '').replace(/\r\n/g, '\n');
}
/** SQL without `--` comments (dollar bodies kept). */
function code(): string {
  return source().replace(/--[^\n]*/g, '');
}
/** Dollar-quoted body + header of `create or replace function public.<name>(` up to its closing `$$;`. */
function fn(name: string): { head: string; body: string } {
  const text = code();
  const start = text.search(new RegExp(`create\\s+or\\s+replace\\s+function\\s+public\\.${name}\\s*\\(`, 'i'));
  if (start < 0) throw new Error(`public.${name} is not defined in 0061`);
  const open = text.indexOf('$$', start);
  const close = text.indexOf('$$', open + 2);
  const tail = text.indexOf(';', close);
  return { head: `${text.slice(start, open)} ${text.slice(close, tail)}`.toLowerCase(), body: text.slice(open + 2, close) };
}
/** Statement order inside a plpgsql body: guard -> auth check -> user_can_write. */
function guardOrder(body: string) {
  const lines = body.split('\n');
  const begin = lines.findIndex((line) => line.trim().toLowerCase() === 'begin');
  const declare = lines.slice(0, begin).join('\n');
  const rest = lines.slice(begin + 1).join('\n');
  return {
    begin,
    declare,
    first: lines[begin + 1]?.trim() ?? '',
    guard: rest.indexOf('public.mcp_reject_oauth_caller()'),
    auth: rest.search(/v_uid\s+is\s+null/i),
    write: rest.search(/public\.user_can_write\(\s*v_uid\s*\)/i),
    denied: /raise\s+exception\s+'write_access_denied'/i.test(rest),
  };
}

describe('0061 reader library migration (static, 22-01)', () => {
  it('is the only migration this plan adds and does not take 0059/0060/0062', () => {
    expect(existsSync(FILE)).toBe(true);
    const files = readdirSync(MIGRATIONS_DIR).filter((f) => f.startsWith('0061_'));
    expect(files).toEqual(['0061_reader_library.sql']);
    expect(source()).not.toMatch(/\b00(59|60|62)_/);
  });

  it('adds work_subscriptions.notify (not null, default true) so existing rows stay subscribed', () => {
    expect(code()).toMatch(
      /alter\s+table\s+public\.work_subscriptions\s+add\s+column\s+if\s+not\s+exists\s+notify\s+boolean\s+not\s+null\s+default\s+true/i,
    );
  });

  it('adds reading_progress.hidden_at timestamptz (nullable, no backfill)', () => {
    expect(code()).toMatch(/alter\s+table\s+public\.reading_progress\s+add\s+column\s+if\s+not\s+exists\s+hidden_at\s+timestamptz\s*;/i);
    expect(code()).not.toMatch(/update\s+public\.reading_progress\s+set\s+hidden_at/i);
  });

  it('replaces toggle_work_subscriptions(uuid) with a notify flip that never deletes the row', () => {
    const { head, body } = fn('toggle_work_subscriptions');
    expect(head).toMatch(/\(\s*p_work_id\s+uuid\s*\)\s*returns\s+boolean/);
    expect(head).toMatch(/security\s+definer/);
    expect(head).toMatch(/set\s+search_path\s*=\s*''/);
    expect(body).not.toMatch(/\bdelete\s+from\b/i);
    expect(body).toMatch(/pg_catalog\.pg_advisory_xact_lock\([\s\S]*'work_subscriptions:'/i);
    expect(body).toMatch(/update\s+public\.work_subscriptions[\s\S]*set\s+notify\s*=\s*not\s+\w+\.notify[\s\S]*returning\s+\w+\.notify\s+into\s+v_notify/i);
    expect(body).toMatch(/insert\s+into\s+public\.work_subscriptions\s*\(\s*work_id\s*,\s*user_id\s*,\s*notify\s*\)[\s\S]*true/i);
    expect(body).toMatch(/return\s+v_notify\s*;/i);
  });

  it('adds set_reading_progress_hidden(uuid, boolean) that only touches hidden_at of the caller row', () => {
    const { head, body } = fn('set_reading_progress_hidden');
    expect(head).toMatch(/\(\s*p_work_id\s+uuid\s*,\s*p_hidden\s+boolean\s*\)\s*returns\s+boolean/);
    expect(head).toMatch(/security\s+definer/);
    expect(head).toMatch(/set\s+search_path\s*=\s*''/);
    const update = body.match(/update\s+public\.reading_progress[\s\S]*?;/i)?.[0] ?? '';
    expect(update).toMatch(/set\s+hidden_at\s*=/i);
    expect(update).not.toMatch(/chapter_id\s*=|updated_at\s*=/i);
    expect(update).toMatch(/user_id\s*=\s*v_uid/i);
    expect(update).toMatch(/work_id\s*=\s*p_work_id/i);
    expect(body).not.toMatch(/\b(insert|delete)\b/i);
  });

  it.each(['toggle_work_subscriptions', 'set_reading_progress_hidden'])(
    '%s: mcp_reject_oauth_caller -> auth check -> user_can_write, write_access_denied, no declare initializer calls',
    (name) => {
      const o = guardOrder(fn(name).body);
      expect(o.begin).toBeGreaterThanOrEqual(0);
      expect(o.first).toMatch(/^perform public\.mcp_reject_oauth_caller\(\);/);
      expect(o.declare).not.toMatch(/:=/);
      expect(o.guard).toBeGreaterThanOrEqual(0);
      expect(o.auth).toBeGreaterThan(o.guard);
      expect(o.write).toBeGreaterThan(o.auth);
      expect(o.denied).toBe(true);
    },
  );

  it('revokes and re-grants EXECUTE explicitly (authenticated only)', () => {
    for (const sig of ['toggle_work_subscriptions\\(uuid\\)', 'set_reading_progress_hidden\\(uuid,\\s*boolean\\)']) {
      expect(code()).toMatch(new RegExp(`revoke\\s+all\\s+on\\s+function\\s+public\\.${sig}\\s+from\\s+public,\\s*anon,\\s*authenticated,\\s*service_role`, 'i'));
      expect(code()).toMatch(new RegExp(`grant\\s+execute\\s+on\\s+function\\s+public\\.${sig}\\s+to\\s+authenticated\\s*;`, 'i'));
      expect(code()).not.toMatch(new RegExp(`grant\\s+execute\\s+on\\s+function\\s+public\\.${sig}\\s+to\\s+[^;]*\\banon\\b`, 'i'));
    }
  });

  it('clears hidden_at on the next progress write (trigger), but not on a hidden_at-only update', () => {
    const { head, body } = fn('reading_progress_unhide_on_progress');
    expect(head).toMatch(/returns\s+trigger/);
    expect(head).not.toMatch(/security\s+definer/);
    expect(body).toMatch(/new\.hidden_at\s+is\s+not\s+distinct\s+from\s+old\.hidden_at/i);
    expect(body).toMatch(/new\.chapter_id[\s\S]*old\.chapter_id|new\.updated_at[\s\S]*old\.updated_at/i);
    expect(body).toMatch(/new\.hidden_at\s*:=\s*null/i);
    expect(code()).toMatch(/create\s+trigger\s+reading_progress_unhide_on_progress\s+before\s+update\s+on\s+public\.reading_progress/i);
  });

  it('creates no new table (so no new oauth_browser_only policy is needed)', () => {
    expect(code()).not.toMatch(/create\s+table/i);
  });
});
