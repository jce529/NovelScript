import { createClient } from '@/lib/supabase/server';
import { NewWorkForm } from './new-work-form';

export default async function NewWorkPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: profile } = user
    ? await supabase.from('profiles').select('pen_name').eq('id', user.id).maybeSingle()
    : { data: null };
  return <NewWorkForm penName={profile?.pen_name ?? null} />;
}
