import { Suspense } from "react";
import { Page } from "@/components/page";
import { Committee } from "./committee";

export default function CommitteePage() {
  return (
    <Suspense fallback={<Page title="취업 시뮬레이션" lead="불러오는 중이에요." />}>
      <Committee />
    </Suspense>
  );
}
