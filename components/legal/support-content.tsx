import type { ReactNode } from 'react';
import Link from 'next/link';
import { BUSINESS_INFO, contactLines, type BusinessInfo } from '@/lib/legal/business-info';

const LINK = 'inline-flex min-h-11 w-fit items-center text-sm underline focus-visible:outline-2 focus-visible:outline-ring';

function Card({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="flex scroll-mt-20 flex-col gap-2 rounded-lg border border-border bg-card p-4 text-sm leading-relaxed md:p-5">
      <h2 className="text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function SupportContent({ info = BUSINESS_INFO }: { info?: BusinessInfo }) {
  const contacts = contactLines(info);
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-4 pt-6 pb-12 break-keep">
      <h1 className="text-2xl font-semibold leading-tight">고객센터</h1>
      <Card title="문의하기">
        {contacts.length > 0 ? (
          <>
            <p>아래 문의처로 알려 주세요. 문제가 생긴 화면과 시각을 함께 적어 주시면 확인이 빨라요.</p>
            <dl data-support="contact" className="flex flex-col gap-1">
              {contacts.map((line) => (
                <div key={line.label} className="flex gap-2">
                  <dt className="shrink-0 text-muted-foreground">{line.label}</dt>
                  <dd className="min-w-0 break-words">
                    {line.href ? <a href={line.href} className="underline">{line.value}</a> : line.value}
                  </dd>
                </div>
              ))}
            </dl>
          </>
        ) : (
          <p>문의 창구를 준비하고 있어요. 정해지면 이 화면에 안내할게요.</p>
        )}
      </Card>
      <Card id="report" title="작품·회차·댓글 신고">
        <p>작품 화면이나 댓글의 <strong>신고</strong> 버튼으로 접수해 주세요. 로그인이 필요해요.</p>
      </Card>
      <Card title="저작권·권리침해 신고">
        <p>
          내 작품이 허락 없이 올라왔다면 작품 화면의 <strong>신고</strong>에서 <strong>내용 불일치/표절</strong>을 골라 주세요.
          처리 절차와 기간은 확정 전이에요.
        </p>
        <Link href="/terms" className={LINK}>이용약관 초안의 신고 처리 절차 보기</Link>
      </Card>
      <Card title="이런 때 문의해 주세요">
        <ul className="flex list-disc flex-col gap-1.5 pl-5">
          <li>계정 정지에 대해 묻고 싶어요</li>
          <li>연결한 카카오·Google 계정을 해제하고 싶어요</li>
          <li>AI 기능이나 계정 연결 오류가 계속돼요</li>
        </ul>
      </Card>
    </main>
  );
}
