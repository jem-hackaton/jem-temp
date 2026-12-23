"use client";

import { AgentTimeline } from "@/components/agent/agent-timeline";
import { ApprovalCard } from "@/components/agent/approval-card";
import { ChatInput } from "@/components/agent/chat-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAgent } from "@/hooks/use-agent";

// TODO: 주제가 정해지면 제목, 예시 질문, 레이아웃 교체
const SUGGESTIONS = ["휴학하려면 뭐가 필요해?", "성적 장학금 받을 수 있어?", "휴학 신청서 작성해서 제출해줘"];

export default function Home() {
  const { turns, steps, approval, busy, error, notice, retryable, send, decide, retry, reset } = useAgent();

  return (
    <main className="mx-auto grid w-full max-w-5xl flex-1 gap-6 p-6 md:grid-cols-[1fr_280px]">
      <section className="flex min-h-[70vh] flex-col gap-4">
        <header className="flex items-center justify-between">
          <h1 className="text-xl font-semibold">서비스 이름</h1>
          <Button variant="ghost" size="sm" onClick={reset}>
            처음부터
          </Button>
        </header>

        <div className="flex-1 space-y-3">
          {notice && <p className="text-center text-xs text-muted-foreground">{notice}</p>}
          {turns.map((t, i) => (
            <div key={i} className={t.role === "user" ? "flex justify-end" : "flex justify-start"}>
              <p
                className={
                  t.role === "user"
                    ? "max-w-[80%] rounded-2xl bg-primary px-4 py-2 text-primary-foreground"
                    : "max-w-[80%] whitespace-pre-wrap rounded-2xl bg-muted px-4 py-2"
                }
              >
                {t.text}
              </p>
            </div>
          ))}
          {approval && <ApprovalCard request={approval} onDecide={decide} />}
          {error && (
            <div className="flex items-center gap-2 text-sm text-destructive">
              <p>{retryable ? `${error} 다시 시도해 주세요.` : error}</p>
              {retryable && (
                <Button variant="outline" size="sm" onClick={retry} disabled={busy}>
                  다시 보내기
                </Button>
              )}
            </div>
          )}
        </div>

        <ChatInput onSend={send} disabled={busy || !!approval} suggestions={turns.length === 0 ? SUGGESTIONS : []} />
      </section>

      <aside>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-sm">에이전트 작업 과정</CardTitle>
            {busy && <Badge variant="secondary">진행 중</Badge>}
          </CardHeader>
          <CardContent>
            {steps.length ? <AgentTimeline steps={steps} /> : <p className="text-sm text-muted-foreground">대기 중</p>}
          </CardContent>
        </Card>
      </aside>
    </main>
  );
}
