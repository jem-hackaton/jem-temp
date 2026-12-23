import { Suspense } from "react";
import { Prepare } from "./prepare";

export default function PreparePage() {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
      <Suspense fallback={<p className="py-12 text-center text-muted-foreground">불러오는 중이에요.</p>}>
        <Prepare />
      </Suspense>
    </main>
  );
}
