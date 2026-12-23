"use client";

import { LazyMotion, MotionConfig } from "motion/react";

/** 화면 전체가 같은 속도와 느낌으로 움직이게 하는 값 */
export const EASE = [0.2, 0.7, 0.2, 1] as const;
export const SPRING = { type: "spring", stiffness: 260, damping: 30 } as const;

const features = () => import("@/lib/motion-features").then((f) => f.default);

/** 움직임 기능은 화면이 뜬 뒤에 불러오고, 기기에서 움직임을 줄이면 위치 이동을 끈다 */
export function Motion({ children }: { children: React.ReactNode }) {
  return (
    <LazyMotion strict features={features}>
      <MotionConfig reducedMotion="user" transition={{ duration: 0.4, ease: EASE }}>
        {children}
      </MotionConfig>
    </LazyMotion>
  );
}
