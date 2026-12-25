'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from '@/components/ui/select';
import { AgeRatingField } from '@/components/works/age-rating-field';
import { CoverPicker } from '@/components/works/cover-picker';
import { GENRES } from '@/lib/works/genres';
import { AGE_RATING_REQUIRED_MESSAGE, type AgeRating } from '@/lib/works/age-rating';
import { uploadWorkCoverAction } from '@/app/studio/[workId]/settings/cover-actions';
import { submitCreateWork } from './actions';

const CREATE_FAILED = '작품을 만들지 못했어요. 잠시 후 다시 시도해 주세요.';
const COVER_FAILED = '작품은 만들었지만 표지를 올리지 못했어요. 작품 설정에서 다시 올려 주세요.';

async function uploadCover(workId: string, cover: Blob): Promise<boolean> {
  const form = new FormData();
  form.set('workId', workId);
  form.set('cover', cover, 'cover.jpg');
  try {
    return (await uploadWorkCoverAction(form)).ok;
  } catch {
    return false;
  }
}

export function NewWorkForm({ penName }: { penName: string | null }) {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [synopsis, setSynopsis] = useState('');
  const [genre, setGenre] = useState<string | null>(null);
  const [ageRating, setAgeRating] = useState<AgeRating | null>(null);
  const [cover, setCover] = useState<{ blob: Blob; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => (cover ? () => URL.revokeObjectURL(cover.url) : undefined), [cover]);

  const submit = () => {
    setError(null);
    startTransition(async () => {
      let result: Awaited<ReturnType<typeof submitCreateWork>>;
      try {
        result = await submitCreateWork({ title, synopsis: synopsis.trim() ? synopsis : null, genre, ageRating });
      } catch {
        setError(CREATE_FAILED);
        return;
      }
      if (!result.ok || !result.workId) {
        setError(result.error ?? CREATE_FAILED);
        return;
      }
      // 작품은 이미 만들어졌으므로 표지만 실패하면 알리고 넘어간다(다시 누르면 작품이 두 개가 된다).
      if (cover && !(await uploadCover(result.workId, cover.blob))) toast.error(COVER_FAILED);
      router.push(`/studio/${result.workId}`);
    });
  };

  return (
    <main className="mx-auto flex w-full max-w-[920px] flex-col gap-6 px-4 py-6 md:py-8">
      <h1 className="text-2xl font-bold">새 작품 만들기</h1>
      <div className="flex flex-wrap items-start gap-8">
        <section aria-labelledby="new-work-cover" className="flex w-full max-w-[260px] flex-[0_1_260px] flex-col gap-2.5">
          <h2 id="new-work-cover" className="text-sm font-semibold">표지 (선택)</h2>
          <CoverPicker title={title} genre={genre} authorName={penName} coverUrl={cover?.url ?? null} pending={isPending}
            onPick={(blob) => setCover({ blob, url: URL.createObjectURL(blob) })} onReset={() => setCover(null)} />
          <p className="text-[13px] leading-[1.6] text-muted-foreground">올리지 않으면 제목이 들어간 기본 표지를 보여 줘요.</p>
        </section>
        <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-5">
          <div className="flex flex-col gap-2">
            <Label htmlFor="work-title" className="font-semibold">작품 제목</Label>
            <Input id="work-title" className="h-11" value={title} onChange={(e) => setTitle(e.target.value)} required />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="work-synopsis" className="font-semibold">시놉시스 (선택)</Label>
            <Textarea id="work-synopsis" className="min-h-24" value={synopsis} onChange={(e) => setSynopsis(e.target.value)} />
            <span className="text-xs text-muted-foreground">시놉시스를 입력하지 않으면 독자 화면에 빈 문구로 표시돼요.</span>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="work-genre" className="font-semibold">장르 (선택)</Label>
            <Select value={genre} onValueChange={(value) => setGenre(value)}>
              <SelectTrigger id="work-genre" className="min-h-11 w-full"><SelectValue placeholder="선택 안 함" /></SelectTrigger>
              <SelectContent>
                {GENRES.map((g) => (
                  <SelectItem key={g} value={g}>{g}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <AgeRatingField value={ageRating} onChange={setAgeRating} disabled={isPending} />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button disabled={isPending || !title.trim() || !ageRating} onClick={submit} className="min-h-11 px-5 font-semibold">
              새 작품 만들기
            </Button>
            {title.trim() && !ageRating ? (
              <p className="text-[13px] text-muted-foreground">{AGE_RATING_REQUIRED_MESSAGE}</p>
            ) : null}
          </div>
        </div>
      </div>
    </main>
  );
}
