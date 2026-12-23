/** 제목과 내용이 있는 기본 화면. 내용은 panel 같은 흰 카드에 담는다. 새 화면은 이것으로 만든다 */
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
    <main className="wrap flex-1 pt-8 pb-24 sm:pt-10">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="max-w-3xl min-w-0">
          {above && <div className="mb-2 font-medium">{above}</div>}
          <h1 className="page-title">{title}</h1>
          {lead && <div className="mt-2 break-keep text-muted-foreground">{lead}</div>}
        </div>
        {action}
      </div>
      {children}
    </main>
  );
}
