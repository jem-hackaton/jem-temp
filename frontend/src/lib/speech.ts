// 음성 답변: 브라우저 음성 인식(Web Speech API)으로 말을 글자로 바꾼다.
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
  onspeechstart: (() => void) | null;
  onspeechend: (() => void) | null;
};
type RecognitionClass = new () => Recognition;

function recognitionClass(): RecognitionClass | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

// 단독으로 쓴 '음', '어', '으음', '흠', '아'를 군말로 센다. 음성 인식이 지운 군말은 셀 수 없다.
const FILLER = /(?:^|[\s,.])(?:음+|으+음*|어+|흠+|아+)(?=$|[\s,.])/g;
const FINISH_WAIT_MS = 3000; // 끝내기를 누른 뒤 마지막 말이 글자로 바뀌기를 기다리는 최대 시간

export type SpokenAnswer = { text: string; chars_per_min: number | null; fillers: number | null };

const noSubscribe = () => () => {};

export function useSpeech() {
  // 서버 렌더링 때는 모르므로 false, 브라우저에서 실제 지원 여부로 바뀐다
  const supported = useSyncExternalStore(noSubscribe, () => recognitionClass() !== null, () => false);
  const [listening, setListening] = useState(false);
  const [talking, setTalking] = useState(false); // 지금 말소리가 들리는지
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<Recognition | null>(null);
  const wanted = useRef(false); // 끝내기 전까지는 인식이 끊겨도 다시 켠다
  const text = useRef("");
  const startedAt = useRef(0);
  const ended = useRef<(() => void) | null>(null);

  useEffect(
    () => () => {
      wanted.current = false;
      rec.current?.abort();
    },
    [],
  );

  /** 답변 녹음을 시작한다. */
  const start = useCallback(() => {
    const Cls = recognitionClass();
    if (!Cls || rec.current) return;
    const r = new Cls();
    r.lang = "ko-KR";
    r.continuous = true;
    r.interimResults = false;
    r.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++)
        if (e.results[i].isFinal) text.current += ` ${e.results[i][0].transcript}`;
    };
    r.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      wanted.current = false;
      setError(
        e.error === "not-allowed"
          ? "마이크 권한이 없어요. 주소창의 권한 설정에서 마이크를 허용해 주세요."
          : "음성 인식이 멈췄어요. 이 답변을 다시 해 주세요.",
      );
    };
    r.onspeechstart = () => setTalking(true);
    r.onspeechend = () => setTalking(false);
    r.onend = () => {
      setTalking(false);
      if (wanted.current) {
        r.start(); // 말을 쉬면 브라우저가 인식을 끝내므로 다시 켠다
        return;
      }
      rec.current = null;
      setListening(false);
      ended.current?.();
    };
    rec.current = r;
    text.current = "";
    wanted.current = true;
    startedAt.current = performance.now();
    setError(null);
    r.start();
    setListening(true);
  }, []);

  /** 녹음을 끝내고 마지막 말까지 글자로 바뀌면 답변을 돌려준다. */
  const finish = useCallback(async (): Promise<SpokenAnswer> => {
    const ms = performance.now() - startedAt.current;
    wanted.current = false;
    if (rec.current) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, FINISH_WAIT_MS);
        ended.current = () => {
          clearTimeout(timer);
          resolve();
        };
        rec.current?.stop();
      });
      ended.current = null;
      rec.current?.abort();
      rec.current = null;
      setListening(false);
    }
    const spoken = text.current.trim();
    if (!spoken || ms < 1000) return { text: spoken, chars_per_min: null, fillers: null };
    return {
      text: spoken,
      chars_per_min: Math.min(2000, Math.round(spoken.replace(/\s/g, "").length / (ms / 60000))),
      fillers: Math.min(1000, (` ${spoken} `.match(FILLER) ?? []).length),
    };
  }, []);

  /** 저장하지 않고 녹음을 버린다. */
  const cancel = useCallback(() => {
    wanted.current = false;
    rec.current?.abort();
    rec.current = null;
    setListening(false);
  }, []);

  return { supported, listening, talking, error, start, finish, cancel };
}
