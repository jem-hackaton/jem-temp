import { Suspense } from "react";
import { Page } from "@/components/page";
import { Prepare } from "./prepare";

export default function PreparePage() {
  return (
    <Suspense fallback={<Page title="자소서·면접 준비" lead="불러오는 중이에요." />}>
      <Prepare />
    </Suspense>
  );
}
