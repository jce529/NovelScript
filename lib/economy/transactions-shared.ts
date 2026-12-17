/**
 * 31-02: client-safe constants and types of the economy transaction list (the loader is server-only
 * `transactions.ts`, which re-exports these).
 */

export const TRANSACTION_PAGE_SIZE = 50;

export type TransactionFilter = 'all' | 'spend' | 'topup' | 'credit';
export const TRANSACTION_FILTERS: readonly TransactionFilter[] = ['all', 'spend', 'topup', 'credit'];
export const TRANSACTION_FILTER_LABEL: Record<TransactionFilter, string> = {
  all: '전체',
  spend: '소모',
  topup: '충전',
  credit: '작가 크레딧',
};

export function parseTransactionFilter(value: string | string[] | undefined | null): TransactionFilter {
  return typeof value === 'string' && (TRANSACTION_FILTERS as readonly string[]).includes(value)
    ? (value as TransactionFilter)
    : 'all';
}

export type TransactionKind = 'spend' | 'topup' | 'credit' | 'refund' | 'other';
export type TransactionCategory = '소모' | '충전' | '작가 크레딧' | '기타';

export type TransactionRow = {
  key: string;
  kind: TransactionKind;
  category: TransactionCategory;
  /** KST `YYYY-MM-DD HH:mm` (credit groups: `YYYY-MM-DD 00:00`). */
  at: string;
  label: string;
  work: string | null;
  model: string | null;
  delta: number;
  /** null = `—` (credit day groups). */
  balanceAfter: number | null;
};
