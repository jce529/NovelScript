import Link from 'next/link';
import { BookOpen } from 'lucide-react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { getWorldTree } from '@/lib/world-tree/queries';
import { loadWorldTreePopularity, type WorldTreePopularityResult } from '@/lib/world-tree/metric-adapter';
import { WORLD_TREE_UNAVAILABLE, type ReaderWorldTreeProjection } from '@/lib/world-tree/types';
import { ReaderWorldTreeClient } from '@/components/world-tree/world-tree-client';
import { BUTTON_ROW } from '@/components/ui/button-row';

/**
 * Reader world-tree entry (18-11): the 03-08 work detail `lore` tab and the standalone
 * /works/{workId}/world-tree page share this one loader and panel.
 *
 * Security boundary (fail closed):
 * - Only the server's reader projection ever reaches a reader surface. get_world_tree answers an
 *   owner/admin viewer with the full projection, so for them the loader asks again with
 *   p_reader_preview (the same DB reader projection); anything that is still not a reader
 *   projection is an error, never rendered.
 * - The work in the URL may be a branch: the RPC resolves its world/root on the server. Private
 *   ancestors are identity-free broken-branch stubs; this file never maps keys back to ids.
 * - Unpublished/draft/deleted/blinded entries are `unavailable` (same as a missing work).
 * - Fruit size comes from the single WTREE-08 temporary adapter (feed proxy, not completion).
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const WORLD_TREE_TAB_COPY = Object.freeze({
  expand: '크게 보기',
  unavailable: '아직 세계수에 보일 작품이 없어요.',
  manage: '세계관 설정에서 전체 보기',
  comingSoonTitle: '세계관 준비 중',
  comingSoonBody: '곧 이 작품의 세계관을 만나보실 수 있어요.',
});

export type ReaderWorldTreeLoad =
  | {
      status: 'ok';
      projection: ReaderWorldTreeProjection;
      metricResult: WorldTreePopularityResult | null;
      /** The session user is the owner (studio link only; the projection is still the reader one). */
      viewerManages: boolean;
    }
  | { status: 'unavailable' }
  | { status: 'error' };

async function loadMetrics(supabase: SupabaseClient, projection: ReaderWorldTreeProjection): Promise<WorldTreePopularityResult | null> {
  try {
    return await loadWorldTreePopularity(supabase, projection.nodes);
  } catch {
    return null;
  }
}

/** Reader projection + metrics for one entry work. Never returns an owner/admin projection. */
export async function loadReaderWorldTree(supabase: SupabaseClient, workId: string): Promise<ReaderWorldTreeLoad> {
  if (typeof workId !== 'string' || !UUID_RE.test(workId)) return { status: 'unavailable' };

  const first = await getWorldTree(supabase, { workId });
  if (!first.ok) return { status: 'error' };
  if (first.status === 'unavailable') return { status: 'unavailable' };

  let projection: ReaderWorldTreeProjection;
  let viewerManages = false;
  if (first.mode === 'reader') {
    projection = first.projection;
  } else {
    // Owner/admin on a reader surface: re-ask the DB for its reader projection.
    const again = await getWorldTree(supabase, { workId, readerPreview: true });
    if (!again.ok) return { status: 'error' };
    if (again.status === 'unavailable') return { status: 'unavailable' };
    if (again.mode !== 'reader' || again.projection.audience !== 'reader') return { status: 'error' };
    projection = again.projection;
    viewerManages = first.mode === 'owner';
  }
  if (projection.audience !== 'reader') return { status: 'error' };

  const metricResult = await loadMetrics(supabase, projection);
  return { status: 'ok', projection, metricResult, viewerManages };
}

const linkClass =
  'inline-flex min-h-11 items-center rounded-lg border border-border px-3 text-sm font-medium hover:bg-muted';

/** Presentational panel for a loaded result (shared by the tab and the standalone page). */
export function WorldTreeReaderPanel({ workId, load, expanded = false }: { workId: string; load: ReaderWorldTreeLoad; expanded?: boolean }) {
  if (load.status === 'unavailable') {
    return (
      <p role="status" className="rounded-xl border border-border p-4 text-sm text-muted-foreground">
        {WORLD_TREE_TAB_COPY.unavailable}
      </p>
    );
  }
  if (load.status === 'error') {
    return <ReaderWorldTreeClient projection={WORLD_TREE_UNAVAILABLE} metricResult={null} />;
  }
  return (
    <div className="flex flex-col gap-3" data-part="world-tree-tab">
      {!expanded || load.viewerManages ? (
        <div className={`${BUTTON_ROW} ml-auto`}>
          {load.viewerManages ? (
            <Link href={`/studio/${workId}/world`} className={linkClass}>
              {WORLD_TREE_TAB_COPY.manage}
            </Link>
          ) : null}
          {!expanded ? (
            <Link href={`/works/${workId}/world-tree`} className={linkClass}>
              {WORLD_TREE_TAB_COPY.expand}
            </Link>
          ) : null}
        </div>
      ) : null}
      <ReaderWorldTreeClient projection={load.projection} metricResult={load.metricResult} />
    </div>
  );
}

/** True when the reader projection shows more than one work, or a broken-branch stub. */
export function hasWorldBranches(projection: ReaderWorldTreeProjection): boolean {
  let works = 0;
  for (const node of projection.nodes) {
    if (node.nodeType === 'broken') return true;
    if (node.nodeType === 'work') works += 1;
  }
  return works > 1;
}

/** Lore-tab empty state, the same shape as the reviews tab (BUG 18-03, 2026-12-22 decision). */
function LoreComingSoon() {
  return (
    <div role="status" className="flex flex-col items-center gap-2 py-16 text-center" data-part="lore-coming-soon">
      <BookOpen className="size-6 text-muted-foreground" aria-hidden />
      <h3 className="text-xl font-semibold">{WORLD_TREE_TAB_COPY.comingSoonTitle}</h3>
      <p className="text-muted-foreground">{WORLD_TREE_TAB_COPY.comingSoonBody}</p>
    </div>
  );
}

/**
 * 03-08 lore slot content: session client -> reader projection -> metric adapter -> view.
 * Until the lore wiki (Phase 36) exists, a work with no branches (or no tree) shows
 * "세계관 준비 중" instead of a one-node tree; the standalone large view is unchanged.
 */
export async function WorldTreeTab({ workId }: { workId: string }) {
  const supabase = (await createClient()) as unknown as SupabaseClient;
  const load = await loadReaderWorldTree(supabase, workId);
  if (load.status === 'unavailable' || (load.status === 'ok' && !hasWorldBranches(load.projection))) {
    return <LoreComingSoon />;
  }
  return <WorldTreeReaderPanel workId={workId} load={load} />;
}
