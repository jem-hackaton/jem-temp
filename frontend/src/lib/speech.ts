// 말로 답하기: 브라우저 음성 인식(Web Speech API)으로 말을 글자로 바꾼다.
// 녹음은 저장하지 않는다. Chrome은 소리를 Google 서버에서 글자로 바꾼다.

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

// TypeScript DOM 타입에 아직 없어서 쓰는 부분만 적는다
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};
type RecognitionClass = new () => Recognition;

function recognitionClass(): RecognitionClass | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

// 단독으로 쓴 '음', '어', '으음', '흠', '아'를 군말로 센다. 음성 인식이 지운 군말은 셀 수 없다.
const FILLER = /(?:^|[\s,.])(?:음+|으+음*|어+|흠+|아+)(?=$|[\s,.])/g;

export type SpeechStats = { chars_per_min: number; fillers: number };

const noSubscribe = () => () => {};

export function useSpeech(onFinal: (text: string) => void) {
  // 서버 렌더링 때는 모르므로 false, 브라우저에서 실제 지원 여부로 바뀐다
  const supported = useSyncExternalStore(noSubscribe, () => recognitionClass() !== null, () => false);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<Recognition | null>(null);
  const wanted = useRef(false); // 사용자가 끄기 전까지는 인식이 끊겨도 다시 켠다
  const spoken = useRef(""); // 이번 답변에서 말로 입력한 글
  const ms = useRef(0);
  const since = useRef<number | null>(null);
  const onFinalRef = useRef(onFinal);

  useEffect(() => {
    onFinalRef.current = onFinal;
  }, [onFinal]);

  useEffect(() => {
    return () => {
      wanted.current = false;
      rec.current?.abort();
    };
  }, []);

  const pause = () => {
    if (since.current !== null) ms.current += performance.now() - since.current;
    since.current = null;
  };

  const start = useCallback(() => {
    const Cls = recognitionClass();
    if (!Cls || wanted.current) return;
    const r = new Cls();
    r.lang = "ko-KR";
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      let live = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const text = e.results[i][0].transcript;
        if (e.results[i].isFinal) {
          spoken.current += ` ${text}`;
          onFinalRef.current(text.trim());
        } else live += text;
      }
      setInterim(live);
    };
    r.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      wanted.current = false;
      setError(e.error === "not-allowed" ? "마이크 권한이 없어요. 주소창의 권한 설정에서 마이크를 허용해 주세요." : "음성 인식이 멈췄어요. 글로 답하거나 다시 눌러 주세요.");
    };
    r.onend = () => {
      if (wanted.current) {
        r.start(); // 말을 쉬면 브라우저가 인식을 끝내므로 다시 켠다
        return;
      }
      pause();
      setInterim("");
      setListening(false);
    };
    rec.current = r;
    wanted.current = true;
    setError(null);
    since.current = performance.now();
    r.start();
    setListening(true);
  }, []);

  const stop = useCallback(() => {
    wanted.current = false;
    rec.current?.stop();
    pause();
  }, []);

  /** 새 답변을 시작할 때 부른다. */
  const reset = useCallback(() => {
    spoken.current = "";
    ms.current = 0;
    since.current = wanted.current ? performance.now() : null;
  }, []);

  /** 이번 답변의 말 속도와 군말. 말로 입력하지 않았으면 null. */
  const stats = useCallback((): SpeechStats | null => {
    const text = spoken.current.trim();
    const total = ms.current + (since.current !== null ? performance.now() - since.current : 0);
    if (!text || total < 1000) return null;
    return {
      chars_per_min: Math.min(2000, Math.round(text.replace(/\s/g, "").length / (total / 60000))),
      fillers: Math.min(1000, (` ${text} `.match(FILLER) ?? []).length),
    };
  }, []);

  return { supported, listening, interim, error, start, stop, reset, stats };
}
