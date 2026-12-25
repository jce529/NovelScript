import type postgres from 'postgres';

/**
 * Role-by-role probes for 0076 (work_likes) and 0077 (chapter dates) on a disposable project.
 * Every scenario seeds and probes inside one transaction that is rolled back.
 */
class Rollback extends Error {}
export type Tx = postgres.TransactionSql;
export type Who = 'author' | 'fan' | 'other' | 'anon' | 'oauth' | 'service';

export const ID = {
  author: '76000000-0000-4000-8000-000000000001', fan: '76000000-0000-4000-8000-000000000002',
  other: '76000000-0000-4000-8000-000000000003', work: '76000000-0000-4000-8000-000000000010',
  quiet: '76000000-0000-4000-8000-000000000011', live: '76000000-0000-4000-8000-000000000012',
  draft: '76000000-0000-4000-8000-000000000013', fresh: '76000000-0000-4000-8000-000000000014',
};
export const FIRST = '2026-01-02T03:04:05.000Z';

const SEED = `
  insert into auth.users (id, instance_id, aud, role, email)
    select u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', u || '@novelscript.test'
    from unnest(array['${ID.author}', '${ID.fan}', '${ID.other}']::uuid[]) u;
  insert into works (id, owner_id, title, age_rating) values
    ('${ID.work}', '${ID.author}', '좋아요 작품', 'all'), ('${ID.quiet}', '${ID.author}', '조용한 작품', 'all');
  insert into chapters (id, work_id, title, content, order_index, is_published, published_at) values
    ('${ID.live}', '${ID.work}', '1화', '본문', 0, true, '${FIRST}'),
    ('${ID.draft}', '${ID.work}', '2화', '초고', 1, false, null);
  insert into work_likes (work_id, user_id) values ('${ID.work}', '${ID.fan}'), ('${ID.work}', '${ID.author}');
`;

export async function scenario(sql: postgres.Sql, probe: (tx: Tx) => Promise<void>) {
  await sql.begin(async (tx) => {
    await tx.unsafe(SEED);
    await probe(tx);
    throw new Rollback();
  }).catch((error) => { if (!(error instanceof Rollback)) throw error; });
}

/** Runs `fn` as an API role. A refused statement only rolls back its own savepoint. */
export async function as<T>(tx: Tx, who: Who, fn: (sp: Tx) => Promise<T>): Promise<T> {
  const role = who === 'anon' ? 'anon' : who === 'service' ? 'service_role' : 'authenticated';
  const sub = role !== 'authenticated' ? null : who === 'oauth' ? ID.fan : ID[who as 'author' | 'fan' | 'other'];
  const claims = { role, ...(sub ? { sub } : {}), ...(who === 'oauth' ? { client_id: 'mcp-test-client' } : {}) };
  return tx.savepoint(async (sp) => {
    await sp.unsafe(`select set_config('request.jwt.claims', '${JSON.stringify(claims)}', true),
      set_config('request.jwt.claim.sub', '${sub ?? ''}', true); set local role ${role}`);
    const result = await fn(sp);
    await sp.unsafe(`reset role; select set_config('request.jwt.claims', '', true), set_config('request.jwt.claim.sub', '', true)`);
    return result;
  }) as Promise<T>;
}
