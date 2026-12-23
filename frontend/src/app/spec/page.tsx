"use client";

import Link from "next/link";
import { useState } from "react";
import papers from "@/art/papers.webp";
import { Page } from "@/components/page";
import { SpecForm } from "@/components/spec-form";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useApp } from "@/hooks/use-app";
import { request } from "@/lib/api";
import type { Spec } from "@/lib/types";
import { cn } from "@/lib/utils";

const EXAMPLE = `김세종, 세종대 컴퓨터공학과 3학년 재학, 학점 3.62/4.5. 백엔드 개발자 희망
기술: Java, Spring Boot, MySQL, Git
프로젝트 1) 학식 알리미 (백엔드 담당, 4인 팀): Spring Boot, MySQL, Redis. 메뉴 조회 API 응답시간을 800ms에서 120ms로 개선, 사용자 300명
프로젝트 2) 강의평 분석기: Python, FastAPI. 리뷰 5천 건 감성 분류
교내 알고리즘 동아리 1년, 백준 골드3
토익 815, 교내 해커톤 장려상(2025)`;

export default function SpecPage() {
  const { me, loadError, saveSpec } = useApp();
  const [text, setText] = useState("");
  const [parsed, setParsed] = useState<{ spec: Spec; version: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const spec = parsed?.spec ?? me?.spec ?? null;

  async function parse(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const next = await request<Spec>("POST", "/api/spec/parse", { text });
      setParsed((p) => ({ spec: next, version: (p?.version ?? 0) + 1 }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "정리하지 못했어요.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page art={papers} title="내 스펙" lead="한 번만 등록해 두면 모든 공고와 비교할 때 써요.">
      <div className={cn("grid items-start gap-4", spec && "lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]")}>
      <form onSubmit={parse} className={cn("panel space-y-4 p-5 sm:p-8", spec && "lg:sticky lg:top-24")}>
        <label className="flex flex-col gap-2 text-sm font-medium">
          <span>이력서나 메모 붙여 넣기</span>
          <Textarea
            required
            minLength={10}
            maxLength={20000}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className={cn("max-h-80 min-h-36", spec && "lg:min-h-64")}
            placeholder="학력, 기술, 프로젝트, 활동, 자격증을 형식 없이 적어도 AI가 항목별로 정리해요."
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={busy}>
            {busy ? "정리하는 중" : "항목별로 정리"}
          </Button>
          <Button variant="ghost" onClick={() => setText(EXAMPLE)} disabled={busy}>
            예시로 채우기
          </Button>
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </form>

      {spec && (
        <section className="panel p-5 sm:p-8">
          <h2 className="section-title">
            {parsed && !saved ? "정리한 내용을 확인하고 저장하세요" : "저장된 스펙"}
          </h2>
          <SpecForm
            key={parsed ? `parsed-${parsed.version}` : "saved"}
            initial={spec}
            onSave={async (next) => {
              setSaved(false);
              if (await saveSpec(next)) setSaved(true);
            }}
          />
          {saved && (
            <p role="status" className="mt-4 text-sm">
              저장했어요.{" "}
              <Link href="/postings" className="font-medium text-brand underline underline-offset-4">
                나와 겹치는 공고 보기
              </Link>
            </p>
          )}
        </section>
      )}
      </div>
      {!me && !loadError && <p className="py-8 text-center text-muted-foreground">불러오는 중이에요.</p>}
    </Page>
  );
}
