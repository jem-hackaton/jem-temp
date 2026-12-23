// 화면 효과용 소리 측정. 재기만 하고 저장하거나 보내지 않으며, 실패해도 면접에는 영향이 없다.
import { useCallback, useEffect, useRef, useState } from "react";

let shared: AudioContext | null = null;

/** 버튼을 누른 순간에 처음 불러야 브라우저가 소리 측정을 허용한다 */
export function audioContext(): AudioContext {
  shared ??= new AudioContext();
  if (shared.state === "suspended") shared.resume().catch(() => {});
  return shared;
}

export function newAnalyser(ctx: AudioContext): AnalyserNode {
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  analyser.smoothingTimeConstant = 0.6;
  return analyser;
}

/** 휴대폰은 마이크를 한 곳에서만 쓸 수 있어, 따로 켜면 음성 인식이 끊긴다 */
const isPhone = () => /Android|iPhone|iPad/i.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/** 답변하는 동안 내 목소리를 잰다. 잴 수 없으면 analyser가 null이다 */
export function useMicLevel() {
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const turn = useRef(0); // 마이크가 켜지기 전에 답변을 끝내면 늦게 온 마이크를 바로 끈다
  const release = useRef<(() => void) | null>(null);

  const stop = useCallback(() => {
    turn.current++;
    release.current?.();
    release.current = null;
    setAnalyser(null);
  }, []);

  useEffect(
    () => () => {
      turn.current++;
      release.current?.();
      release.current = null;
    },
    [],
  );

  const start = useCallback(async () => {
    stop();
    if (isPhone()) return;
    const mine = turn.current;
    try {
      const ctx = audioContext();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const off = () => stream.getTracks().forEach((t) => t.stop());
      if (turn.current !== mine) return off();
      const source = ctx.createMediaStreamSource(stream);
      const next = newAnalyser(ctx);
      source.connect(next);
      release.current = () => {
        source.disconnect();
        off();
      };
      setAnalyser(next);
    } catch {
      // 막대가 목소리 크기 대신 말하는 중인지에만 반응한다
    }
  }, [stop]);

  return { analyser, start, stop };
}
