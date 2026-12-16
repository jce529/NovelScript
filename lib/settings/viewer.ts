import 'server-only';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import type { User } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { isAccountActive } from '@/lib/auth/account';

export type SettingsRole = 'reader' | 'writer';

export interface SettingsViewer {
  supabase: Awaited<ReturnType<typeof createClient>>;
  user: User;
  role: SettingsRole;
}

/**
 * 32-02 (D-01·D-03·D-14): one session check for every /settings screen.
 * getUser -> profiles(role, deleted_at) -> isAccountActive. No session -> /login. A soft-deleted
 * account is signed out and sent to /login (D-08), the same as the old /account page.
 * Cached per request so the shell layout, the writer layout and the page share one lookup.
 */
export const getSettingsViewer = cache(async (): Promise<SettingsViewer> => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: profile } = await supabase
    .from('profiles')
    .select('role, deleted_at')
    .eq('id', user.id)
    .maybeSingle();

  if (!profile || !isAccountActive(profile)) {
    await supabase.auth.signOut();
    redirect('/login');
  }

  return { supabase, user, role: profile.role === 'writer' ? 'writer' : 'reader' };
});

/** Writer-only screens (/settings/writer/*). A reader goes to the common account screen, no notice. */
export async function getWriterSettingsViewer(): Promise<SettingsViewer> {
  const viewer = await getSettingsViewer();
  if (viewer.role !== 'writer') redirect('/settings/account');
  return viewer;
}
