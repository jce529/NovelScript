'use client';

import { useId, useMemo, useRef, useState, useTransition } from 'react';
import { LoaderCircle, Lock } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  BIO_MAX,
  PEN_NAME_MAX,
  PROFILE_COPY,
  penNameLock,
  penNameLockNotice,
  validateBio,
  validatePenName,
} from '@/lib/settings/writer-profile';
import { saveWriterProfileAction, type SaveWriterProfileInput, type SaveWriterProfileResult } from './actions';

export interface ProfileFormProps {
  penName: string;
  bio: string;
  penNameSetAt: string | null;
  /** Server render time, so the first client render computes the same lock as the server. */
  now: string;
  saveAction?: (input: SaveWriterProfileInput) => Promise<SaveWriterProfileResult>;
}

/**
 * 32-04 작가 프로필 카드 (UI-SPEC §1). A changed name goes through the `작가 이름을 바꿀까요?`
 * confirmation; a bio-only change saves right away. While the name is locked (14 days, D-06) the
 * input is disabled with the reason linked by aria-describedby and the bio stays editable.
 */
export function ProfileForm({ penName, bio, penNameSetAt, now, saveAction = saveWriterProfileAction }: ProfileFormProps) {
  const ids = { name: useId(), nameHelp: useId(), nameError: useId(), bio: useId(), bioCount: useId(), bioError: useId() };
  const [saved, setSaved] = useState({ penName, bio, penNameSetAt });
  const [clock, setClock] = useState(() => new Date(now));
  const [name, setName] = useState(penName);
  const [bioText, setBioText] = useState(bio);
  const [nameError, setNameError] = useState<string | null>(null);
  const [bioError, setBioError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const saveRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  const lock = useMemo(() => penNameLock(saved.penNameSetAt, clock), [saved.penNameSetAt, clock]);
  const lockNotice = penNameLockNotice(lock);
  const nameChanged = !lock.locked && name.trim() !== saved.penName;
  const bioChanged = bioText.trim() !== saved.bio;
  const dirty = nameChanged || bioChanged;

  const save = () => {
    setConfirming(false);
    setNameError(null);
    setBioError(null);
    startTransition(async () => {
      let result: SaveWriterProfileResult;
      try {
        result = await saveAction({ penName: lock.locked ? saved.penName : name, bio: bioText });
      } catch {
        toast.error(PROFILE_COPY.saveFailure);
        return;
      }
      if (!result.ok) {
        if (result.field === 'penName') setNameError(result.error);
        else if (result.field === 'bio') setBioError(result.error);
        else toast.error(result.error);
        return;
      }
      setSaved({ penName: result.penName, bio: result.bio, penNameSetAt: result.penNameSetAt });
      setName(result.penName);
      setBioText(result.bio);
      setClock(new Date());
      toast.success(PROFILE_COPY.saveSuccess);
    });
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!dirty || pending) return;
    const nextBioError = validateBio(bioText.trim());
    const nextNameError = nameChanged ? validatePenName(name) : null;
    setBioError(nextBioError);
    setNameError(nextNameError);
    if (nextBioError || nextNameError) return;
    if (nameChanged) setConfirming(true);
    else save();
  };

  const nameDescribedBy = [ids.nameHelp, nameError ? ids.nameError : null].filter(Boolean).join(' ');

  return (
    <section aria-labelledby="writer-profile-heading" className="rounded-lg border border-border bg-card p-4 md:p-6">
      <h2 id="writer-profile-heading" className="text-xl font-semibold leading-snug">작가 프로필</h2>
      <form onSubmit={submit} className="mt-4 flex flex-col gap-6" noValidate>
        <div className="flex flex-col gap-2">
          <Label htmlFor={ids.name} className="text-sm font-semibold">작가 이름</Label>
          <div className="relative">
            <Input
              id={ids.name}
              name="penName"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={PEN_NAME_MAX}
              disabled={lock.locked || pending}
              aria-invalid={nameError ? true : undefined}
              aria-describedby={nameDescribedBy}
              autoComplete="off"
              className={`h-11 text-base ${lock.locked ? 'pr-10' : ''}`}
            />
            {lock.locked && <Lock className="absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />}
          </div>
          <p id={ids.nameHelp} className="text-sm text-muted-foreground" data-lock={lock.locked ? 'on' : 'off'}>
            {lockNotice ?? PROFILE_COPY.penNameHelp}
          </p>
          {nameError && <p id={ids.nameError} role="alert" className="text-sm text-destructive">{nameError}</p>}
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor={ids.bio} className="text-sm font-semibold">작가 소개</Label>
          <Textarea
            id={ids.bio}
            name="bio"
            rows={4}
            value={bioText}
            onChange={(e) => setBioText(e.target.value)}
            maxLength={BIO_MAX}
            disabled={pending}
            aria-invalid={bioError ? true : undefined}
            aria-describedby={[ids.bioCount, bioError ? ids.bioError : null].filter(Boolean).join(' ')}
            className="text-base"
          />
          <p id={ids.bioCount} className="text-right text-sm text-muted-foreground tabular-nums">{bioText.length}/{BIO_MAX}</p>
          {bioError && <p id={ids.bioError} role="alert" className="text-sm text-destructive">{bioError}</p>}
        </div>

        <div className="flex justify-end">
          <Button ref={saveRef} type="submit" disabled={!dirty || pending} className="h-11 min-w-36 px-4">
            {pending ? (
              <span role="status" className="inline-flex items-center gap-2">
                <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
                프로필 저장 중…
              </span>
            ) : '프로필 저장'}
          </Button>
        </div>
      </form>

      <Dialog open={confirming} onOpenChange={(next) => { if (!pending) setConfirming(next); }}>
        <DialogContent initialFocus={cancelRef} finalFocus={saveRef}>
          <DialogHeader><DialogTitle>{PROFILE_COPY.confirmTitle}</DialogTitle></DialogHeader>
          <DialogDescription>{PROFILE_COPY.confirmBody}</DialogDescription>
          <DialogFooter>
            <DialogClose render={<Button ref={cancelRef} type="button" variant="outline" className="h-11">{PROFILE_COPY.cancel}</Button>} />
            <Button type="button" className="h-11" onClick={save}>{PROFILE_COPY.confirmAction}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
