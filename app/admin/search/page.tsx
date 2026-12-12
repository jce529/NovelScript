import { requireAdminPage } from '@/lib/admin/auth';
import {
  DEFAULT_FEATURED_SLOTS,
  MODERATION_LIST_LIMIT,
  SEARCH_OPS_COPY,
  isValidSlots,
  mapFeaturedRows,
  mapModerationRows,
} from '@/lib/admin/search-operations';
import { SearchOperations } from '@/components/admin/search-operations';

/**
 * /admin/search 검색어 운영 (SEARCH-02, D-04/D-05). The admin layout already guards the
 * route, but this loader re-authorizes on its own and reads through the privileged client
 * it returns. Load failures go to app/admin/error.tsx (retry).
 */
export default async function AdminSearchOperationsPage() {
  const { admin } = await requireAdminPage();

  const [settingsRes, featuredRes, moderationRes] = await Promise.all([
    admin.from('search_settings').select('featured_slots').maybeSingle(),
    admin.from('search_featured_terms').select('term, position').order('position'),
    admin.rpc('list_search_term_moderation', { p_limit: MODERATION_LIST_LIMIT }),
  ]);
  if (settingsRes.error || featuredRes.error || moderationRes.error) {
    throw new Error('admin_search_operations_unavailable');
  }
  const featured = mapFeaturedRows(featuredRes.data);
  const moderation = mapModerationRows(moderationRes.data);
  if (!featured || !moderation) throw new Error('admin_search_operations_unavailable');
  const rawSlots = (settingsRes.data as { featured_slots?: unknown } | null)?.featured_slots;
  const featuredSlots = isValidSlots(rawSlots) ? rawSlots : DEFAULT_FEATURED_SLOTS;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-lg font-semibold">{SEARCH_OPS_COPY.title}</h1>
      <SearchOperations featuredSlots={featuredSlots} featured={featured} moderation={moderation} />
    </div>
  );
}
