"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useApp } from "@/hooks/use-app";
import type { Prep } from "@/lib/preps";
import type { Posting } from "@/lib/types";

export type Overlap = { label: string; names: string[] };

/** 내 스펙과 담은 공고에 겹치는 것. 겹치는 것이 없는 항목은 뺀다 */
export function overlapsOf(matched: string[], preps: Prep[], saved: boolean): Overlap[] {
  const matchedSet = new Set(matched.map((k) => k.toLowerCase()));
  const names = (state: Prep["state"]) => preps.filter((p) => p.state === state && !matchedSet.has(p.label.toLowerCase())).map((p) => p.label);
  return [
    { label: "내 스펙과 겹침", names: matched },
    { label: "이미 해둔 준비", names: names("done") },
    { label: "담은 공고와 겹치는 준비", names: saved ? [] : names("need") }, // 담은 공고끼리는 당연히 겹친다
  ].filter((o) => o.names.length > 0);
}

export function SaveButton({ posting, variant = "outline" }: { posting: Posting; variant?: "outline" | "default" }) {
  const { user, login, me, save, unsave } = useApp();
  const [pending, setPending] = useState(false);
  const saved = !!me?.saved.some((s) => s.posting.id === posting.id);

  async function toggle() {
    if (!user) return login();
    setPending(true);
    await (saved ? unsave(posting.id) : save(posting.id));
    setPending(false);
  }

  return (
    <Button
      variant={saved ? "light" : variant}
      className="min-w-20 motion-reduce:transition-none"
      aria-label={`${posting.title} ${saved ? "빼기" : "담기"}`}
      onClick={toggle}
      disabled={pending || (user !== null && !me)}
    >
      {saved ? "담김" : "담기"}
    </Button>
  );
}
