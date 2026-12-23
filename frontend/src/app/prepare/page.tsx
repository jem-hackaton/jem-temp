import { Suspense } from "react";
import { Prepare } from "./prepare";

export default function PreparePage() {
  return (
    <main className="page">
      <Suspense fallback={<p className="py-12 text-center text-muted-foreground">불러오는 중이에요.</p>}>
        <Prepare />
      </Suspense>
    </main>
  );
}
