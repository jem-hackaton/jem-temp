"use client";

import { Pause, Play } from "lucide-react";
import { useRef, useState } from "react";
import type { Clip, MomentKind } from "@/lib/clips";

const LABEL: Record<MomentKind, string> = {
  gaze: "시선이 벗어났어요",
  posture: "자세가 무너졌어요",
  hands: "손동작이 컸어요",
};

/** 녹화본에서 한 구간만 움짤처럼 반복한다. 누르면 멈추고 다시 재생한다. */
function ClipVideo({ clip }: { clip: Clip }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const at = Math.floor(clip.at);
  const time = `${Math.floor(at / 60)}:${String(at % 60).padStart(2, "0")}`;
  const label = clip.kinds.map((k) => LABEL[k]).join(" ");

  const play = () => void ref.current?.play().catch(() => {}); // 자동 재생이 막히면 눌러서 본다
  const rewind = () => {
    if (ref.current) ref.current.currentTime = clip.start;
  };
  return (
    <figure className="w-full max-w-60">
      <button
        type="button"
        onClick={() => (playing ? ref.current?.pause() : play())}
        aria-label={`${time} ${label} 클립 ${playing ? "멈추기" : "재생하기"}`}
        className="relative block w-full cursor-pointer overflow-hidden rounded-2xl bg-secondary outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <video
          ref={ref}
          src={clip.url}
          muted
          playsInline
          preload="auto"
          className="aspect-[4/3] w-full -scale-x-100 object-cover"
          onLoadedMetadata={() => {
            rewind();
            if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) play();
          }}
          onTimeUpdate={(e) => {
            if (e.currentTarget.currentTime >= clip.start + clip.length) rewind();
          }}
          onEnded={() => {
            rewind();
            play();
          }}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
        />
        <span aria-hidden className="absolute right-2 bottom-2 grid size-8 place-items-center rounded-full bg-background/85">
          {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
        </span>
      </button>
      <figcaption className="mt-2 text-sm break-keep">
        <span className="font-medium text-brand tabular-nums">{time}</span> {label}
      </figcaption>
    </figure>
  );
}

export function MannerClips({ clips }: { clips: Clip[] }) {
  return (
    <div role="group" aria-label="태도가 흐트러진 순간" className="flex flex-wrap gap-4 pt-2">
      {clips.map((c) => (
        <ClipVideo key={`${c.url}-${c.start}`} clip={c} />
      ))}
    </div>
  );
}
