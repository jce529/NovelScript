import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { normalizeAuthorWorksQuery } from '@/lib/author/queries';
import { publicPageMetadata, toDescription } from '@/lib/seo/site';
import { SiteHeader } from '@/components/layout/site-header';
import { AuthorPage, AuthorRetry } from '@/components/author/author-page';
import { loadAuthorPageData } from './actions';
import { loadPublicProfile } from './public-author';

type Props = {
  params: Promise<{ authorId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const result = await loadPublicProfile((await params).authorId).catch(() => null);
  const profile = result?.ok ? result.profile : null;
  if (!profile) return { title: { absolute: '작가 페이지 - NovelScript' } };
  return publicPageMetadata({
    path: `/author/${profile.authorId}`,
    title: { absolute: `${profile.penName} · 작가 페이지 - NovelScript` },
    description: toDescription(profile.penNameBio, `NovelScript에서 ${profile.penName} 작가의 작품을 읽어 보세요.`),
    openGraph: { type: 'profile' },
  });
}

export default async function Page({ params, searchParams }: Props) {
  const { authorId } = await params;
  const query = normalizeAuthorWorksQuery(await searchParams);
  const data = await loadAuthorPageData(authorId, query);
  if (data.kind === 'not_found') notFound();
  return (
    <>
      <SiteHeader />
      {data.kind === 'ready' ? <AuthorPage key={authorId} {...data} query={query} /> : <AuthorRetry />}
    </>
  );
}
