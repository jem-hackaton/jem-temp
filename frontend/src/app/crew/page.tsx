import { Suspense } from "react";
import { Page } from "@/components/page";
import { CrewRoom } from "./crew";

export default function CrewPage() {
  return (
    <Suspense fallback={<Page title="크루" lead="불러오는 중이에요." />}>
      <CrewRoom />
    </Suspense>
  );
}
