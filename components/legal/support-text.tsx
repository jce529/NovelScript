import Link from 'next/link';
import { SUPPORT_PATH } from '@/lib/legal/routes';

const SUPPORT_PHRASE = /고객센터|문의해 ?주세요/;

/** 안내 문구 속 "고객센터"·"문의해 주세요"를 고객센터 링크로 바꾼다. 없으면 문구 그대로 그린다. */
export function SupportText({ children, newTab = false }: { children: string; newTab?: boolean }) {
  const match = SUPPORT_PHRASE.exec(children);
  if (!match) return children;
  return (
    <>
      {children.slice(0, match.index)}
      <Link
        href={SUPPORT_PATH}
        {...(newTab ? { target: '_blank', rel: 'noopener' } : {})}
        className="underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {match[0]}
        {newTab && <span className="sr-only"> (새 탭)</span>}
      </Link>
      {children.slice(match.index + match[0].length)}
    </>
  );
}
