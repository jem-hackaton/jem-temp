import rings from "@/art/rings.webp";
import { Page } from "@/components/page";
import { Badge } from "@/components/ui/badge";
import { FRIENDS, type Friend } from "@/lib/friends";
import { ddayLabel } from "@/lib/postings";

function FriendRow({ friend }: { friend: Friend }) {
  return (
    <li>
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center gap-4 rounded-sm py-5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
          <h2 className="text-lg font-semibold group-hover:underline">{friend.name}</h2>
          <span className="text-sm text-muted-foreground">{friend.role}</span>
          <span aria-hidden className="ml-auto text-brand group-open:rotate-180">
            ▾
          </span>
        </summary>
        <div className="space-y-5 pb-6 text-sm break-keep">
          <p className="tabular-nums">
            할 일 {friend.todoCount}, 진행 중 {friend.doing.length}, 완료 {friend.doneCount}
          </p>
          <div>
            <h3 className="font-semibold">지원 중인 공고</h3>
            <ul className="mt-2 space-y-1.5">
              {friend.postings.map((p) => (
                <li key={p.title} className="flex justify-between gap-3">
                  {p.title}
                  <span className="shrink-0 font-semibold tabular-nums text-brand">{ddayLabel(p.days)}</span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="font-semibold">이번 주에 하는 준비</h3>
            <ul className="mt-2 space-y-1.5">
              {friend.doing.map((title) => (
                <li key={title}>{title}</li>
              ))}
            </ul>
          </div>
        </div>
      </details>
    </li>
  );
}

export default function FriendsPage() {
  return (
    <Page art={rings} title="친구">
      <Badge className="h-7 px-3 text-sm">예시 데이터</Badge>
      <ul className="panel mt-5 divide-y px-5 sm:px-8">
        {FRIENDS.map((f) => (
          <FriendRow key={f.name} friend={f} />
        ))}
      </ul>
    </Page>
  );
}
