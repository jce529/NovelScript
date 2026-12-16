import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/app/settings/writer/works/actions', () => ({
  saveDefaultCommentsEnabledAction: vi.fn(),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

interface Calls {
  eq: Array<[string, unknown]>;
  is: Array<[string, unknown]>;
  order: Array<[string, unknown]>;
  limit: number[];
}
let calls: Calls;
let worksResult: { data: unknown[] | null; error: unknown };
let profileResult: { data: { default_comments_enabled: boolean } | null };

function worksBuilder() {
  const b: Record<string, unknown> = {};
  b.select = () => b;
  b.eq = (k: string, v: unknown) => (calls.eq.push([k, v]), b);
  b.is = (k: string, v: unknown) => (calls.is.push([k, v]), b);
  b.order = (k: string, o: unknown) => (calls.order.push([k, o]), b);
  b.limit = (n: number) => (calls.limit.push(n), Promise.resolve(worksResult));
  return b;
}

vi.mock('@/lib/settings/viewer', () => ({
  getWriterSettingsViewer: async () => ({
    user: { id: 'u1' },
    role: 'writer',
    supabase: {
      from: (table: string) =>
        table === 'works'
          ? worksBuilder()
          : { select: () => ({ eq: () => ({ maybeSingle: async () => profileResult }) }) },
    },
  }),
}));

import { renderToStaticMarkup } from 'react-dom/server';
import WriterWorksSettingsPage from '../../app/settings/writer/works/page';

async function render() {
  return renderToStaticMarkup(await WriterWorksSettingsPage());
}

beforeEach(() => {
  calls = { eq: [], is: [], order: [], limit: [] };
  worksResult = { data: [], error: null };
  profileResult = { data: { default_comments_enabled: true } };
});

describe('writer works settings page', () => {
  it('lists owned works with real title, serial_status badge and the per-work settings link', async () => {
    worksResult = {
      data: [
        { id: 'w1', title: '첫 작품', serial_status: 'ongoing' },
        { id: 'w2', title: '두 번째', serial_status: 'completed' },
      ],
      error: null,
    };
    const html = await render();
    expect(html).toContain('첫 작품');
    expect(html).toContain('연재 중');
    expect(html).toContain('완결');
    expect(html).toContain('href="/studio/w1/settings"');
    expect(html).toContain('href="/studio/w2/settings"');
    expect(html).not.toContain('세계관 공개');
    expect(html).not.toContain('아직 작품이 없어요.');
    expect(calls.eq).toContainEqual(['owner_id', 'u1']);
    expect(calls.is).toContainEqual(['deleted_at', null]);
    expect(calls.order).toContainEqual(['updated_at', { ascending: false }]);
    expect(html).toContain('role="switch"');
    expect(html).toContain('기존 작품은 각 작품 설정에서 바꿔요.');
  });

  it('shows the empty state with the existing new-work entry', async () => {
    const html = await render();
    expect(html).toContain('아직 작품이 없어요.');
    expect(html).toContain('첫 작품을 만들면 여기에 모여요.');
    expect(html).toContain('href="/studio/works/new"');
  });

  it('caps at 50 and links to the studio when more exist', async () => {
    worksResult = {
      data: Array.from({ length: 51 }, (_, i) => ({ id: `w${i}`, title: `작품${i}`, serial_status: 'ongoing' })),
      error: null,
    };
    const html = await render();
    expect(html.match(/작품 설정<\/a>/g)).toHaveLength(50);
    expect(html).toContain('전체 작품은 스튜디오에서 볼 수 있어요.');
    expect(html).toContain('href="/studio"');
  });

  it('shows an error with retry when the works query fails', async () => {
    worksResult = { data: null, error: { message: 'boom' } };
    const html = await render();
    expect(html).toContain('작품 목록을 불러오지 못했어요.');
    expect(html).toContain('다시 시도');
  });

  it('reflects the saved default (off)', async () => {
    profileResult = { data: { default_comments_enabled: false } };
    const html = await render();
    expect(html).toContain('aria-checked="false"');
    expect(html).toContain('꺼짐');
  });
});
