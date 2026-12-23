import { TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ActualHours, type CardChange } from "@/components/card-hours";
import { Button } from "@/components/ui/button";
import type { CardStatus, PlanCard, Posting } from "@/lib/types";
import { cn } from "@/lib/utils";
import { CardDialog } from "./card-dialog";
import { DueDay, KIND_LABELS, LATE_EXAM, MOVES, postingNames } from "./card-parts";

const COLUMNS: { status: CardStatus; label: string; empty: string }[] = [
  { status: "todo", label: "할 일", empty: "남은 할 일이 없어요." },
  { status: "doing", label: "진행 중", empty: "시작한 일을 여기로 옮기세요." },
  { status: "done", label: "완료", empty: "끝낸 일이 여기에 모여요." },
];

/** 두 줄로 줄인 카드. 누르면 상세 창이 열린다 */
function PlanCardItem({
  card,
  postings,
  asking,
  onOpen,
  onMove,
  onUpdate,
  onAsked,
}: {
  card: PlanCard;
  postings: Map<string, Posting>;
  asking: boolean;
  onOpen: () => void;
  onMove: (id: string, status: CardStatus) => void;
  onUpdate: (id: string, change: CardChange) => void;
  onAsked: () => void;
}) {
  const done = card.status === "done";
  const names = postingNames(card, postings);
  const next = MOVES[card.status][0];
  const detail = [
    KIND_LABELS[card.kind],
    done && card.actual_hours ? `실제 ${card.actual_hours}시간` : `${card.hours}시간`,
    names.length > 1 ? `공고 ${names.length}개 공통` : names[0]?.short,
  ].filter(Boolean);
  return (
    <li
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", card.id);
        e.dataTransfer.effectAllowed = "move";
      }}
      onClick={(e) => {
        if (!(e.target as Element).closest("button, form")) onOpen();
      }}
      className={cn(
        "shrink-0 cursor-pointer rounded-2xl border border-foreground/8 bg-card p-4 text-sm hover:border-ring active:cursor-grabbing",
        done && "bg-card/50",
      )}
    >
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <h3 className={cn("min-w-0 flex-1 font-semibold", done && "text-muted-foreground")}>
              <button
                type="button"
                data-card={card.id}
                aria-haspopup="dialog"
                title={card.title}
                onClick={onOpen}
                className="block w-full cursor-pointer truncate rounded-sm text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {card.title}
              </button>
            </h3>
            {!done && (
              <span className="text-xs">
                <DueDay due={card.due} />
              </span>
            )}
          </div>
          <p className="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="truncate" title={detail.join(" · ")}>
              {detail.join(" · ")}
            </span>
            {!done && card.reuse?.applied && <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 font-semibold text-foreground">보완 필요</span>}
            {!done && card.transferred && <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 font-semibold text-foreground">환승</span>}
            {!done && card.exam?.in_time === false && (
              <span role="img" aria-label={LATE_EXAM} title={LATE_EXAM} className="shrink-0 text-urgent">
                <TriangleAlert className="size-4" />
              </span>
            )}
          </p>
        </div>
        <Button size="sm" variant="outline" aria-label={`${card.title} ${next.label}`} onClick={() => onMove(card.id, next.to)}>
          {next.label}
        </Button>
      </div>
      {done && asking && <ActualHours card={card} asking onChange={(change) => onUpdate(card.id, change)} onClose={onAsked} />}
    </li>
  );
}

