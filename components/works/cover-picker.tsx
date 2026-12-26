'use client';

import { useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { WorkCover } from '@/components/works/work-cover';
import { prepareCover } from '@/lib/works/cover-client';
import { COVER_MIME_TYPES, COVER_RULE_TEXT } from '@/lib/works/cover-rules';

export interface CoverPickerProps {
  title: string;
  genre: string | null;
  authorName: string | null;
  /** 저장된 주소나 고른 이미지의 미리보기 주소. null이면 기본 표지. */
  coverUrl: string | null;
  pending?: boolean;
  /** 저장 실패처럼 바깥에서 생긴 오류. */
  error?: string | null;
  onPick: (cover: Blob) => void;
  onReset: () => void;
}

/** 표지 미리보기와 올리기·되돌리기 버튼. 폭은 부모가 정한다. */
export function CoverPicker({ title, genre, authorName, coverUrl, pending = false, error, onPick, onReset }: CoverPickerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [preparing, setPreparing] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const busy = pending || preparing;
  const message = fileError ?? error;

  async function pick(file: File | undefined) {
    if (!file) return;
    setFileError(null);
    setPreparing(true);
    const prepared = await prepareCover(file);
    setPreparing(false);
    if (prepared.ok) onPick(prepared.blob);
    else setFileError(prepared.error);
  }

  return (
    <div className="flex min-w-0 flex-col gap-2.5" aria-busy={busy}>
      <WorkCover title={title} genre={genre} authorName={authorName} coverImageUrl={coverUrl} alt="올린 표지 미리보기" priority />
      <input ref={inputRef} type="file" accept={COVER_MIME_TYPES.join(',')} className="sr-only" tabIndex={-1} aria-label="표지 이미지 파일"
        onChange={(event) => {
          void pick(event.target.files?.[0]);
          event.target.value = ''; // 같은 파일을 다시 골라도 바뀐 것으로 본다.
        }} />
      <Button type="button" variant="outline" className="min-h-11 w-full px-3 font-semibold" disabled={busy}
        onClick={() => inputRef.current?.click()}>
        <Upload aria-hidden="true" />{busy ? '처리하는 중…' : '이미지 올리기'}
      </Button>
      {coverUrl ? (
        <Button type="button" variant="outline" className="h-auto min-h-11 w-full px-3 font-semibold whitespace-normal" disabled={busy}
          onClick={() => { setFileError(null); onReset(); }}>
          기본 표지로 되돌리기
        </Button>
      ) : null}
      {message ? <p role="alert" className="text-[13px] leading-[1.6] text-destructive">{message}</p> : null}
      <p className="text-[13px] leading-[1.6] text-muted-foreground">{COVER_RULE_TEXT}</p>
    </div>
  );
}
