import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import { adminClient, createTestUser, deleteTestUser, signedInClient } from '../helpers/db';
import { assertDisposableRef, disposableRef } from '../helpers/disposable-ref';
import { upgradeToWriter } from '../../lib/auth/writer';

// Disposable DB only (32-04): the ref guard runs before any connection. A skip is not a pass.
const ready = Boolean(disposableRef() && process.env.SUPABASE_DB_URL
  && process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);

describe.skipIf(!ready)('upgradeToWriter', () => {
  beforeAll(() => {
    assertDisposableRef();
  });
  const supabase = ready ? adminClient() : (null as unknown as ReturnType<typeof adminClient>);
  const users: string[] = [];
  // pen_name is globally unique in the shared DB; a fixed name collides with rows left by an interrupted run.
  const uniq = () => crypto.randomUUID().slice(0, 6);

  afterAll(async () => {
    for (const id of users) {
      await deleteTestUser(id).catch(() => {});
    }
  });

  it('flips a reader account to writer and sets pen_name/pen_name_bio/pen_name_set_at', async () => {
    const penName = `테스트작가${uniq()}`;
    const user = await createTestUser();
    users.push(user.id);

    const result = await upgradeToWriter(supabase, {
      userId: user.id,
      penName,
      bio: '안녕하세요',
    });

    expect(result.ok).toBe(true);

    const { data: profile } = await supabase
      .from('profiles')
      .select('role, pen_name, pen_name_bio, pen_name_set_at')
      .eq('id', user.id)
      .single();

    expect(profile?.role).toBe('writer');
    expect(profile?.pen_name).toBe(penName);
    expect(profile?.pen_name_bio).toBe('안녕하세요');
    expect(profile?.pen_name_set_at).not.toBeNull();
  });

  it('converts through a signed-in session after 0066 (no pen_name_set_at grant needed)', async () => {
    const user = await createTestUser();
    users.push(user.id);
    const client = await signedInClient(user);
    const before = Date.now();
    const result = await upgradeToWriter(client, { userId: user.id, penName: `세션작가${uniq()}` });
    expect(result).toEqual({ ok: true });
    const { data: profile } = await supabase
      .from('profiles').select('role, pen_name_set_at').eq('id', user.id).single();
    expect(profile?.role).toBe('writer');
    expect(new Date(profile!.pen_name_set_at as string).getTime()).toBeGreaterThan(before - 5 * 60_000);
  });

  it('rejects a second conversion attempt on an already-writer account', async () => {
    const user = await createTestUser();
    const firstName = `첫필명${uniq()}`;
    users.push(user.id);

    const first = await upgradeToWriter(supabase, { userId: user.id, penName: firstName });
    expect(first.ok).toBe(true);

    const second = await upgradeToWriter(supabase, { userId: user.id, penName: `두번째${uniq()}` });
    expect(second.ok).toBe(false);

    const { data: profile } = await supabase
      .from('profiles')
      .select('pen_name')
      .eq('id', user.id)
      .single();

    // Pen name from the first (successful) conversion must be unchanged.
    expect(profile?.pen_name).toBe(firstName);
  });

  it('rejects pen names shorter than 2 or longer than 20 characters', async () => {
    const user = await createTestUser();
    users.push(user.id);

    const tooShort = await upgradeToWriter(supabase, { userId: user.id, penName: 'a' });
    expect(tooShort.ok).toBe(false);

    const tooLong = await upgradeToWriter(supabase, {
      userId: user.id,
      penName: 'a'.repeat(21),
    });
    expect(tooLong.ok).toBe(false);
  });

  it('allows exactly one of two concurrent same-pen-name-different-case submissions to succeed (D-05)', async () => {
    const userA = await createTestUser();
    const userB = await createTestUser();
    users.push(userA.id, userB.id);

    const sharedPenName = `동시성테스트${Date.now()}`;

    const [resultA, resultB] = await Promise.all([
      upgradeToWriter(supabase, { userId: userA.id, penName: sharedPenName.toLowerCase() }),
      upgradeToWriter(supabase, { userId: userB.id, penName: sharedPenName.toUpperCase() }),
    ]);

    const results = [resultA, resultB];
    const succeeded = results.filter((r) => r.ok);
    const failed = results.filter((r) => !r.ok);

    expect(succeeded.length).toBe(1);
    expect(failed.length).toBe(1);
    expect(failed[0].error).toBeDefined();
  });
});
