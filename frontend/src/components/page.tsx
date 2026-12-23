import Image, { type StaticImageData } from "next/image";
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
  art?: StaticImageData; // 제목 뒤 오른쪽에 까는 그림 (src/art)
  children?: React.ReactNode;
}) {
  return (
    <main className="relative isolate flex-1 overflow-x-clip pb-24">
      {/* 그림은 검은 바탕에 렌더링한 것이라, 라이트에서도 그림이 있는 머리는 어둡게 둔다 */}
      <div className={cn(art && "dark relative isolate mb-8 overflow-clip rounded-b-[2.5rem] bg-background shadow-[0_28px_56px_-28px_rgb(26_79_224/0.65)] dark:rounded-none dark:shadow-none dark:isolation-auto dark:mb-0 dark:overflow-visible dark:bg-transparent")}>
        {art && (
          <div
            aria-hidden
            className="absolute top-0 right-0 -z-10 h-88 w-full mask-[linear-gradient(to_bottom,#000_45%,transparent)] opacity-50 sm:w-3/4 sm:opacity-90 lg:h-[27rem] lg:w-[58%]"
          >
            <Image src={art} alt="" fill preload sizes="(min-width: 1024px) 62vw, 100vw" className="mask-[linear-gradient(to_right,transparent,#000_55%)] object-cover object-[50%_42%]" />
          </div>
        )}
        <div className="wrap">
          <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5 pt-36 pb-8 md:pt-32 lg:min-h-80 lg:pb-10">
            <div className="max-w-3xl min-w-0">
              {above && <div className="mb-3 font-medium">{above}</div>}
              <h1 className={cn("page-title", title.length > 24 && "text-3xl sm:text-4xl lg:text-5xl")}>{title}</h1>
              {lead && <div className="mt-3 text-lg break-keep text-foreground/75">{lead}</div>}
            </div>
            {action}
          </div>
        </div>
      </div>
      <div className="wrap">
        <StepGuide />
        {children}
      </div>
    </main>
  );
}
