import { beforeEach, describe, expect, it, vi } from 'vitest';

const redirect = vi.fn((to: string) => {
  throw new Error(`REDIRECT:${to}`);
});
vi.mock('next/navigation', () => ({ redirect: (to: string) => redirect(to), usePathname: () => '/settings/writer' }));
const revalidatePath = vi.fn();
vi.mock('next/cache', () => ({ revalidatePath: (p: string) => revalidatePath(p) }));

let user: { id: string } | null = { id: 'w1' };
let role = 'writer';
let current: { pen_name: string | null; pen_name_bio: string | null } | null = { pen_name: '옛이름', pen_name_bio: '옛 소개' };
let updateResult: { data: unknown; error: unknown } = { data: null, error: null };
const updates: Record<string, unknown>[] = [];
const eqs: [string, unknown][] = [];

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user } }), signOut: async () => ({}) },
    from: () => ({
      select: (cols: string) => ({
        eq: (col: string, val: unknown) => {
          eqs.push([col, val]);
          return {
            maybeSingle: async () =>
              cols.includes('deleted_at') ? { data: { role, deleted_at: null } } : { data: current, error: null },
          };
        },
      }),
      update: (patch: Record<string, unknown>) => {
        updates.push(patch);
        return {
          eq: (col: string, val: unknown) => {
            eqs.push([col, val]);
            return { select: () => ({ maybeSingle: async () => updateResult }) };
          },
        };
      },
    }),
  }),
}));

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  BIO_MAX,
  PROFILE_COPY,
  mapProfileSaveError,
  penNameLock,
  penNameLockNotice,
  validateBio,
  validatePenName,
} from '../../lib/settings/writer-profile';
import { saveWriterProfileAction } from '../../app/settings/writer/actions';
import { ProfileForm } from '../../app/settings/writer/ProfileForm';

const DAY = 24 * 60 * 60 * 1000;
const now = new Date('2026-12-16T12:00:00Z');
const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();

beforeEach(() => {
  redirect.mockClear();
  revalidatePath.mockClear();
  updates.length = 0;
  eqs.length = 0;
  user = { id: 'w1' };
  role = 'writer';
  current = { pen_name: '옛이름', pen_name_bio: '옛 소개' };
  updateResult = { data: { pen_name: '옛이름', pen_name_bio: '새 소개', pen_name_set_at: ago(3 * DAY) }, error: null };
});

describe('pen name lock (D-06)', () => {
  it('is unlocked without a timestamp and after 14 days', () => {
    expect(penNameLock(null, now).locked).toBe(false);
    expect(penNameLock(ago(14 * DAY), now).locked).toBe(false);
    expect(penNameLock(ago(20 * DAY), now).locked).toBe(false);
  });

  it('counts remaining days rounded up, at least 1', () => {
    expect(penNameLock(ago(0), now)).toEqual({ locked: true, remainingDays: 14, lastDay: false });
    expect(penNameLock(ago(3 * DAY + 1), now).remainingDays).toBe(11);
    expect(penNameLock(ago(13 * DAY + 1), now)).toEqual({ locked: true, remainingDays: 1, lastDay: true });
    expect(penNameLock(ago(14 * DAY - 1000), now)).toEqual({ locked: true, remainingDays: 1, lastDay: true });
  });

  it('builds the lock notice, with the last-day wording', () => {
    expect(penNameLockNotice(penNameLock(ago(4 * DAY), now)))
      .toBe('작가 이름은 14일에 한 번만 바꿀 수 있어요. 10일 뒤에 다시 바꿀 수 있어요.');
    expect(penNameLockNotice(penNameLock(ago(13.5 * DAY), now)))
      .toBe('작가 이름은 14일에 한 번만 바꿀 수 있어요. 내일부터 바꿀 수 있어요.');
    expect(penNameLockNotice(penNameLock(null, now))).toBeNull();
  });
});

describe('validation and DB error mapping', () => {
  it('checks 2~20 characters after trimming and a 300-character bio', () => {
    expect(validatePenName('가')).toBe('2~20자로 입력해 주세요.');
    expect(validatePenName('  가  ')).toBe('2~20자로 입력해 주세요.');
    expect(validatePenName('가나')).toBeNull();
    expect(validatePenName('a'.repeat(21))).toBe('2~20자로 입력해 주세요.');
    expect(validateBio('a'.repeat(BIO_MAX))).toBeNull();
    expect(validateBio('a'.repeat(BIO_MAX + 1))).toBe('소개는 300자까지 쓸 수 있어요.');
  });

  it('maps 23505, the 14-day trigger hint and length errors', () => {
    expect(mapProfileSaveError({ code: '23505', message: 'duplicate key' }))
      .toEqual({ field: 'penName', message: '이미 사용 중인 필명이에요.' });
    const hint = new Date(now.getTime() + 5 * DAY + 60_000).toISOString().replace(/\.\d{3}Z$/, 'Z');
    expect(mapProfileSaveError({ code: 'P0001', message: 'pen_name_change_too_soon', hint }, now))
      .toEqual({ field: 'penName', message: '6일 뒤에 바꿀 수 있어요.' });
    expect(mapProfileSaveError({ code: 'P0001', message: 'pen_name_change_too_soon', hint: null }, now).field).toBe('penName');
    expect(mapProfileSaveError({ code: '23514', message: 'pen_name_invalid_length' }))
      .toEqual({ field: 'penName', message: '2~20자로 입력해 주세요.' });
    expect(mapProfileSaveError({ code: 'XX000', message: 'boom' }))
      .toEqual({ field: null, message: PROFILE_COPY.saveFailure });
  });
});

