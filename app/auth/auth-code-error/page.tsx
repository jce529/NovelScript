import Link from 'next/link';
import { mailLinkErrorView } from '@/lib/auth/mail-link';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function AuthCodeErrorPage({ searchParams }: { searchParams: SearchParams }) {
  const { reason, flow } = await searchParams;
  const view = mailLinkErrorView(reason, flow);
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-xl font-semibold">{view.title}</h1>
      <p className="max-w-sm text-sm break-keep text-muted-foreground">{view.body}</p>
      {view.links.map((link) => (
        <Link key={link.href} href={link.href} className="underline">{link.label}</Link>
      ))}
    </main>
  );
}
