"use client";

import Link from "next/link";
import { useState } from "react";
import papers from "@/art/papers.webp";
import { Page } from "@/components/page";
import { SpecForm } from "@/components/spec-form";
import { SpecView } from "@/components/spec-view";
import { Button } from "@/components/ui/button";
import { useApp } from "@/hooks/use-app";

export default function SpecPage() {
  const { me, loadError, saveSpec } = useApp();
  const [editing, setEditing] = useState<boolean | null>(null); // null: 저장한 스펙이 없을 때만 입력 화면
  const [saved, setSaved] = useState(false);
  const open = editing ?? !me?.spec;

  function show(edit: boolean, done = false) {
    setEditing(edit);
    setSaved(done);
    window.scrollTo({ top: 0 });
  }

  return (
    <Page
      art={papers}
      title="내 스펙"
      lead="한 번만 등록해 두면 모든 공고와 비교할 때 써요."
      action={
        me?.spec &&
        !open && (
          <Button variant="light" size="lg" onClick={() => show(true)}>
            수정하기
          </Button>
        )
      }
    >
      {saved && (
        <p role="status" className="mb-4">
          저장했어요.{" "}
          <Link href="/postings" className="font-medium text-brand underline underline-offset-4">
            나와 겹치는 공고 보기
          </Link>
        </p>
      )}
      {me && open && (
        <SpecForm
          saved={me.spec}
          portfolio={me.spec?.portfolio ?? null}
          onSave={(spec) => {
            setEditing(true); // 첫 단계를 저장해 스펙이 생겨도 입력 화면에 머문다
            return saveSpec(spec);
          }}
          onFinish={() => show(false, true)}
          onCancel={me.spec ? () => show(false) : undefined}
        />
      )}
      {me?.spec && !open && <SpecView spec={me.spec} />}
      {!me && !loadError && <p className="py-8 text-center text-muted-foreground">불러오는 중이에요.</p>}
    </Page>
  );
}
