import { Suspense } from "react";
import { Page } from "@/components/page";
import { InterviewScreen } from "./interview-screen";

export default function InterviewPage() {
  return (
    <Suspense fallback={<Page title="AI 면접" lead="불러오는 중이에요." />}>
      <InterviewScreen />
    </Suspense>
  );
}
