import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { dbFailure } from '../errors/db-failure';
import { checkWriteAccess, writeDenial, type WriteDenialCode } from '../auth/write-access';

/** D-16: fixed set, must match the reports.reason_category check constraint in
 * 0081_work_covers.sql verbatim. Single source of truth — UI plans (03-06/03-07) import
 * this for their <Select> options rather than retyping the list. */
export const REPORT_CATEGORIES = ['내용 불일치/표절', '혐오·유해 콘텐츠', '부적절한 표지', '스팸/광고', '기타'] as const;
const COVER_CATEGORY = '부적절한 표지';

/** A-16: 표지는 작품에만 있으므로 회차 신고에는 표지 사유가 없다. */
export function reportCategoriesFor(chapterId: string | null): string[] {
  return REPORT_CATEGORIES.filter((category) => chapterId === null || category !== COVER_CATEGORY);
}

const reportSchema = z.object({
  workId: z.string().uuid(),
  chapterId: z.string().uuid().nullable(),
  reasonCategory: z.enum(REPORT_CATEGORIES),
  detail: z.string().trim().optional().nullable(),
}).refine((v) => v.reasonCategory !== '기타' || Boolean(v.detail && v.detail.length > 0), {
  message: '상세 내용을 입력해주세요.',
  path: ['detail'],
}).refine((v) => reportCategoriesFor(v.chapterId).includes(v.reasonCategory), {
  message: '신고 사유를 다시 골라 주세요.',
  path: ['reasonCategory'],
});

export interface ReportMutationResult {
  ok: boolean;
  error?: string;
  reportId?: string;
  code?: WriteDenialCode;
}

/** READ-05/D-16/D-17: login-gated (caller must supply a real reporterId from the
 * session — never derive it from client input). chapterId null = work-level report. */
export async function submitReport(
  supabase: SupabaseClient,
  input: { reporterId: string; workId: string; chapterId: string | null; reasonCategory: string; detail?: string | null }
): Promise<ReportMutationResult> {
  const parsed = reportSchema.safeParse({
    workId: input.workId, chapterId: input.chapterId,
    reasonCategory: input.reasonCategory, detail: input.detail,
  });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? '신고를 접수하지 못했어요.' };
  }
  const access = await checkWriteAccess(supabase, input.reporterId);
  if (!access.ok) return writeDenial(access);
  const { data, error } = await supabase
    .from('reports')
    .insert({
      reporter_id: input.reporterId,
      work_id: parsed.data.workId,
      chapter_id: parsed.data.chapterId,
      reason_category: parsed.data.reasonCategory,
      detail: parsed.data.detail ?? null,
    })
    .select('id')
    .single();
  // 23503: the work or chapter row is gone.
  if (error?.code === '23503') return { ok: false, error: '신고할 작품이나 회차를 찾을 수 없어요.' };
  if (error) return dbFailure('reports/create', error, '신고를 접수하지 못했어요. 잠시 후 다시 시도해 주세요.');
  return { ok: true, reportId: data.id };
}
