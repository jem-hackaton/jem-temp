// 면접 답변을 소리 없이 녹화해 두고, 태도가 흐트러진 순간만 몇 초짜리 클립으로 골라낸다.
// 녹화본은 이 화면의 메모리에만 둔다. 서버로 보내지 않고, 화면을 떠나면 지운다.
import { useCallback, useEffect, useRef, useState } from "react";

export type MomentKind = "gaze" | "posture" | "hands";
export type Moment = { kind: MomentKind; start: number; end: number }; // 녹화 시작부터 센 초
export type ClipRange = { start: number; length: number; at: number; kinds: MomentKind[] };
export type Clip = ClipRange & { url: string };

const CLIP_SECONDS = 4;
const LEAD_IN = 0.7; // 흐트러지기 직전부터 보여 준다
const PER_ANSWER = 2;
const GAP = 0.5; // 이보다 짧게 끊기면 한 번으로 본다
// 이만큼 이어져야 잡는다. 손은 최근 1초의 움직임으로 판정해 한 번만 들어도 1초쯤 이어지므로 더 길게 본다
const MIN_SECONDS: Record<MomentKind, number> = { gaze: 1, posture: 1, hands: 2 };

/** 장면마다 흐트러졌는지를 받아, 이어진 구간으로 묶는다. */
export class MomentFinder {
  private open = new Map<MomentKind, { start: number; last: number }>();
  private found: Moment[] = [];

  feed(kind: MomentKind, bad: boolean, t: number) {
    const now = this.open.get(kind);
    if (now && t - now.last > GAP) this.close(kind);
    if (!bad) return;
    const same = this.open.get(kind);
    if (same) same.last = t;
    else this.open.set(kind, { start: t, last: t });
  }

  private close(kind: MomentKind) {
    const m = this.open.get(kind);
    this.open.delete(kind);
    if (m && m.last - m.start >= MIN_SECONDS[kind]) this.found.push({ kind, start: m.start, end: m.last });
  }

  end(): Moment[] {
    for (const kind of [...this.open.keys()]) this.close(kind);
    return this.found;
  }
}

/** 보여 줄 구간을 고른다. 종류가 다른 것을 먼저, 그다음 오래 이어진 것을 고르고 거의 같은 장면은 하나만 남긴다. */
export function pickClips(moments: Moment[], duration: number): ClipRange[] {
  const longest = [...moments].sort((a, b) => b.end - b.start - (a.end - a.start));
  const first = longest.filter((m, i) => longest.findIndex((x) => x.kind === m.kind) === i);
  const picked: ClipRange[] = [];
  for (const m of [...first, ...longest.filter((x) => !first.includes(x))]) {
    if (picked.length === PER_ANSWER) break;
    const start = Math.max(0, Math.min(m.start - LEAD_IN, duration - CLIP_SECONDS));
    if (picked.some((p) => Math.abs(p.start - start) < CLIP_SECONDS / 2)) continue;
    const end = Math.min(start + CLIP_SECONDS, duration);
    // 같은 장면에서 함께 흐트러진 것도 적는다
    const also = longest.filter((x) => Math.min(x.end, end) - Math.max(x.start, start) >= GAP).map((x) => x.kind);
    picked.push({ start, length: end - start, at: m.start, kinds: [...new Set([m.kind, ...also])] });
  }
  return picked.sort((a, b) => a.start - b.start);
}

/** 답변 하나의 녹화. 녹화를 지원하지 않는 브라우저에서도 면접은 이어진다. */
export class AnswerRecorder {
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private startedAt = performance.now();

  constructor(stream: MediaStream) {
    try {
      this.recorder = new MediaRecorder(stream, { videoBitsPerSecond: 1_000_000 });
      this.recorder.ondataavailable = (e) => this.chunks.push(e.data);
      this.recorder.onstart = () => (this.startedAt = performance.now());
      this.recorder.start();
    } catch {
      this.recorder = null;
    }
  }

  /** 녹화를 시작한 뒤 지난 초 */
  time(now = performance.now()) {
    return Math.max(0, (now - this.startedAt) / 1000);
  }

  stop(): Promise<Blob | null> {
    const recorder = this.recorder;
    if (!recorder || recorder.state === "inactive") return Promise.resolve(null);
    return new Promise((resolve) => {
      recorder.onstop = () => resolve(new Blob(this.chunks, { type: recorder.mimeType }));
      recorder.onerror = () => resolve(null);
      recorder.stop();
    });
  }
}

export type AnswerRecording = { blob: Blob; ranges: ClipRange[] };

/** 질문 순서별 클립. 화면을 떠나거나 key(공고)가 바뀌면 녹화본을 지운다. */
export function useClips(key: string) {
  const [clips, setClips] = useState<Record<number, Clip[]>>({});
  const urls = useRef(new Map<number, string>());
  const here = useRef(false);

  const clear = useCallback(() => {
    urls.current.forEach((url) => URL.revokeObjectURL(url));
    urls.current.clear();
    setClips({});
  }, []);

  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
      clear();
    };
  }, [clear, key]);

  /** 답변 하나의 클립을 넣는다. 같은 질문에 다시 답하면 앞의 녹화본을 지운다. */
  const put = useCallback((turn: number, recording: AnswerRecording | null) => {
    const old = urls.current.get(turn);
    if (old) URL.revokeObjectURL(old);
    urls.current.delete(turn);
    let next: Clip[] = [];
    if (recording?.ranges.length && here.current) {
      const url = URL.createObjectURL(recording.blob);
      urls.current.set(turn, url);
      next = recording.ranges.map((r) => ({ ...r, url }));
    }
    setClips((all) => ({ ...all, [turn]: next }));
  }, []);

  return { clips, put, clear };
}
export type ClipStore = ReturnType<typeof useClips>;
