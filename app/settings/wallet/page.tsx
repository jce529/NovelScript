import { WalletSummary } from '@/components/settings/wallet-summary';
import { getEconomySummary } from '@/lib/economy/summary';
import { loadContentRefunds, loadWalletOrders } from '@/lib/payments/wallet-orders';
import { getSettingsViewer } from '@/lib/settings/viewer';

export const metadata = { title: '지갑 · 설정' };

/** 32-05 (D-09): wallet summary under the settings shell (h2 cards only). */
export default async function SettingsWalletPage() {
  const { supabase, user, role } = await getSettingsViewer();
  const empty = { balance: null, authorCreditThisPeriod: null, spendThisPeriod: null, topUpThisPeriod: null };
  const [month, all] = await Promise.all([
    getEconomySummary(supabase, { userId: user.id, period: 'this_month' }).catch(() => empty),
    role === 'writer'
      ? getEconomySummary(supabase, { userId: user.id, period: 'all' }).catch(() => empty)
      : Promise.resolve(empty),
  ]);
  const [orders, contentRefunds] = await Promise.all([
    loadWalletOrders(supabase, user.id, month.balance),
    loadContentRefunds(supabase, user.id),
  ]);

  return (
    <WalletSummary
      role={role}
      balance={month.balance}
      spendThisMonth={month.spendThisPeriod}
      authorCreditTotal={all.authorCreditThisPeriod}
      orders={orders}
      contentRefunds={contentRefunds}
    />
  );
}