describe('saveWriterProfileAction', () => {
  it('requires a session and the writer role', async () => {
    user = null;
    await expect(saveWriterProfileAction({ penName: 'x', bio: '' })).rejects.toThrow('REDIRECT:/login');
    user = { id: 'w1' };
    role = 'reader';
    await expect(saveWriterProfileAction({ penName: 'x', bio: '' })).rejects.toThrow('REDIRECT:/settings/account');
    expect(updates).toHaveLength(0);
  });

  it('saves only the bio when the name is unchanged, scoped to the session user', async () => {
    const result = await saveWriterProfileAction({ penName: ' 옛이름 ', bio: '  새 소개 ' });
    expect(result).toEqual({ ok: true, penName: '옛이름', bio: '새 소개', penNameSetAt: ago(3 * DAY) });
    expect(updates).toEqual([{ pen_name_bio: '새 소개' }]);
    expect(eqs.every(([col, val]) => col === 'id' && val === 'w1')).toBe(true);
    expect(revalidatePath).toHaveBeenCalledWith('/settings/writer');
  });

  it('sends the name only when it changes and never sends pen_name_set_at', async () => {
    updateResult = { data: { pen_name: '새이름', pen_name_bio: '옛 소개', pen_name_set_at: now.toISOString() }, error: null };
    const result = await saveWriterProfileAction({ penName: '새이름', bio: '옛 소개' });
    expect(result.ok).toBe(true);
    expect(updates).toEqual([{ pen_name_bio: '옛 소개', pen_name: '새이름' }]);
    expect(JSON.stringify(updates)).not.toContain('pen_name_set_at');
  });

  it('rejects invalid input before writing', async () => {
    expect(await saveWriterProfileAction({ penName: '가', bio: '' }))
      .toEqual({ ok: false, field: 'penName', error: '2~20자로 입력해 주세요.' });
    expect(await saveWriterProfileAction({ penName: '옛이름', bio: 'a'.repeat(301) }))
      .toEqual({ ok: false, field: 'bio', error: '소개는 300자까지 쓸 수 있어요.' });
    expect(updates).toHaveLength(0);
  });

  it('returns the mapped DB error for duplicates and the 14-day guard', async () => {
    updateResult = { data: null, error: { code: '23505', message: 'duplicate key value' } };
    expect(await saveWriterProfileAction({ penName: '남의이름', bio: '' }))
      .toEqual({ ok: false, field: 'penName', error: '이미 사용 중인 필명이에요.' });
    updateResult = { data: null, error: { code: 'P0001', message: 'pen_name_change_too_soon', hint: null } };
    const locked = await saveWriterProfileAction({ penName: '또다른', bio: '' });
    expect(locked.ok).toBe(false);
    if (!locked.ok) expect(locked.error).toMatch(/일 뒤에 바꿀 수 있어요\.$/);
  });
});

describe('ProfileForm markup', () => {
  const render = (props: Partial<Parameters<typeof ProfileForm>[0]> = {}) =>
    renderToStaticMarkup(createElement(ProfileForm, {
      penName: '필명', bio: '소개 글', penNameSetAt: null, now: now.toISOString(), ...props,
    }));

  it('renders an editable name with the default help and a 4/300 counter', () => {
    const html = render();
    expect(html).toContain('<h2');
    expect(html).toContain('작가 프로필');
    expect(html).toContain('maxLength="20"');
    expect(html).toContain('maxLength="300"');
    expect(html).toContain(PROFILE_COPY.penNameHelp);
    expect(html).toMatch(/4(<!-- -->)?\/(<!-- -->)?300/);
    expect(html.match(/<input[^>]*>/)![0]).not.toContain('disabled=""');
    // Save stays disabled until something changes.
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled/);
    expect(html).toContain('프로필 저장');
  });

  it('locks the name with the reason linked by aria-describedby while the bio stays editable', () => {
    const html = render({ penNameSetAt: ago(4 * DAY) });
    const input = html.match(/<input[^>]*name="penName"[^>]*>/)![0];
    expect(input).toContain('disabled=""');
    const describedBy = input.match(/aria-describedby="([^"]+)"/)![1];
    const notice = html.match(new RegExp(`<p id="${describedBy.split(' ')[0]}"[^>]*>([^<]+)</p>`))![1];
    expect(notice).toBe('작가 이름은 14일에 한 번만 바꿀 수 있어요. 10일 뒤에 다시 바꿀 수 있어요.');
    expect(html.match(/<textarea[^>]*>/)![0]).not.toContain('disabled=""');
  });

  it('does not render the confirmation dialog until a name change is submitted', () => {
    expect(render()).not.toContain(PROFILE_COPY.confirmTitle);
  });
});
