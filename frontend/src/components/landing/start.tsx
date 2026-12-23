"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { useStart } from "@/hooks/use-start";

export function StartButton({ id }: { id?: string }) {
  const { start, checking, entering } = useStart();
  return <button id={id} type="button" onClick={start} disabled={checking || entering} className={`group inline-flex h-14 items-center gap-8 rounded-full bg-primary pr-2 pl-7 font-semibold text-white outline-none focus-visible:ring-4 focus-visible:ring-ring/50 ${entering ? "opacity-70" : ""}`}>
    {entering ? "들어가는 중…" : "시작하기"}<span aria-hidden="true" className="grid size-10 place-items-center rounded-full bg-white text-primary"><ArrowUpRight className="size-5" /></span>
  </button>;
}

export function FloatingStart() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const update = () => {
      const hero = document.getElementById("hero-start")?.getBoundingClientRect();
      const closing = document.getElementById("landing-closing")?.getBoundingClientRect();
      setVisible(!!hero && !!closing && hero.bottom < 0 && closing.top > window.innerHeight);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => { window.removeEventListener("scroll", update); window.removeEventListener("resize", update); };
  }, []);
  return <div hidden={!visible} className="fixed inset-x-0 bottom-5 z-30 mx-auto w-fit rounded-full border border-primary/20 shadow-lg"><StartButton /></div>;
}
