import { daysLeft, ddayLabel, safeUrl, type PrepareTab } from "@/lib/postings";
import type { CardKind, CardStatus, ExamInfo, PlanCard, Posting } from "@/lib/types";
import { cn } from "@/lib/utils";

export const KIND_LABELS: Record<CardKind, string> = {
  study: "공부",
  cert: "자격증·어학",
  essay: "자기소개서",
  work: "작품",
  test: "시험",
  interview: "면접",
  submit: "제출",
};

// AI 도우미가 있는 카드
export const HELPERS: Partial<Record<CardKind, { tab: PrepareTab; label: string }>> = {
  essay: { tab: "essay", label: "AI와 함께 쓰기" },
  interview: { tab: "interview", label: "AI 면접 보기" },
};

export const STUDY_KINDS: CardKind[] = ["study", "cert", "test"];

export const MOVES: Record<CardStatus, { to: CardStatus; label: string }[]> = {
  todo: [{ to: "doing", label: "시작" }],
  doing: [
    { to: "done", label: "완료" },
    { to: "todo", label: "할 일로" },
  ],
  done: [{ to: "doing", label: "다시 하기" }],
};

export const studyHref = (cardId: string) => `/study?card=${encodeURIComponent(cardId)}`;
export const linkClass = "font-medium text-brand underline underline-offset-4";

const md = (day: string) => `${Number(day.slice(5, 7))}.${Number(day.slice(8))}`;
export const range = (a: string, b: string) => (a === b ? md(a) : `${md(a)}~${md(b)}`);

export function Exam({ exam }: { exam: ExamInfo }) {
  return (
    <div className="mt-2 text-xs">
      <p>
        {exam.name} {exam.round}
      </p>
      <p className="tabular-nums">
        {exam.apply && `접수 ${range(...exam.apply)}, `}시험 {md(exam.exam_date)}
      </p>
      {exam.in_time === false && <p className="text-urgent">이번 지원 마감 전에는 결과가 나오지 않아요.</p>}
      {!exam.verified && (
        <p className="text-muted-foreground">
          확정된 일정이 아니에요.{" "}
          <a className="underline underline-offset-2" href={safeUrl(exam.url)} target="_blank" rel="noreferrer">
            공식 사이트에서 확인
          </a>
        </p>
      )}
    </div>
  );
}

export const LATE_EXAM = "마감 전에 시험 결과가 안 나와요.";

/** 카드가 필요한 공고의 이름 */
export const postingNames = (card: PlanCard, postings: Map<string, Posting>) =>
  card.posting_ids.flatMap((id) => {
    const p = postings.get(id);
    return p ? [{ id, short: p.org ?? p.title, full: [p.org, p.title].filter(Boolean).join(" ") }] : [];
  });

export function DueDay({ due }: { due: string | null }) {
  const days = daysLeft(due);
  if (days === null) return null;
  return (
    <span className={cn("shrink-0 font-semibold text-brand tabular-nums", days <= 3 && "text-urgent")}>{days < 0 ? "기한 지남" : ddayLabel(days)}</span>
  );
}
