import { describe, it, expect, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { toggleSubscription, getSubscriptionState } from '../../lib/reader/subscriptions';

const UID = '11111111-1111-4111-8111-111111111111';
const WID = '22222222-2222-4222-8222-222222222222';

function makeClient(opts: { access?: unknown; toggle?: { data?: unknown; error?: { message: string } }; row?: unknown }) {
  const rpc = vi.fn(async (name: string) => {
    if (name === 'get_write_access') return { data: opts.access ?? { can_write: true, reason: 'ok' }, error: null };
    return { data: opts.toggle?.data ?? null, error: opts.toggle?.error ?? null };
  });
  const maybeSingle = vi.fn(async () => ({ data: opts.row ?? null, error: null }));
  const chain: Record<string, unknown> = {};
  chain.select = vi.fn(() => chain);
  chain.eq = vi.fn(() => chain);
  chain.maybeSingle = maybeSingle;
  const from = vi.fn(() => chain);
  return { client: { rpc, from } as unknown as SupabaseClient, rpc, from, chain };
}

describe('toggleSubscription / getSubscriptionState (22-04, D-02)', () => {
  it('calls toggle_work_subscriptions and returns the notify state it reports', async () => {
    const { client, rpc } = makeClient({ toggle: { data: false } });
    expect(await toggleSubscription(client, { workId: WID, userId: UID })).toEqual({ subscribed: false });
    expect(rpc).toHaveBeenCalledWith('toggle_work_subscriptions', { p_work_id: WID });
  });

  it('refuses a suspended account without calling the RPC and reports the current notify', async () => {
    const { client, rpc } = makeClient({ access: { can_write: false, reason: 'permanent_suspension' }, row: { notify: false } });
    const result = await toggleSubscription(client, { workId: WID, userId: UID });
    expect(result.denied?.code).toBe('write_suspended');
    expect(result.subscribed).toBe(false);
    expect(rpc).not.toHaveBeenCalledWith('toggle_work_subscriptions', expect.anything());
  });

  it('maps DB write_access_denied to a safe denial and hides other DB errors', async () => {
    const denied = makeClient({ toggle: { error: { message: 'write_access_denied' } } });
    expect((await toggleSubscription(denied.client, { workId: WID, userId: UID })).denied?.code).toBe('write_forbidden');
    const broken = makeClient({ toggle: { error: { message: 'relation "x" does not exist' } } });
    const r = await toggleSubscription(broken.client, { workId: WID, userId: UID });
    expect(r.error).toBe('알림 설정을 변경하지 못했어요.');
    expect(r.error).not.toContain('relation');
  });

  it('rejects a malformed RPC payload instead of guessing', async () => {
    const { client } = makeClient({ toggle: { data: 'yes' } });
    expect(await toggleSubscription(client, { workId: WID, userId: UID })).toEqual({ error: '알림 설정을 변경하지 못했어요.' });
  });

  it('getSubscriptionState reads notify, not row existence', async () => {
    const off = makeClient({ row: { notify: false } });
    expect(await getSubscriptionState(off.client, { workId: WID, userId: UID })).toBe(false);
    expect(off.chain.select).toHaveBeenCalledWith('notify');
    const on = makeClient({ row: { notify: true } });
    expect(await getSubscriptionState(on.client, { workId: WID, userId: UID })).toBe(true);
    expect(await getSubscriptionState(makeClient({}).client, { workId: WID, userId: UID })).toBe(false);
  });
});
