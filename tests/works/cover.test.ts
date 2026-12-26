import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

vi.mock('server-only', () => ({}));
const mocks = vi.hoisted(() => ({ access: vi.fn(), getWork: vi.fn() }));
vi.mock('@/lib/auth/write-access', async (original) => ({
  ...(await original<typeof import('@/lib/auth/write-access')>()), checkWriteAccess: mocks.access,
}));
vi.mock('@/lib/works/actions', () => ({ getWork: mocks.getWork }));

import { WorkCover } from '@/components/works/work-cover';
import { inspectCoverImage } from '@/lib/works/cover-image';
import { coverObjectPath, removeCoverObject, resetWorkCover, uploadWorkCover } from '@/lib/works/cover';
import { COVER_ERRORS, COVER_MAX_BYTES, coverCrop, coverFileError } from '@/lib/works/cover-rules';

const OWNER = '10000000-0000-4000-8000-000000000001';
const WORK = '20000000-0000-4000-8000-000000000001';
const FILE = '30000000-0000-4000-8000-000000000001';
const BASE = 'https://db.example/storage/v1/object/public/work-covers/';
const OLD_URL = `${BASE}${WORK}/${FILE}.png`;

function png(width: number, height: number) {
  const b = Buffer.alloc(60);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b);
  b.write('IHDR', 12, 'latin1');
  b.writeUInt32BE(width, 16);
  b.writeUInt32BE(height, 20);
  return b;
}
function jpeg(width: number, height: number) {
  const b = Buffer.alloc(40);
  Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08]).copy(b);
  b.writeUInt16BE(height, 13);
  b.writeUInt16BE(width, 15);
  return b;
}
function webp(width: number, height: number) {
  const b = Buffer.alloc(40);
  b.write('RIFF', 0, 'latin1');
  b.write('WEBPVP8X', 8, 'latin1');
  b.writeUIntLE(width - 1, 24, 3);
  b.writeUIntLE(height - 1, 27, 3);
  return b;
}

describe('cover file rules', () => {
  it.each([['png', png(900, 1200)], ['jpg', jpeg(900, 1200)], ['webp', webp(900, 1200)]])('reads %s from its bytes', (extension, bytes) => {
    expect(inspectCoverImage(bytes)).toEqual({ ok: true, info: expect.objectContaining({ extension, width: 900, height: 1200 }) });
  });

  it('refuses other content whatever it is called, wrong ratios and large files', () => {
    for (const text of ['<svg xmlns="http://www.w3.org/2000/svg"></svg>', '<html><script>1</script></html>', 'GIF89a', '']) {
      expect(inspectCoverImage(Buffer.from(text.padEnd(64)))).toEqual({ ok: false, error: COVER_ERRORS.type });
    }
    expect(inspectCoverImage(png(1200, 900))).toEqual({ ok: false, error: COVER_ERRORS.ratio });
    expect(inspectCoverImage(png(9000, 12000))).toEqual({ ok: false, error: COVER_ERRORS.unreadable });
    expect(inspectCoverImage(new Uint8Array(COVER_MAX_BYTES + 1))).toEqual({ ok: false, error: COVER_ERRORS.size });
  });

  it('checks the picked file and crops the middle to 3:4', () => {
    expect(coverFileError({ type: 'image/gif', size: 10 })).toBe(COVER_ERRORS.type);
    expect(coverFileError({ type: 'image/png', size: COVER_MAX_BYTES + 1 })).toBe(COVER_ERRORS.size);
    expect(coverFileError({ type: 'image/png', size: COVER_MAX_BYTES })).toBeNull();
    expect(coverCrop(1200, 1200)).toEqual({ x: 150, y: 0, width: 900, height: 1200 });
    expect(coverCrop(900, 1600)).toEqual({ x: 0, y: 200, width: 900, height: 1200 });
  });
});

