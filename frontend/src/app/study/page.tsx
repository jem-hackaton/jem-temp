import { Suspense } from "react";
import { Page } from "@/components/page";
import { StudyRoom } from "./study-room";

export default function StudyPage() {
  return (
    <Suspense fallback={<Page title="공부" lead="불러오는 중이에요." />}>
      <StudyRoom />
    </Suspense>
  );
}