function Column({
  label,
  empty,
  cards,
  postings,
  asking,
  onDropCard,
  onOpen,
  onMove,
  onUpdate,
  onAsked,
}: {
  label: string;
  empty: string;
  cards: PlanCard[];
  postings: Map<string, Posting>;
  asking: string | null;
  onDropCard: (id: string) => void;
  onOpen: (id: string) => void;
  onMove: (id: string, status: CardStatus) => void;
  onUpdate: (id: string, change: CardChange) => void;
  onAsked: () => void;
}) {
  const [over, setOver] = useState(false);
  const [more, setMore] = useState(false); // 아래에 가려진 카드가 있음
  const list = useRef<HTMLUListElement>(null);
  const end = useRef<HTMLLIElement>(null);
  const filled = cards.length > 0;
  useEffect(() => {
    if (!filled) return;
    const watch = new IntersectionObserver(([entry]) => setMore(!entry.isIntersecting), { root: list.current, rootMargin: "0px 0px 8px" });
    watch.observe(end.current!);
    return () => watch.disconnect();
  }, [filled]);
  // 방금 끝낸 카드는 맨 위에 오므로, 걸린 시간을 묻는 칸이 보이게 올린다
  const asked = cards.some((c) => c.id === asking);
  useEffect(() => {
    if (asked) list.current?.scrollTo({ top: 0 });
  }, [asked, asking]);
  return (
    <section
      aria-label={label}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        onDropCard(e.dataTransfer.getData("text/plain"));
      }}
      className={cn("panel min-h-40 min-w-0 p-3", over && "ring-2 ring-ring")}
    >
      <h2 className="flex items-baseline justify-between px-3 pt-2 text-lg font-bold">
        {label} <span className="text-brand tabular-nums">{cards.length}</span>
      </h2>
      {filled ? (
        <div className="relative mt-3">
          <ul
            ref={list}
            className="flex max-h-[70dvh] flex-col gap-2.5 overflow-y-auto pr-1 [scrollbar-color:var(--muted-foreground)_transparent] [scrollbar-gutter:stable] [scrollbar-width:thin]"
          >
            {cards.map((c) => (
              <PlanCardItem
                key={c.id}
                card={c}
                postings={postings}
                asking={c.id === asking}
                onOpen={() => onOpen(c.id)}
                onMove={onMove}
                onUpdate={onUpdate}
                onAsked={onAsked}
              />
            ))}
            <li ref={end} aria-hidden className="-mt-2.5 h-px shrink-0" />
          </ul>
          {more && (
            <p
              aria-hidden
              className="pointer-events-none absolute right-3 bottom-0 left-0 flex h-16 items-end justify-center rounded-b-2xl bg-linear-to-b from-transparent to-card"
            >
              <span className="mb-1.5 rounded-full border bg-card px-2.5 py-1 text-xs text-muted-foreground">아래에 더 있어요</span>
            </p>
          )}
        </div>
      ) : (
        <p className="mt-3 rounded-2xl border border-dashed border-input py-8 text-center text-sm text-muted-foreground">{empty}</p>
      )}
    </section>
  );
}

export function Board({
  cards,
  postings,
  asking,
  error,
  onMove,
  onUpdate,
  onAsked,
}: {
  cards: PlanCard[];
  postings: Map<string, Posting>;
  asking: string | null; // 방금 끝낸 카드. 걸린 시간을 묻는다
  error: string | null;
  onMove: (id: string, status: CardStatus) => void;
  onUpdate: (id: string, change: CardChange) => void;
  onAsked: () => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  // 마감이 급한 순서. 방금 끝낸 카드는 맨 위에 둔다
  const column = (status: CardStatus) =>
    cards
      .filter((c) => c.status === status)
      .sort((a, b) => Number(b.id === asking) - Number(a.id === asking) || (a.due ?? "9999").localeCompare(b.due ?? "9999"));
  const opened = cards.find((c) => c.id === openId);
  return (
    <>
      <div className="mt-4 grid items-start gap-4 md:grid-cols-3">
        {COLUMNS.map((col) => (
          <Column
            key={col.status}
            label={col.label}
            empty={col.empty}
            cards={column(col.status)}
            postings={postings}
            asking={asking}
            onDropCard={(id) => {
              if (cards.some((c) => c.id === id && c.status !== col.status)) onMove(id, col.status);
            }}
            onOpen={setOpenId}
            onMove={onMove}
            onUpdate={onUpdate}
            onAsked={onAsked}
          />
        ))}
      </div>
      {opened && (
        <CardDialog
          card={opened}
          siblings={column(opened.status)}
          postings={postings}
          error={error}
          onShow={setOpenId}
          onMove={(id, status) => {
            onMove(id, status);
            if (status === "done") setOpenId(null); // 걸린 시간은 완료 열의 카드에서 묻는다
          }}
          onUpdate={onUpdate}
          onClose={() => setOpenId(null)}
        />
      )}
    </>
  );
}