function admin({ rpcError = null as { message: string } | null, uploadError = null as { message: string } | null } = {}) {
  const upload = vi.fn(async () => ({ error: uploadError }));
  const remove = vi.fn(async () => ({ error: null }));
  const rpc = vi.fn(async () => ({ data: OLD_URL, error: rpcError }));
  const from = vi.fn(() => ({ upload, remove, getPublicUrl: (path: string) => ({ data: { publicUrl: BASE + path } }) }));
  return { client: { rpc, storage: { from } } as unknown as SupabaseClient, upload, remove, rpc };
}
const session = {} as SupabaseClient;

describe('cover service', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.access.mockResolvedValue({ ok: true });
    mocks.getWork.mockResolvedValue({ id: WORK });
  });

  it('uploads under the work folder, saves the URL and removes the old file', async () => {
    const a = admin();
    const result = await uploadWorkCover(session, a.client, { ownerId: OWNER, workId: WORK, bytes: png(900, 1200) });
    const [path, , options] = a.upload.mock.calls[0] as unknown as [string, unknown, { contentType: string }];
    expect(path).toMatch(new RegExp(`^${WORK}/[0-9a-f-]{36}\\.png$`));
    expect(options.contentType).toBe('image/png');
    expect(a.rpc).toHaveBeenCalledWith('set_work_cover', { p_owner_id: OWNER, p_work_id: WORK, p_cover_url: BASE + path });
    expect(a.remove).toHaveBeenCalledWith([`${WORK}/${FILE}.png`]);
    expect(result).toEqual({ ok: true, coverImageUrl: BASE + path });
  });

  it('touches no storage for someone else\'s work, a suspended writer or a bad file', async () => {
    const a = admin();
    const input = { ownerId: OWNER, workId: WORK, bytes: png(900, 1200) };
    mocks.getWork.mockResolvedValueOnce(null);
    expect((await uploadWorkCover(session, a.client, input)).ok).toBe(false);
    mocks.access.mockResolvedValueOnce({ ok: false, code: 'suspended', error: '정지' });
    expect((await resetWorkCover(session, a.client, input)).ok).toBe(false);
    expect((await uploadWorkCover(session, a.client, { ...input, bytes: Buffer.from('x'.repeat(64)) })).ok).toBe(false);
    expect(a.upload).not.toHaveBeenCalled();
    expect(a.rpc).not.toHaveBeenCalled();
  });

  it('removes the new file when the URL cannot be saved', async () => {
    const a = admin({ rpcError: { message: 'boom' } });
    expect((await uploadWorkCover(session, a.client, { ownerId: OWNER, workId: WORK, bytes: png(900, 1200) })).ok).toBe(false);
    expect(a.remove).toHaveBeenCalledWith([(a.upload.mock.calls[0] as unknown[])[0]]);
  });

  it('resets to the default cover', async () => {
    const a = admin();
    expect(await resetWorkCover(session, a.client, { ownerId: OWNER, workId: WORK })).toEqual({ ok: true, coverImageUrl: null });
    expect(a.remove).toHaveBeenCalledWith([`${WORK}/${FILE}.png`]);
  });

  it('deletes only files of our bucket', async () => {
    const a = admin();
    for (const url of [null, 'https://x/cover.png', `${BASE}../secret/${FILE}.png`]) {
      expect(coverObjectPath(url)).toBeNull();
      await removeCoverObject(a.client, url);
    }
    expect(a.remove).not.toHaveBeenCalled();
  });
});

describe('WorkCover', () => {
  it('draws the title and pen name without an uploaded cover', () => {
    const html = renderToStaticMarkup(createElement(WorkCover, { title: '검은 등대', coverImageUrl: null, authorName: '은하수', genre: '무협' }));
    expect(html).toContain('검은 등대');
    expect(html).toContain('은하수');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('표지 없음');
  });

  it('shows the uploaded image instead', () => {
    const html = renderToStaticMarkup(createElement(WorkCover, { title: '검은 등대', coverImageUrl: OLD_URL }));
    expect(html).toContain(`src="${OLD_URL}"`);
    expect(html).toContain('alt="검은 등대 표지"');
    expect(html).not.toContain('work-cover-default');
  });
});
