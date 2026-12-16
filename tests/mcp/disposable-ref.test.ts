import { describe, expect, it } from 'vitest';

import { disposableRef, isSharedProjectRef } from '../helpers/disposable-ref';

/**
 * DB suites opt in with a disposable ref. `.env.disposable` carries it as
 * TEMPLATE_MIGRATION_DISPOSABLE_PROJECT_REF, so the suites must accept that name too
 * instead of skipping (or needing a wrapper that renames it).
 */
describe('disposableRef', () => {
  it('prefers MCP_DISPOSABLE_PROJECT_REF', () => {
    expect(disposableRef({ MCP_DISPOSABLE_PROJECT_REF: ' aaa ', TEMPLATE_MIGRATION_DISPOSABLE_PROJECT_REF: 'bbb' })).toBe('aaa');
  });

  it('falls back to TEMPLATE_MIGRATION_DISPOSABLE_PROJECT_REF', () => {
    expect(disposableRef({ TEMPLATE_MIGRATION_DISPOSABLE_PROJECT_REF: ' bbb ' })).toBe('bbb');
    expect(disposableRef({ MCP_DISPOSABLE_PROJECT_REF: '  ', TEMPLATE_MIGRATION_DISPOSABLE_PROJECT_REF: 'bbb' })).toBe('bbb');
  });

  it('is empty without an explicit opt-in (never derived from URLs)', () => {
    expect(disposableRef({ NEXT_PUBLIC_SUPABASE_URL: 'https://abc.supabase.co' })).toBe('');
  });

  it('shared prefix is still recognised', () => {
    expect(isSharedProjectRef('ymudwgxxxx')).toBe(true);
    expect(isSharedProjectRef('anzafnxxxx')).toBe(false);
  });
});
