import { redirect } from 'next/navigation';
import { SETTINGS_HOME_HREF } from '@/components/settings/settings-menu';

/** D-01: `/settings` opens the first menu item (계정 > 내 계정). */
export default function SettingsIndexPage() {
  redirect(SETTINGS_HOME_HREF);
}
