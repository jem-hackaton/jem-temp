"use client";

import { Volume2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { AnswerReview } from "@/components/answer-review";
import { MannerClips } from "@/components/manner-clips";
import { ScoreMark } from "@/components/score-mark";
import { Button } from "@/components/ui/button";
import { VoiceBars, VoiceOrb } from "@/components/voice-visuals";
import { request, requestBlob } from "@/lib/api";
import { useClips } from "@/lib/clips";
import type { Clip } from "@/lib/clips";
import { MannerTracker } from "@/lib/manner";
import { useMicLevel } from "@/lib/sound";
import { useSpeech } from "@/lib/speech";
import type { AnswerSignals, Interview, InterviewRequest, InterviewTurn } from "@/lib/types";
import { Waiting } from "@/components/waiting";
import { cn } from "@/lib/utils";
import { useVoice } from "@/lib/voice";

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** 잰 값만 [이름, 값] 목록으로. */
function mannerItems(s: AnswerSignals): [string, string][] {
  const items: [string, string | null][] = [
    ["정면 응시", s.gaze === null ? null : pct(s.gaze)],
    ["얼굴이 보인 시간", s.face === null || s.face >= 0.95 ? null : pct(s.face)],
    ["고개 기울기", s.head_tilt === null ? null : `${Math.round(s.head_tilt)}°`],
    ["고개 흔들림", s.head_motion === null ? null : `${Math.round(s.head_motion)}°`],
    ["미소", s.smile === null ? null : pct(s.smile)],
    ["굳은 표정", s.stiff === null ? null : pct(s.stiff)],
    ["어깨 기울기", s.shoulder_tilt === null ? null : `${Math.round(s.shoulder_tilt)}°`],
    ["구부정한 자세", s.slouch === null ? null : pct(s.slouch)],
    ["말 속도", s.chars_per_min === null ? null : `분당 ${s.chars_per_min}자`],
    ["군말", s.fillers === null ? null : `${s.fillers}회`],
  ];
  return items.filter((x): x is [string, string] => x[1] !== null);
}

function MannerNumbers({ signals, className }: { signals: AnswerSignals; className?: string }) {
  const items = mannerItems(signals);
  if (!items.length) return null;
  return (
    <dl className={`flex flex-wrap gap-x-5 gap-y-1 text-sm ${className ?? ""}`}>
      {items.map(([k, v]) => (
        <div key={k} className="flex gap-1.5">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="font-medium tabular-nums">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

const INTRO = [
  ["질문 4개에 답해요", "AI 면접관이 이 공고와 내 스펙, 여기서 쓴 자소서를 읽고 물어봐요. 답이 모호하면 꼬리 질문이 이어져요."],
  ["질문을 듣고 말로 답해요", "면접관이 질문을 읽어 줘요. '답변 시작하기'를 누른 뒤 말하고, '답변 끝내기'를 누르면 받아 적은 답변을 확인하고 제출해요."],
  ["답변마다 평가받아요", "끝나면 점수와 모범 답안, 말 속도와 군말을 알려 드려요. 화상 면접은 시선, 자세, 손동작이 흐트러진 순간을 짧은 영상으로 보여 드려요."],
];

function Turn({ turn, number, clips = [] }: { turn: InterviewTurn; number: number; clips?: Clip[] }) {
  return (
    <li className="border-t pt-8 first:border-t-0 first:pt-0">
      <p className="flex items-center gap-3 text-sm text-muted-foreground">
        <span className="text-3xl leading-none font-semibold text-brand">{number}</span> {turn.kind}
      </p>
      <p className="mt-3 text-xl leading-snug font-semibold break-keep sm:text-2xl">{turn.question}</p>
      {turn.answer && <p className="mt-4 ml-auto w-fit max-w-[90%] rounded-2xl rounded-tr-md bg-primary not-dark:text-primary-foreground px-6 py-4 whitespace-pre-wrap">{turn.answer}</p>}
      {turn.feedback && (
        <div className="mt-6 space-y-2 break-keep">
          <p className="text-lg font-semibold tabular-nums text-brand">{turn.feedback.score}점</p>
          <p>{turn.feedback.good}</p>
          <p>{turn.feedback.improve}</p>
          {turn.feedback.manner && (
            <p>
              <span className="font-medium">태도</span> {turn.feedback.manner}
            </p>
          )}
          {turn.signals && <MannerNumbers signals={turn.signals} className="text-muted-foreground" />}
          {clips.length > 0 && <MannerClips clips={clips} />}
          <details>
            <summary className="cursor-pointer font-medium">모범 답안 보기</summary>
            <p className="mt-1.5">{turn.feedback.example}</p>
            <p className="mt-1.5 text-muted-foreground">괄호는 내 실제 경험으로 채우세요.</p>
          </details>
        </div>
      )}
    </li>
  );
}

function Report({ report }: { report: NonNullable<Interview["report"]> }) {
  return (
    <section aria-label="면접 결과" className="panel p-5 sm:p-8">
      <ScoreMark score={report.score} />
      <p className="mt-5 text-lg break-keep">{report.summary}</p>
      <div className="mt-6 grid gap-6 text-sm md:grid-cols-2">
        {[
          { title: "잘한 점", items: report.strengths },
          { title: "보완할 점", items: report.improvements },
        ].map(
          ({ title, items }) =>
            items.length > 0 && (
              <div key={title}>
                <h3 className="section-title">{title}</h3>
                <ul className="mt-1.5 list-disc space-y-1 pl-5 break-keep">
                  {items.map((x, i) => (
                    <li key={i}>{x}</li>
                  ))}
                </ul>
              </div>
            ),
        )}
      </div>
      {report.signals && (
        <div className="mt-6 border-t pt-6">
          <h3 className="section-title">태도</h3>
          <p className="mt-1.5 text-xs text-muted-foreground">내용 점수에는 넣지 않았어요. {report.signals.face === null ? "음성 인식" : "웹캠과 음성 인식"}으로 잰 값이라 참고용이에요.</p>
          {report.manner && <p className="mt-3 break-keep">{report.manner}</p>}
          <MannerNumbers signals={report.signals} className="mt-3" />
        </div>
      )}
    </section>
  );
}

/** 끝난 면접의 결과: 총평과 답변별 피드백. 클립은 방금 본 화상 면접에만 있다 */
export function InterviewResult({ interview, clips, children }: { interview: Interview; clips?: Record<number, Clip[]>; children?: ReactNode }) {
  if (!interview.report) return null;
  return (
    <>
      <Report report={interview.report} />
      <div className="panel space-y-8 p-5 sm:p-8">
        <ol className="space-y-8">
          {interview.turns.map((t, i) => (
            <Turn key={i} turn={t} number={i + 1} clips={clips?.[i]} />
          ))}
        </ol>
        {children}
      </div>
    </>
  );
}

type Devices = "off" | "loading" | "on";
// 화상 면접은 웹캠으로 태도까지 재고, 음성 면접은 카메라 없이 듣고 말하기만 한다
type Mode = "video" | "voice";

function deviceError(e: unknown, mode: Mode): string {
  const name = e instanceof DOMException ? e.name : "";
  if (mode === "voice") {
    if (name === "NotAllowedError") return "마이크를 허용해야 면접을 할 수 있어요. 주소창의 권한 설정에서 마이크를 허용해 주세요.";
    if (name === "NotFoundError") return "마이크를 찾지 못했어요. 연결한 뒤 다시 눌러 주세요.";
    if (name === "NotReadableError") return "다른 앱이 마이크를 쓰고 있어요. 그 앱을 닫고 다시 눌러 주세요.";
    return "마이크를 켜지 못했어요. 새로 고친 뒤 다시 눌러 주세요.";
  }
  if (name === "NotAllowedError") return "카메라와 마이크를 허용해야 면접을 할 수 있어요. 주소창 왼쪽의 권한 설정에서 둘 다 허용해 주세요.";
  if (name === "NotFoundError") return "카메라나 마이크를 찾지 못했어요. 연결한 뒤 다시 눌러 주세요.";
  if (name === "NotReadableError") return "다른 앱이 카메라나 마이크를 쓰고 있어요. 그 앱을 닫고 다시 눌러 주세요.";
  return "카메라를 켜지 못했어요. 새로 고친 뒤 다시 눌러 주세요.";
}

/** 화상과 음성 가운데 고르는 버튼 */
function ModeButtons({ verb, disabled, onPick, variant }: { verb: string; disabled: boolean; onPick: (mode: Mode) => void; variant?: "outline" }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button size="lg" variant={variant} onClick={() => onPick("video")} disabled={disabled}>
        화상 면접 {verb}
      </Button>
      <Button size="lg" variant="outline" onClick={() => onPick("voice")} disabled={disabled}>
        음성 면접 {verb}
      </Button>
    </div>
  );
}

export function InterviewRoom({
  postingId,
  interview,
  onChange,
}: {
  postingId: string;
  interview: Interview | null;
  onChange: (i: Interview) => void;
}) {
  const [busy, setBusy] = useState<InterviewRequest["action"] | "prepare" | "hearing" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [devices, setDevices] = useState<Devices>("off");
  const [mode, setMode] = useState<Mode>("video");
  const [answering, setAnswering] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [opening, setOpening] = useState(false); // 새 면접을 시작해 첫 질문이 나올 때까지
  const [draft, setDraft] = useState<{ answer: string; signals: AnswerSignals } | null>(null); // 말은 끝냈고 아직 제출하지 않은 답변
  const videoRef = useRef<HTMLVideoElement>(null);
  const tracker = useRef<MannerTracker | null>(null);
  const answerStart = useRef(0);
  const clips = useClips(postingId);
  const speech = useSpeech();
  const voice = useVoice();
  const mic = useMicLevel();
  const wakeLock = useRef<WakeLockSentinel | null>(null);

  const last = interview?.turns[interview.turns.length - 1];
  const inProgress = !!interview && !interview.report;
  const waitingForMe = inProgress && last?.answer === null;
  const answered = !!interview?.turns.some((t) => t.answer);

  const stopDevices = useCallback(() => {
    tracker.current?.stop();
    tracker.current = null;
    void wakeLock.current?.release();
    wakeLock.current = null;
    setDevices("off");
  }, []);

  // 화면을 떠나면 카메라를 끈다 (마이크는 useSpeech가, 목소리는 useVoice가 끈다)
  useEffect(
    () => () => {
      tracker.current?.stop();
      void wakeLock.current?.release();
    },
    [],
  );

  /** 휴대폰 화면이 꺼지면 음성 인식이 끊기므로 켜 둔다. 지원하지 않거나 거절돼도 면접은 할 수 있다. */
  const keepAwake = async () => {
    if (!("wakeLock" in navigator) || (wakeLock.current && !wakeLock.current.released)) return;
    try {
      wakeLock.current = await navigator.wakeLock.request("screen");
    } catch {
      // 배터리 절약 모드 등에서 거절된다
    }
  };

  // 답변 중 경과 시간
  useEffect(() => {
    if (!answering) return;
    const timer = setInterval(() => setElapsed(Math.floor((performance.now() - answerStart.current) / 1000)), 500);
    return () => clearInterval(timer);
  }, [answering]);

  /** 마이크를 켜고, 화상 면접이면 카메라와 분석 모델도 켠다. 하나라도 안 되면 면접을 시작하지 않는다. */
  const prepare = async (next: Mode): Promise<boolean> => {
    if (devices === "on" && mode === next) return true;
    setError(null);
    setMode(next);
    if (!speech.supported) {
      setError("이 브라우저는 음성 답변을 지원하지 않아요. Chrome으로 열어 주세요.");
      return false;
    }
    if (!videoRef.current) return false;
    voice.unlock();
    setBusy("prepare");
    setDevices("loading");
    try {
      // 마이크 권한을 미리 받아 둔다. 녹음은 음성 인식이 따로 한다
      (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach((t) => t.stop());
      if (next === "video") tracker.current = await MannerTracker.start(videoRef.current);
      else await keepAwake();
      setDevices("on");
      return true;
    } catch (e) {
      setDevices("off");
      setError(deviceError(e, next));
      return false;
    } finally {
      setBusy(null);
    }
  };

  const path = `/api/saved/${encodeURIComponent(postingId)}/interview`;
  const ask = (question: string) => void voice.speak(question, () => requestBlob("POST", `${path}/voice`));

  const run = async (action: InterviewRequest["action"], body?: Partial<InterviewRequest>): Promise<boolean> => {
    setBusy(action);
    setError(null);
    try {
      const next = await request<Interview>("POST", path, {
        action,
        answer: "",
        ...body,
      } satisfies InterviewRequest);
      if (next.report) {
        // 면접이 끝나면 카메라와 마이크를 끈다
        speech.cancel();
        voice.stop();
        stopDevices();
      }
      setDraft(null); // 실패하면 남겨서 다시 제출할 수 있게 한다
      onChange(next);
      const asked = next.turns.at(-1);
      if (!next.report && asked?.answer === null) ask(asked.question);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "알 수 없는 오류가 났어요.");
      return false;
    } finally {
      setBusy(null);
    }
  };

  const begin = async (next: Mode) => {
    setOpening(true);
    if (!(await prepare(next))) return;
    clips.clear();
    if (!(await run("start"))) stopDevices(); // 질문을 받지 못하면 면접장을 닫고 처음부터 다시 고르게 한다
  };

  const resume = async (next: Mode) => {
    setOpening(false);
    if ((await prepare(next)) && waitingForMe && last) ask(last.question);
  };

  const startAnswer = () => {
    setError(null);
    setDraft(null);
    voice.stop(); // 면접관 목소리가 답변으로 인식되지 않게 한다
    if (mode === "voice") void keepAwake();
    tracker.current?.reset();
    answerStart.current = performance.now();
    setElapsed(0);
    speech.start();
    void mic.start();
    setAnswering(true);
  };

  const finishAnswer = async () => {
    setAnswering(false);
    mic.stop();
    setBusy("hearing");
    const recording = tracker.current?.endRecording(); // 말을 받아 적는 동안은 녹화하지 않는다
    const spoken = await speech.finish();
    const seconds = Math.min(3600, Math.round((performance.now() - answerStart.current) / 100) / 10);
    const camera = tracker.current?.summary() ?? null;
    const clip = (await recording) ?? null;
    setBusy(null);
    if (!spoken.text) {
      setError("답변을 알아듣지 못했어요. 마이크를 확인하고 다시 답변해 주세요.");
      return;
    }
    const signals: AnswerSignals = {
      seconds,
      face: null,
      gaze: null,
      head_tilt: null,
      head_motion: null,
      smile: null,
      stiff: null,
      shoulder_tilt: null,
      slouch: null,
      ...camera,
      chars_per_min: spoken.chars_per_min,
      fillers: spoken.fillers,
    };
    if (interview) clips.put(interview.turns.length - 1, clip); // 다시 답변하면 새 클립으로 바뀐다
    setDraft({ answer: spoken.text.slice(0, 3000), signals });
  };

  const submitAnswer = () => {
    if (!draft) return;
    setOpening(false);
    voice.stop(); // 다시 듣던 질문이 다음 질문과 겹치지 않게 한다
    void run("answer", draft);
  };

  const starting = busy === "prepare" || busy === "start";
  const live = starting || (devices !== "off" && inProgress);
  // 질문이 나올 자리에 지금 무엇을 기다리는지 보여 준다
  const wait: { text: string; note?: string; step?: number } | null =
    busy === "prepare"
      ? { text: mode === "voice" ? "마이크를 켜고 있어요." : "카메라와 마이크를 켜고 있어요.", note: mode === "voice" ? undefined : "처음에는 몇 초 걸려요.", step: 0 }
      : busy === "start"
        ? { text: "질문을 준비하고 있어요.", note: "공고와 내 스펙, 자소서를 읽고 있어요. 곧 소리로 질문하니 소리를 켜 주세요.", step: 1 }
        : busy === "answer"
          ? interview?.remaining
            ? { text: "답변을 듣고 다음 질문을 준비하고 있어요." }
            : { text: "답변을 확인하고 있어요.", note: "마지막 답변이면 평가까지 10초쯤 걸려요." }
          : busy === "finish"
            ? { text: "면접을 평가하고 있어요.", note: "10초쯤 걸려요." }
            : opening && voice.state === "loading"
              ? { text: "면접관이 곧 질문해요.", note: "소리를 켜 주세요.", step: 2 }
              : null;
  const status = (
    <>
      {live && voice.failed && (
        <p className="text-sm break-keep text-muted-foreground">이 기기에서는 질문을 읽어 줄 수 없어요. 화면의 질문을 보고 답해 주세요.</p>
      )}
      {(error || speech.error) && (
        <p role="alert" className="text-sm break-keep text-urgent">
          {error ?? speech.error}
        </p>
      )}
    </>
  );

  // 면접장: 가운데 내 모습(음성 면접은 마이크), 그 위에 지금 질문. 비디오는 카메라를 켜기 전에도 있어야 하므로 늘 그리고 숨긴다
  const number = interview?.turns.length ?? 0;
  const clock = `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}`;
  // 걸으면서도 누르기 쉽게 음성 면접은 버튼을 크게 한다
  const answerButton = mode === "voice" ? "h-20 w-full max-w-md text-xl" : undefined;
  const asking = voice.state === "speaking";
  // 마이크를 잴 수 없는 기기(휴대폰)에서는 음성 인식이 말소리를 들을 때만 막대를 움직인다
  const bars = (size: string) => <VoiceBars analyser={mic.analyser} active={mic.analyser ? answering : speech.talking} className={cn("animate-in fade-in", size)} />;
  const room = (
    <section aria-label="면접장" hidden={!live} className="panel space-y-5 p-5 sm:p-8">
      <div className="min-h-36 text-center">
        {wait && (
          <Waiting
            text={wait.text}
            note={wait.note}
            steps={opening && wait.step !== undefined ? [mode === "voice" ? "마이크 켜기" : "카메라 켜기", "질문 준비", "목소리 준비"] : undefined}
            current={wait.step}
            className="mx-auto max-w-2xl"
          />
        )}
        {!wait && waitingForMe && last && (
          <>
            <p className="text-sm text-muted-foreground">
              질문 {number} · {last.kind}
              {interview.remaining > 0 ? ` · 남은 질문 ${interview.remaining}개` : " · 마지막 질문"}
            </p>
            <h2 className="mt-2 text-xl leading-snug font-semibold break-keep sm:text-2xl">{last.question}</h2>
            {!voice.failed && (
              <Button
                variant={voice.state === "idle" ? "ghost" : "secondary"}
                className={cn("mt-3", voice.state !== "idle" && "disabled:opacity-100", answering && "invisible")} // 답변 중에도 자리를 남겨 화면이 튀지 않는다
                onClick={() => {
                  setOpening(false);
                  ask(last.question);
                }}
                disabled={!!busy || voice.state !== "idle"}
              >
                <Volume2 aria-hidden className={cn(voice.state !== "idle" && "animate-pulse")} />
                {{ idle: "질문 다시 듣기", loading: "소리 준비 중", speaking: "질문 읽는 중" }[voice.state]}
              </Button>
            )}
            {/* 안내가 나오고 사라져도 아래 화면이 움직이지 않게 자리를 남긴다 */}
            <p role="status" className="mt-2 min-h-5 text-sm text-muted-foreground">
              {busy === "hearing" && "마지막 말까지 받아 적고 있어요."}
              {!busy && voice.state === "loading" && "면접관이 곧 질문해요. 소리를 켜 주세요."}
              {!busy && voice.state === "speaking" && "면접관이 질문하고 있어요."}
            </p>
          </>
        )}
      </div>
      {mode === "voice" && !draft && (
        <div className="flex flex-col items-center gap-3">
          {/* 원과 막대가 바뀌어도 아래 버튼이 움직이지 않게 높이를 고정한다 */}
          <div className="grid h-60 w-full place-items-center sm:h-72">
            {answering ? bars("h-32 w-full max-w-lg sm:h-36") : <VoiceOrb analyser={voice.analyser} active={asking} className="size-60 animate-in fade-in sm:size-72" />}
          </div>
          <p className="text-lg font-medium tabular-nums">{answering ? `답변 중 ${clock}` : "AI 면접관"}</p>
        </div>
      )}
      <div className="@container mx-auto max-w-3xl space-y-5">
        <div hidden={mode === "voice"} className="relative overflow-hidden rounded-2xl bg-secondary">
          {/* 거울처럼 보이게 좌우만 뒤집는다. 분석은 원본 영상으로 한다 */}
          <video ref={videoRef} muted playsInline aria-label="내 모습" className="aspect-[4/3] w-full -scale-x-100 object-cover" />
          {mode === "video" && devices === "on" && (
            <div className="dark absolute top-3 right-3 rounded-full bg-black/55">
              <VoiceOrb analyser={voice.analyser} active={asking} className="size-20 sm:size-28" />
            </div>
          )}
          {answering && mode === "video" && (
            <div className="absolute inset-x-3 bottom-3 mx-auto flex w-fit max-w-full items-center gap-4 rounded-full bg-background/85 px-5 py-2 text-sm font-medium tabular-nums">
              <p className="flex shrink-0 items-center gap-2">
                <span aria-hidden className="size-2.5 animate-pulse rounded-full bg-urgent" />
                답변 중 {clock}
              </p>
              {bars("h-10 w-36 min-w-0 sm:w-64")}
            </div>
          )}
        </div>
        {draft && busy !== "answer" && (
          <AnswerReview
            text={draft.answer}
            seconds={draft.signals.seconds}
            large={mode === "voice"}
            busy={!!busy}
            onSubmit={submitAnswer}
            onRetry={startAnswer}
          />
        )}
        {devices === "on" && inProgress && !draft && busy !== "finish" && (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {waitingForMe &&
              (answering ? (
                <Button size="lg" className={answerButton} onClick={() => void finishAnswer()}>
                  답변 끝내기
                </Button>
              ) : (
                // 소리가 나오기 전에 누르면 질문을 듣지 못하므로 기다린다. 읽는 중에는 눌러서 바로 답할 수 있다
                <Button size="lg" className={answerButton} onClick={startAnswer} disabled={!!busy || voice.state === "loading"}>
                  답변 시작하기
                </Button>
              ))}
            {!waitingForMe && (
              // 마지막 답은 저장됐지만 평가가 실패한 경우
              <Button size="lg" onClick={() => run("finish")} disabled={!!busy}>
                평가받기
              </Button>
            )}
            {waitingForMe && answered && !answering && (
              <Button variant="ghost" onClick={() => run("finish")} disabled={!!busy}>
                여기서 끝내고 평가받기
              </Button>
            )}
          </div>
        )}
      </div>
    </section>
  );

  return (
    <div className="space-y-4">
      {!interview && !live && (
        <div className="panel space-y-6 p-5 sm:p-8">
          <h2 className="section-title">이 공고에 맞춘 모의 면접이에요</h2>
          <ol className="grid gap-3 md:grid-cols-3">
            {INTRO.map(([title, text], i) => (
              <li key={title} className="rounded-xl bg-tint p-5 break-keep">
                <span className="text-2xl leading-none font-semibold text-brand">{i + 1}</span>
                <h3 className="mt-3 font-bold">{title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{text}</p>
              </li>
            ))}
          </ol>
          <p className="text-sm break-keep text-muted-foreground">
            화상 면접은 카메라와 마이크를 써요. 답하는 모습은 흐트러진 순간을 보여 드리려고 소리 없이 이 브라우저에만 잠시 녹화해요.
            서버로 보내지 않고, 이 화면을 떠나면 지워요. 음성 면접은 마이크만 써서 이동 중에도 휴대폰으로 할 수 있어요. 화면은 켜 두고, 길을 건널 때는 잠시 멈춰 주세요. 말은 Chrome 음성 인식으로 글자로 바꿔요.
          </p>
          <ModeButtons verb="시작" onPick={(m) => void begin(m)} disabled={!!busy} />
        </div>
      )}
      {inProgress && !live && (
        <div className="panel space-y-4 p-5 sm:p-8">
          <p className="break-keep">진행 중인 면접이 있어요. 화상과 음성 가운데 골라 이어서 답해 주세요.</p>
          <ModeButtons verb="이어하기" onPick={(m) => void resume(m)} disabled={!!busy} />
        </div>
      )}
      {interview?.report && !live && (
        <InterviewResult interview={interview} clips={clips.clips}>
          <div className="space-y-3">
            <p className="font-medium">새 질문으로 다시 해 볼까요?</p>
            <ModeButtons verb="다시 하기" onPick={(m) => void begin(m)} disabled={!!busy} variant="outline" />
          </div>
        </InterviewResult>
      )}
      {room}
      {status}
    </div>
  );
}
