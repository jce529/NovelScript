import { getWriterSettingsViewer } from '@/lib/settings/viewer';

/**
 * 32-02 (D-14): the single writer guard for every /settings/writer/* screen. A reader opening any
 * writer URL directly is sent to /settings/account without a notice. Pages under here do not
 * repeat role checks.
 */
export default async function WriterSettingsLayout({ children }: { children: React.ReactNode }) {
  await getWriterSettingsViewer();
  return <>{children}</>;
}
