import { getWriterSettingsViewer } from '@/lib/settings/viewer';
import { ProfileForm } from './ProfileForm';

/** 32-04 (D-06·D-07·D-14): /settings/writer — 작가 프로필 card only. Role is checked by the writer layout. */
export default async function WriterProfilePage() {
  const { supabase, user } = await getWriterSettingsViewer();
  const { data: profile } = await supabase
    .from('profiles')
    .select('pen_name, pen_name_bio, pen_name_set_at')
    .eq('id', user.id)
    .maybeSingle();

  return (
    <ProfileForm
      penName={profile?.pen_name ?? ''}
      bio={profile?.pen_name_bio ?? ''}
      penNameSetAt={profile?.pen_name_set_at ?? null}
      now={new Date().toISOString()}
    />
  );
}
