"use client";

import Link from "next/link";
import { useState } from "react";
import papers from "@/art/papers.webp";
import { Page } from "@/components/page";
import { SpecForm } from "@/components/spec-form";
import { Button } from "@/components/ui/button";
import { useApp } from "@/hooks/use-app";
import demo from "@/lib/demo.json";

export default function SpecPage() {
  const { me, loadError, saveSpec } = useApp();
  const [saved, setSaved] = useState(false);
  const [example, setExample] = useState(false);

  return (
    <Page art={papers} title="내 스펙" lead="한 번만 등록해 두면 모든 공고와 비교할 때 써요.">
      {me && (
        <div className="panel p-5 sm:p-8">
          <Button
            variant="outline"
            size="sm"
            className="mb-6"
            onClick={() => {
              setExample(true);
              setSaved(false);
            }}
          >
            예시로 채우기
          </Button>
          <SpecForm
            key={example ? "example" : "saved"}
            saved={example ? demo.spec : me.spec}
            onSave={async (next) => {
              setSaved(false);
              if (await saveSpec(next)) setSaved(true);
            }}
          />
        </div>
      )}
      {saved && (
        <p role="status" className="mt-4 text-sm">
          저장했어요.{" "}
          <Link href="/postings" className="font-medium text-brand underline underline-offset-4">
            나와 겹치는 공고 보기
          </Link>
        </p>
      )}
      {!me && !loadError && <p className="py-8 text-center text-muted-foreground">불러오는 중이에요.</p>}
    </Page>
  );
}
