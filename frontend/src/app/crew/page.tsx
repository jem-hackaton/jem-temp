import { Suspense } from "react";
import { CrewRoom } from "./crew";

export default function CrewPage() {
  return (
    <Suspense fallback={<main className="wrap pt-40 text-center" role="status">크루를 불러오는 중이에요.</main>}>
      <CrewRoom />
    </Suspense>
  );
}
