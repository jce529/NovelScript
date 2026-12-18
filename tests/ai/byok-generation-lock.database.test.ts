import { afterAll, describe, expect, it } from 'vitest';
import { createTestUser, deleteTestUser, pgPool, anonClient, adminClient } from '../helpers/db';

// Phase 11 BUG-02: independent connections against committed state, so the BYOK key lease really races.
describe.skipIf(!process.env.SUPABASE_DB_URL)('byok_generation_locks lease RPCs', () => {
  const sql = pgPool(6);
  const users: string[] = [];

  afterAll(async () => {
    await sql.end();
    for (const id of users) await deleteTestUser(id).catch(() => {});
  });

  async function owner() {
    const user = await createTestUser();
    users.push(user.id);
    return user.id;
  }

  const acquire = (ownerId: string, key: string, token: string, ttl = 60) =>
    sql`select acquire_byok_generation_lock(${ownerId}::uuid, ${key}::text, ${token}::uuid, ${ttl}::int) as ok`
      .then((r) => r[0].ok as boolean);
  const release = (ownerId: string, key: string, token: string) =>
    sql`select release_byok_generation_lock(${ownerId}::uuid, ${key}::text, ${token}::uuid) as ok`
      .then((r) => r[0].ok as boolean);

  it('lets exactly one of many concurrent acquirers hold the lease for the same owner and key', async () => {
    const id = await owner();
    const key = crypto.randomUUID();
    const results = await Promise.all(Array.from({ length: 5 }, () => acquire(id, key, crypto.randomUUID())));
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it('does not block different keys for the same owner or the same key for another owner', async () => {
    const a = await owner();
    const b = await owner();
    const key1 = crypto.randomUUID();
    const key2 = crypto.randomUUID();
    expect(await Promise.all([
      acquire(a, key1, crypto.randomUUID()),
      acquire(a, key2, crypto.randomUUID()),
      acquire(b, key1, crypto.randomUUID()),
    ])).toEqual([true, true, true]);
  });

  it('frees the key after release and ignores a wrong token', async () => {
    const id = await owner();
    const key = crypto.randomUUID();
    const holder = crypto.randomUUID();
    expect(await acquire(id, key, holder)).toBe(true);
    expect(await release(id, key, crypto.randomUUID())).toBe(false);
    expect(await acquire(id, key, crypto.randomUUID())).toBe(false);
    expect(await release(id, key, holder)).toBe(true);
    expect(await acquire(id, key, crypto.randomUUID())).toBe(true);
  });

  it('takes over an expired lease and the old owner cannot release the new one', async () => {
    const id = await owner();
    const key = crypto.randomUUID();
    const oldHolder = crypto.randomUUID();
    const newHolder = crypto.randomUUID();
    expect(await acquire(id, key, oldHolder)).toBe(true);
    await sql`
      update byok_generation_locks
         set expires_at = now() - interval '1 second'
       where owner_id = ${id} and idempotency_key = ${key}
    `;
    expect(await acquire(id, key, newHolder)).toBe(true);
    expect(await release(id, key, oldHolder)).toBe(false);
    expect(await acquire(id, key, crypto.randomUUID())).toBe(false);
    expect(await release(id, key, newHolder)).toBe(true);
  });

  it('rejects invalid arguments', async () => {
    const id = await owner();
    await expect(acquire(id, crypto.randomUUID(), crypto.randomUUID(), 0)).rejects.toThrow(/invalid_lock_arguments/);
    await expect(acquire(id, '', crypto.randomUUID(), 60)).rejects.toThrow(/invalid_lock_arguments/);
    await expect(acquire(id, 'x'.repeat(201), crypto.randomUUID(), 60)).rejects.toThrow(/invalid_lock_arguments/);
  });

  it('is not callable by anon or authenticated roles', async () => {
    const id = await owner();
    const key = crypto.randomUUID();
    for (const role of ['anon', 'authenticated']) {
      await expect(sql.begin(async (tx) => {
        await tx.unsafe(`set local role ${role}`);
        await tx`select acquire_byok_generation_lock(${id}::uuid, ${key}::text, ${crypto.randomUUID()}::uuid, 60)`;
      })).rejects.toThrow(/permission denied/);
      await expect(sql.begin(async (tx) => {
        await tx.unsafe(`set local role ${role}`);
        await tx`select release_byok_generation_lock(${id}::uuid, ${key}::text, ${crypto.randomUUID()}::uuid)`;
      })).rejects.toThrow(/permission denied/);
    }
    const { error } = await anonClient().rpc('acquire_byok_generation_lock', {
      p_owner_id: id, p_idempotency_key: key, p_owner_token: crypto.randomUUID(), p_ttl_seconds: 60,
    });
    expect(error).not.toBeNull();
  });

  it('is callable by the service role through the API', async () => {
    const id = await owner();
    const key = crypto.randomUUID();
    const token = crypto.randomUUID();
    const admin = adminClient();
    const { data, error } = await admin.rpc('acquire_byok_generation_lock', {
      p_owner_id: id, p_idempotency_key: key, p_owner_token: token, p_ttl_seconds: 60,
    });
    expect(error).toBeNull();
    expect(data).toBe(true);
    const { data: released, error: releaseError } = await admin.rpc('release_byok_generation_lock', {
      p_owner_id: id, p_idempotency_key: key, p_owner_token: token,
    });
    expect(releaseError).toBeNull();
    expect(released).toBe(true);
  });
});
