import { Hero } from "@/components/hero";

/** 하늘색 제목 영역 위로 흰 종이가 올라오는 기본 화면. 새 화면은 이것으로 만든다 */
export function Page({
  title,
  lead,
  above,
  action,
  children,
}: {
  title: React.ReactNode;
  lead?: React.ReactNode; // 제목 아래 한 줄
  above?: React.ReactNode; // 제목 위 (돌아가기 링크, 회사 이름)
  action?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <main className="flex flex-1 flex-col">
      <Hero side>
        <div className="wrap flex flex-wrap items-end justify-between gap-x-8 gap-y-5 pt-40 pb-24 sm:pt-44 sm:pb-30">
          <div className="max-w-3xl min-w-0">
            {above && <div className="mb-3 font-medium">{above}</div>}
            <h1 className="page-title">{title}</h1>
            {lead && <div className="mt-4 text-lg break-keep">{lead}</div>}
          </div>
          {action}
        </div>
      </Hero>
      <div className="sheet">
        <div className="wrap pt-8 pb-24 sm:pt-12">{children}</div>
      </div>
    </main>
  );
}
