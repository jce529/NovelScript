import Link from 'next/link';
import { SiteHeader } from '@/components/layout/site-header';
import { splitPending, type LegalDocument } from '@/lib/legal/documents';
import { POLICY_LINKS } from '@/lib/legal/routes';

export function PendingText({ children }: { children: string }) {
  return splitPending(children).map((part, index) =>
    part.kind === 'pending'
      ? <mark key={index} className="rounded bg-amber-100 px-1 text-amber-950">{part.text}</mark>
      : <span key={index}>{part.text}</span>);
}

export function LegalDocumentView({ document }: { document: LegalDocument }) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-4 pt-4 pb-12 break-keep">
      <nav aria-label="정책 문서" className="flex overflow-x-auto border-b border-border text-sm whitespace-nowrap">
        {POLICY_LINKS.map((link) => {
          const current = link.href === document.path;
          return (
            <Link
              key={link.href}
              href={link.href}
              aria-current={current ? 'page' : undefined}
              className={`inline-flex min-h-11 shrink-0 items-center border-b-2 px-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring ${
                current ? 'border-primary font-semibold text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              {link.label}
            </Link>
          );
        })}
      </nav>
      <h1 className="text-2xl font-semibold leading-tight">{document.title}</h1>
      <div role="note" data-legal-draft className="rounded-lg border border-amber-600 bg-amber-50 px-4 py-3 text-sm leading-relaxed text-amber-950">
        <strong>확정 전 초안이에요.</strong> 법률 검토를 받지 않았어요. 내용과 숫자는 바뀔 수 있어요.
      </div>
      <p className="text-sm leading-relaxed"><PendingText>{document.intro}</PendingText></p>
      {document.sections.map((section) => (
        <section key={section.title} className="flex flex-col gap-2">
          <h2 className="text-base font-semibold">{section.title}</h2>
          {section.paragraphs?.map((text) => (
            <p key={text} className="text-sm leading-relaxed"><PendingText>{text}</PendingText></p>
          ))}
          {section.items && (
            <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm leading-relaxed">
              {section.items.map((text) => <li key={text}><PendingText>{text}</PendingText></li>)}
            </ul>
          )}
        </section>
      ))}
    </main>
  );
}

export function LegalDocumentPage({ document }: { document: LegalDocument }) {
  return (
    <>
      <SiteHeader />
      <LegalDocumentView document={document} />
    </>
  );
}
