import { RefundQueue } from '@/components/admin/refund-queue';
import { requireAdminPage } from '@/lib/admin/auth';
import { loadRefundQueue } from '@/lib/admin/refunds';

/** /admin/refunds (Phase 05 BUG-02). Load failures go to app/admin/error.tsx (retry). */
export default async function AdminRefundsPage() {
  const { admin } = await requireAdminPage();
  const { requests, shortfalls } = await loadRefundQueue(admin);
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-lg font-semibold">환불</h1>
      <RefundQueue requests={requests} shortfalls={shortfalls} />
    </div>
  );
}
