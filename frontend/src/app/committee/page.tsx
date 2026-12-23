import { Suspense } from "react";
import { Page } from "@/components/page";
import { Committee } from "./committee";

export default function CommitteePage() {
  return (
    <Suspense fallback={<Page title="모의 심사" lead="불러오는 중이에요." />}>
      <Committee />
    </Suspense>
  );
}
