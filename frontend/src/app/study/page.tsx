import { Suspense } from "react";
import { StudyRoom } from "./study-room";

export default function StudyPage() {
  return (
    <main className="page">
      <Suspense fallback={<p className="py-12 text-center text-muted-foreground">불러오는 중이에요.</p>}>
        <StudyRoom />
      </Suspense>
    </main>
  );
}
