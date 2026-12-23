"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useApp } from "@/hooks/use-app";
import type { Me } from "@/lib/types";

// 로그인하러 나갔다 와도 시작하기를 눌렀다는 것을 알 수 있게 주소에 남긴다
const PARAM = "start";
const asked = () => new URLSearchParams(window.location.search).has(PARAM);

const nextPage = (me: Me) => (!me.spec ? "/spec" : me.saved.length > 0 ? "/plan" : "/postings");

/** 소개의 시작하기: 로그인하지 않았으면 바로 로그인하고, 지금 할 일이 있는 화면으로 들어간다 */
export function useStart() {
  const { user, me, loadError, login } = useApp();
  const router = useRouter();
  const [clicked, setClicked] = useState(false);

  useEffect(() => {
    if (me && (clicked || asked())) router.replace(nextPage(me));
  }, [me, clicked, router]);

  return {
    start: () => {
      if (me) return router.push(nextPage(me));
      if (user) return setClicked(true); // 내 정보를 다 불러오면 이동한다
      const url = new URL(window.location.href);
      url.searchParams.set(PARAM, "1");
      window.history.replaceState(null, "", url);
      void login();
    },
    /** 로그인했는지 확인하는 중 */
    checking: user === undefined,
    /** 내 정보를 불러와 이동하기를 기다리는 중 */
    entering: !!user && !me && !loadError && (clicked || asked()),
  };
}
