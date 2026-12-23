// 면접관 목소리: 서버가 만든 사람 같은 음성(mp3)을 튼다. 받지 못하면 브라우저 내장 음성으로 읽는다.
import { useCallback, useEffect, useRef, useState } from "react";
import { audioContext, newAnalyser } from "@/lib/sound";

const LOAD_WAIT_MS = 10_000; // 서버 음성을 이만큼 기다리고, 늦으면 내장 음성으로 읽는다
const START_WAIT_MS = 4000; // 내장 음성이 이 안에 소리를 내지 않으면 읽지 못한 것으로 본다
// 아주 짧은 무음 wav. iPhone은 버튼을 누른 순간 한 번 틀어 둔 오디오만 나중에 다시 틀 수 있다
const SILENCE = "data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQIAAAAAAA==";

type VoiceState = "idle" | "loading" | "speaking";

/** 한국어 목소리. 아직 목록을 못 받았으면 undefined, 목록에 한국어가 없으면 null */
function koreanVoice(): SpeechSynthesisVoice | null | undefined {
  if (!("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return undefined;
  return voices.find((v) => /^ko\b/i.test(v.lang.replace("_", "-"))) ?? null;
}

function within<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("시간 초과")), ms);
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

/** 내장 음성으로 읽는다. 끝까지 읽으면 true, 읽지 못하면 false */
function speakBuiltIn(text: string, onStart: () => void): Promise<boolean> {
  const voice = koreanVoice();
  if (voice === null) return Promise.resolve(false);
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "ko-KR";
    if (voice) u.voice = voice;
    const timer = setTimeout(() => {
      resolve(false);
      window.speechSynthesis.cancel(); // 늦게 소리가 나서 답변과 겹치지 않게 한다
    }, START_WAIT_MS);
    u.onstart = () => {
      clearTimeout(timer);
      onStart();
    };
    u.onend = () => resolve(true);
    u.onerror = () => {
      clearTimeout(timer);
      resolve(false);
    };
    window.speechSynthesis.speak(u);
  });
}

/** 틀고 있는 소리와 같은 소리를 스피커에 잇지 않고 측정기에만 흘린다. 실제 재생은 건드리지 않아, 실패해도 질문은 들린다 */
async function measure(blob: Blob, el: HTMLAudioElement): Promise<{ analyser: AnalyserNode; stop: () => void }> {
  const ctx = audioContext();
  const buffer = await ctx.decodeAudioData(await blob.arrayBuffer());
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const analyser = newAnalyser(ctx);
  source.connect(analyser);
  source.start(0, el.currentTime);
  return { analyser, stop: () => source.disconnect() };
}

export function useVoice() {
  const [state, setState] = useState<VoiceState>("idle");
  const [failed, setFailed] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const turn = useRef(0); // 멈추거나 다음 질문으로 넘어가면 늘어나, 늦게 온 소리를 버린다
  const last = useRef<{ text: string; url: string; blob: Blob } | null>(null); // 다시 듣기용
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null); // 지금 나오는 목소리. 내장 음성은 잴 수 없어 null이다

  const silence = useCallback(() => {
    turn.current++;
    audio.current?.pause();
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  }, []);

  const stop = useCallback(() => {
    silence();
    setState("idle");
    setAnalyser(null);
  }, [silence]);

  useEffect(() => {
    // 내장 목소리 목록은 늦게 오는 브라우저가 있어 미리 불러 둔다
    if ("speechSynthesis" in window) window.speechSynthesis.getVoices();
    return () => {
      silence();
      if (last.current) URL.revokeObjectURL(last.current.url);
      last.current = null;
    };
  }, [silence]);

  /** 버튼을 누른 순간에 부른다. 휴대폰에서 나중에 소리를 틀 수 있게 된다. */
  const unlock = useCallback(() => {
    audio.current ??= new Audio();
    audio.current.src = SILENCE;
    try {
      audioContext();
    } catch {
      // 소리를 잴 수 없는 브라우저다. 효과만 단순해진다
    }
    audio.current.play().catch(() => {}); // 막혀도 질문을 틀 때 다시 시도한다
  }, []);

  /** 질문을 읽는다. load는 서버에서 소리를 받아 온다. 같은 질문을 다시 들으면 받아 둔 소리를 쓴다. */
  const speak = useCallback(
    async (text: string, load: () => Promise<Blob>) => {
      stop();
      const mine = turn.current;
      const current = () => turn.current === mine;
      setFailed(false);
      setState("loading");
      let ok = false;
      try {
        if (last.current?.text !== text) {
          const blob = await within(load(), LOAD_WAIT_MS);
          const url = URL.createObjectURL(blob);
          if (!current()) return URL.revokeObjectURL(url);
          if (last.current) URL.revokeObjectURL(last.current.url);
          last.current = { text, url, blob };
        }
        const el = (audio.current ??= new Audio());
        el.src = last.current.url;
        await el.play();
        if (!current()) return;
        setState("speaking");
        const done = new Promise<boolean>((resolve) => {
          el.onended = () => resolve(true);
          el.onerror = () => resolve(false);
        });
        const measuring = measure(last.current.blob, el).catch(() => null);
        void measuring.then((m) => m && current() && !el.ended && setAnalyser(m.analyser));
        ok = await done;
        void measuring.then((m) => m?.stop());
      } catch {
        if (!current()) return;
        ok = await speakBuiltIn(text, () => current() && setState("speaking"));
      }
      if (!current()) return;
      setState("idle");
      setAnalyser(null);
      setFailed(!ok);
    },
    [stop],
  );

  return { state, analyser, failed, speak, stop, unlock };
}
