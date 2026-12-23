import { ThemeArt } from "@/components/theme-art";
import type { ArtName } from "@/lib/art";
import { StepGuide } from "@/components/step-guide";
import { cn } from "@/lib/utils";

/** 제목과 내용이 있는 기본 화면. 내용은 panel 같은 카드에 담는다. 새 화면은 이것으로 만든다 */
export function Page({
  title,
  lead,
  above,
  action,
  art,
  children,
}: {
  title: string;
  lead?: React.ReactNode; // 제목 아래 한 줄
  above?: React.ReactNode; // 제목 위 (돌아가기 링크, 회사 이름)
  action?: React.ReactNode;
  art?: ArtName; // 제목 뒤 오른쪽에 까는 그림 (src/art)
  children?: React.ReactNode;
}) {
  return (
    <main className="relative isolate flex-1 overflow-x-clip pb-24">
      {/* 그림은 왼쪽과 아래로 사라져 첫 카드 뒤까지 이어진다 */}
      <div>
        {art && (
          <div
            aria-hidden
            className="absolute top-0 right-0 -z-10 h-88 w-full mask-[linear-gradient(to_bottom,#000_45%,transparent)] opacity-50 not-dark:max-sm:opacity-25 sm:w-3/4 sm:opacity-90 lg:h-[27rem] lg:w-[58%]"
          >
            <ThemeArt art={art} fill fetchPriority="high" sizes="(min-width: 1024px) 62vw, 100vw" className="mask-[linear-gradient(to_right,transparent,#000_55%)] object-cover object-[50%_42%]" />
          </div>
        )}
        <div className="wrap">
          <div className="rise flex flex-wrap items-end justify-between gap-x-8 gap-y-5 pt-36 pb-8 md:pt-32 lg:min-h-80 lg:pb-10">
            <div className="max-w-3xl min-w-0">
              {above && <div className="mb-3 font-medium">{above}</div>}
              <h1 className={cn("page-title", title.length > 24 && "text-3xl sm:text-4xl lg:text-5xl")}>{title}</h1>
              {lead && <div className="mt-3 text-lg break-keep text-foreground/75">{lead}</div>}
            </div>
            {action}
          </div>
        </div>
      </div>
      <div className="rise-children wrap">
        <StepGuide />
        {children}
      </div>
    </main>
  );
}
