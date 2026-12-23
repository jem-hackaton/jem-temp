"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { ApprovalRequest } from "@/lib/types";

/** 되돌리기 어려운 작업 전에 사용자 확인 (human-in-the-loop) */
export function ApprovalCard({
  request,
  onDecide,
}: {
  request: ApprovalRequest;
  onDecide: (approved: boolean, feedback?: string) => void;
}) {
  const [feedback, setFeedback] = useState("");
  return (
    <Card className="border-amber-300 bg-amber-50/60 dark:bg-amber-950/20">
      <CardHeader>
        <CardTitle>{request.title}</CardTitle>
        <CardDescription>에이전트가 아래 내용으로 실행하려고 합니다. 확인해 주세요.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {Object.entries(request.payload).map(([k, v]) => (
          <div key={k} className="text-sm">
            <p className="text-xs text-muted-foreground">{k}</p>
            <p className="whitespace-pre-wrap">{typeof v === "string" ? v : JSON.stringify(v, null, 2)}</p>
          </div>
        ))}
        <Input
          placeholder="수정 요청이 있으면 적고 거절하세요 (선택)"
          value={feedback}
          onChange={(e) => setFeedback(e.target.value)}
        />
      </CardContent>
      <CardFooter className="gap-2">
        <Button onClick={() => onDecide(true)}>승인하고 실행</Button>
        <Button variant="outline" onClick={() => onDecide(false, feedback || undefined)}>
          거절 / 수정 요청
        </Button>
      </CardFooter>
    </Card>
  );
}
