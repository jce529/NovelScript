import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { publishChapter } from '../../lib/chapters/actions';
import { assertDisposableRef, disposableRef } from '../helpers/disposable-ref';
import { createTestUser, deleteTestUser, pgPool, signedInClient } from '../helpers/db';

/**
 * Real-DB suite for 0070_verified_paid_publish_gate.sql (AUTH-08).
 *
 * Requires a disposable Supabase project with 0070 applied; assertDisposableRef refuses the shared
 * project. Writes go through PostgREST with a real session, i.e. the path that skips the server action.
 */
describe.skipIf(!disposableRef())('paid publish gate (real DB, 0070)', () => {
  const sql = pgPool(1);
  const userIds: string[] = [];
  const workIds: string[] = [];
  let unverified: { id: string; client: SupabaseClient; workId: string };
  let verified: { id: string; client: SupabaseClient; workId: string };

  async function createAuthor() {
    const user = await createTestUser();
    userIds.push(user.id);
    const workId = randomUUID();
    await sql`insert into works (id, owner_id, title, age_rating) values (${workId}, ${user.id}, '0070 gate', 'all')`;
    workIds.push(workId);
    return { id: user.id, client: await signedInClient(user), workId };
  }

  let order = 0;
  /** Seeds as the table owner (no auth.uid()), like service_role and operations SQL. */
  async function seed(workId: string, published: boolean, price: number | null) {
    const id = randomUUID();
    await sql`insert into chapters (id, work_id, title, order_index, is_published, price_tier)
      values (${id}, ${workId}, 't', ${order++}, ${published}, ${price})`;
    return id;
  }

  async function read(id: string) {
    const [row] = await sql`select is_published, price_tier, title from chapters where id = ${id}`;
    return row;
  }

  const blocked = { code: '42501', message: 'verification_required_for_paid' };

  beforeAll(async () => {
    assertDisposableRef();
    const [trigger] = await sql`select pg_get_triggerdef(oid) as def from pg_trigger
      where tgrelid = 'public.chapters'::regclass and tgname = 'chapters_verified_paid_gate'`;
    // 0051 created the same trigger without a column list.
    if (!trigger?.def.includes('UPDATE OF')) {
      throw new Error('0070_verified_paid_publish_gate.sql is not applied to the disposable DB');
    }
    unverified = await createAuthor();
    verified = await createAuthor();
    await sql`insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
      values (${randomUUID()}, ${verified.id}, ${sql.json({ sub: verified.id })}, 'kakao', now(), now(), now())`;
  }, 120000);

  afterAll(async () => {
    try {
      if (workIds.length) {
        await sql`delete from chapters where work_id = any(${workIds})`;
        await sql`delete from works where id = any(${workIds})`;
      }
      for (const id of userIds) await deleteTestUser(id);
    } finally {
      await sql.end();
    }
  }, 120000);

  it('refuses a direct paid publish from an unverified account and keeps the row unchanged', async () => {
    const id = await seed(unverified.workId, false, null);
    const { error } = await unverified.client.from('chapters').update({ is_published: true, price_tier: 30 }).eq('id', id);
    expect(error).toMatchObject(blocked);
    expect(await read(id)).toMatchObject({ is_published: false, price_tier: null });
  });

  it('refuses the two-step path: save a price on a draft, then publish', async () => {
    const id = await seed(unverified.workId, false, null);
    const price = await unverified.client.from('chapters').update({ price_tier: 30 }).eq('id', id);
    expect(price.error).toBeNull();
    const publish = await unverified.client.from('chapters').update({ is_published: true }).eq('id', id);
    expect(publish.error).toMatchObject(blocked);
    expect(await read(id)).toMatchObject({ is_published: false, price_tier: 30 });
  });

  it('refuses turning a published free chapter paid and changing a paid price', async () => {
    const free = await seed(unverified.workId, true, null);
    const paid = await seed(unverified.workId, true, 10);
    for (const id of [free, paid]) {
      const { error } = await unverified.client.from('chapters').update({ price_tier: 50 }).eq('id', id);
      expect(error).toMatchObject(blocked);
    }
    expect(await read(free)).toMatchObject({ price_tier: null });
    expect(await read(paid)).toMatchObject({ price_tier: 10 });
  });

  it('refuses inserting an already published paid chapter', async () => {
    const claims = JSON.stringify({ sub: unverified.id, role: 'authenticated', aud: 'authenticated' });
    await expect(sql.begin(async (tx) => {
      // As the table owner with the author's claims, so only the trigger can refuse.
      await tx`select set_config('request.jwt.claims', ${claims}, true)`;
      await tx`insert into chapters (work_id, title, order_index, is_published, price_tier)
        values (${unverified.workId}, 't', ${order++}, true, 30)`;
    })).rejects.toMatchObject(blocked);
  });

  it('still lets an unverified account publish free, unpublish and edit an existing paid chapter', async () => {
    const free = await seed(unverified.workId, false, null);
    const paid = await seed(unverified.workId, true, 30);
    const { client } = unverified;
    expect((await client.from('chapters').update({ is_published: true, price_tier: null }).eq('id', free)).error).toBeNull();
    expect((await client.from('chapters').update({ title: 'edited' }).eq('id', paid)).error).toBeNull();
    expect(await read(free)).toMatchObject({ is_published: true, price_tier: null });
    expect(await read(paid)).toMatchObject({ is_published: true, price_tier: 30, title: 'edited' });
    expect((await client.from('chapters').update({ is_published: false }).eq('id', paid)).error).toBeNull();
    expect(await read(paid)).toMatchObject({ is_published: false });
  });

  it('lets a verified account publish and reprice paid chapters', async () => {
    const id = await seed(verified.workId, false, null);
    const { client } = verified;
    expect((await client.from('chapters').update({ is_published: true, price_tier: 30 }).eq('id', id)).error).toBeNull();
    expect((await client.from('chapters').update({ price_tier: 50 }).eq('id', id)).error).toBeNull();
    expect(await read(id)).toMatchObject({ is_published: true, price_tier: 50 });
  });

  it('maps the trigger error to the verification notice in publishChapter', async () => {
    const id = await seed(unverified.workId, false, null);
    const input = { ownerId: unverified.id, chapterId: id };
    expect(await publishChapter(unverified.client, { ...input, priceTier: 30 }))
      .toMatchObject({ ok: false, verificationRequired: true });
    expect(await publishChapter(unverified.client, { ...input, priceTier: null })).toMatchObject({ ok: true });
  });

  it('is not callable by API roles', async () => {
    const [row] = await sql`select has_function_privilege('authenticated', oid, 'execute') as auth,
      has_function_privilege('anon', oid, 'execute') as anon
      from pg_proc where oid = 'public.enforce_verified_for_paid_chapter()'::regprocedure`;
    expect(row).toEqual({ auth: false, anon: false });
  });
});
