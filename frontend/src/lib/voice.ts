// 면접관 목소리: 브라우저 내장 음성 합성(Web Speech API)으로 질문을 읽는다. API 키와 비용이 없다.
import { useCallback, useEffect, useRef, useState } from "react";

const START_WAIT_MS = 4000; // 이 안에 소리가 나지 않으면 읽지 못한 것으로 본다

/** 한국어 목소리. 아직 목록을 못 받았으면 undefined, 목록에 한국어가 없으면 null */
function koreanVoice(): SpeechSynthesisVoice | null | undefined {
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return undefined;
  return voices.find((v) => /^ko\b/i.test(v.lang.replace("_", "-"))) ?? null;
}

export function useVoice() {
  const [speaking, setSpeaking] = useState(false);
  const [failed, setFailed] = useState(false);
  // 읽는 중인 문장. 참조가 없으면 Chrome이 중간에 지워 end 이벤트가 오지 않을 수 있다
  const current = useRef<SpeechSynthesisUtterance | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const stop = useCallback(() => {
    clearTimeout(timer.current);
    current.current = null;
    setSpeaking(false);
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  }, []);

  useEffect(() => {
    // 목소리 목록은 늦게 오는 브라우저가 있어 미리 불러 둔다
    if ("speechSynthesis" in window) window.speechSynthesis.getVoices();
    return () => {
      clearTimeout(timer.current);
      current.current = null;
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    };
  }, []);

  /** 버튼을 누른 순간에 부른다. iPhone은 누른 직후에 한 번 소리를 내야 나중에도 읽을 수 있다. */
  const unlock = useCallback(() => {
    if (!("speechSynthesis" in window)) return;
    const silent = new SpeechSynthesisUtterance(" ");
    silent.volume = 0;
    window.speechSynthesis.speak(silent);
  }, []);

  const speak = useCallback(
    (text: string) => {
      stop();
      const voice = "speechSynthesis" in window ? koreanVoice() : null;
      setFailed(voice === null);
      if (voice === null) return;
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "ko-KR";
      if (voice) u.voice = voice;
      const end = (ok: boolean) => {
        if (current.current !== u) return; // 이미 멈췄거나 다음 질문을 읽고 있다
        clearTimeout(timer.current);
        current.current = null;
        setSpeaking(false);
        if (!ok) setFailed(true);
      };
      u.onstart = () => clearTimeout(timer.current);
      u.onend = () => end(true);
      u.onerror = () => end(false);
      current.current = u;
      setSpeaking(true);
      timer.current = setTimeout(() => {
        end(false);
        window.speechSynthesis.cancel(); // 늦게 소리가 나서 답변과 겹치지 않게 한다
      }, START_WAIT_MS);
      window.speechSynthesis.speak(u);
    },
    [stop],
  );

  return { speaking, failed, speak, stop, unlock };
}
