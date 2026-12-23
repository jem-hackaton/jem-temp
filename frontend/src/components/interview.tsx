"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ScoreMark } from "@/components/score-mark";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { request } from "@/lib/api";
import { MannerTracker } from "@/lib/manner";
import { useSpeech } from "@/lib/speech";
import type { AnswerSignals, Interview, InterviewRequest, InterviewTurn } from "@/lib/types";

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
  ["질문 4개에 답해요", "AI 면접관이 이 공고와 내 스펙, 여기서 쓴 이력서와 자소서를 읽고 물어봐요."],
  ["꼬리 질문이 이어져요", "답이 모호하면 한 번 더 물어봐요."],
  ["답변마다 평가받아요", "끝나면 점수와 모범 답안을 보여 드려요."],
];

function Turn({ turn, number }: { turn: InterviewTurn; number: number }) {
  return (
    <li className="border-t pt-8 first:border-t-0 first:pt-0">
      <p className="flex items-center gap-3 text-sm text-muted-foreground">
        <span className="text-3xl leading-none font-semibold text-brand">{number}</span> {turn.kind}
      </p>
      <p className="mt-3 text-xl leading-snug font-semibold break-keep sm:text-2xl">{turn.question}</p>
      {turn.answer && <p className="mt-4 ml-auto w-fit max-w-[90%] rounded-2xl rounded-tr-md bg-primary px-6 py-4 whitespace-pre-wrap">{turn.answer}</p>}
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
          <p className="mt-1.5 text-xs text-muted-foreground">내용 점수에는 넣지 않았어요. 웹캠과 음성 인식으로 잰 값이라 참고용이에요.</p>
          {report.manner && <p className="mt-3 break-keep">{report.manner}</p>}
          <MannerNumbers signals={report.signals} className="mt-3" />
        </div>
      )}
    </section>
  );
}

/** 웹캠 미리보기와 켜기/끄기. 분석은 브라우저 안에서만 한다. */
function CameraPanel({
  state,
  error,
  videoRef,
  onToggle,
}: {
  state: "off" | "loading" | "on";
  error: string | null;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  onToggle: () => void;
}) {
  return (
    <div className="flex flex-wrap items-start gap-4 panel p-5 sm:p-8">
      {/* 거울처럼 보이게 좌우만 뒤집는다. 분석은 원본 영상으로 한다 */}
      <video
        ref={videoRef}
        muted
        playsInline
        aria-label="내 웹캠 화면"
        className={`aspect-[4/3] w-40 -scale-x-100 rounded-2xl bg-secondary object-cover ${state === "off" ? "hidden" : ""}`}
      />
      <div className="min-w-0 flex-1 space-y-2 text-sm break-keep">
        <p>
          웹캠을 켜면 답하는 동안 시선, 고개, 표정, 자세를 재서 면접이 끝난 뒤 알려 드려요. 영상은 이 브라우저 안에서만 분석하고
          저장하거나 보내지 않아요. 서버에는 숫자만 보내요.
        </p>
        <Button size="sm" variant={state === "on" ? "outline" : "default"} onClick={onToggle} disabled={state === "loading"}>
          {state === "on" ? "웹캠 끄기" : state === "loading" ? "웹캠 준비 중…" : "웹캠 켜기"}
        </Button>
        {error && (
          <p role="alert" className="text-urgent">
            {error}
          </p>
        )}
      </div>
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
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState<InterviewRequest["action"] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cam, setCam] = useState<"off" | "loading" | "on">("off");
  const [camError, setCamError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const tracker = useRef<MannerTracker | null>(null);
  const answerStart = useRef(0);
  const speech = useSpeech(
    useCallback((text: string) => setAnswer((a) => `${a.trimEnd()}${a.trim() ? " " : ""}${text}`.slice(0, 3000)), []),
  );

  const last = interview?.turns[interview.turns.length - 1];
  const waitingForMe = !!interview && !interview.report && last?.answer === null;
  const questionKey = waitingForMe ? interview.turns.length : 0;

  const stopCamera = useCallback(() => {
    tracker.current?.stop();
    tracker.current = null;
    setCam("off");
  }, []);

  // 새 질문이 나오면 그 답변의 측정을 새로 시작한다
  useEffect(() => {
    if (!questionKey) return;
    tracker.current?.reset();
    speech.reset();
    answerStart.current = performance.now();
  }, [questionKey, speech.reset]); // eslint-disable-line react-hooks/exhaustive-deps

  // 화면을 떠나면 카메라를 끈다 (마이크는 useSpeech가 끈다)
  useEffect(() => () => tracker.current?.stop(), []);

  const toggleCamera = async () => {
    if (tracker.current) return stopCamera();
    if (!videoRef.current) return;
    setCam("loading");
    setCamError(null);
    try {
      tracker.current = await MannerTracker.start(videoRef.current);
      setCam("on");
    } catch (e) {
      setCam("off");
      setCamError(
        e instanceof DOMException && e.name === "NotAllowedError"
          ? "카메라 권한이 없어요. 주소창의 권한 설정에서 카메라를 허용해 주세요."
          : "웹캠을 켜지 못했어요. 다른 앱이 카메라를 쓰고 있지 않은지 확인해 주세요. 웹캠 없이도 면접은 할 수 있어요.",
      );
    }
  };

  /** 이번 답변 동안 잰 값. 웹캠도 음성도 안 썼으면 null. */
  const signals = (): AnswerSignals | null => {
    const camera = tracker.current?.summary() ?? null;
    const voice = speech.stats();
    if (!camera && !voice) return null;
    return {
      seconds: Math.min(3600, Math.round((performance.now() - answerStart.current) / 100) / 10),
      face: null,
      gaze: null,
      head_tilt: null,
      head_motion: null,
      smile: null,
      stiff: null,
      shoulder_tilt: null,
      slouch: null,
      ...camera,
      chars_per_min: voice?.chars_per_min ?? null,
      fillers: voice?.fillers ?? null,
    };
  };

  const run = async (action: InterviewRequest["action"]) => {
    setBusy(action);
    setError(null);
    if (action === "answer") speech.stop();
    try {
      const body: InterviewRequest =
        action === "answer" ? { action, answer, signals: signals() } : { action, answer: "" };
      const next = await request<Interview>("POST", `/api/saved/${encodeURIComponent(postingId)}/interview`, body);
      if (next.report) {
        // 면접이 끝나면 카메라와 마이크를 끈다
        stopCamera();
        speech.stop();
      }
      onChange(next);
      setAnswer("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "알 수 없는 오류가 났어요.");
    } finally {
      setBusy(null);
    }
  };

  const status = (
    <>
      <p role="status" className="text-sm text-muted-foreground empty:sr-only">
        {busy === "start" && "공고와 내 이력서, 자소서를 읽고 질문을 준비하고 있어요."}
        {busy === "answer" && (interview?.remaining ? "답변을 듣고 있어요." : "답변을 듣고 있어요. 마지막 답변이면 평가까지 10초쯤 걸려요.")}
        {busy === "finish" && "면접을 평가하고 있어요. 10초쯤 걸려요."}
      </p>
      {error && (
        <p role="alert" className="text-sm text-urgent">
          {error}
        </p>
      )}
    </>
  );

  if (!interview)
    return (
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
          웹캠을 켜면 시선과 자세, 말로 답하면 말 속도와 군말도 알려 드려요.
        </p>
        <Button onClick={() => run("start")} disabled={!!busy}>
          면접 시작
        </Button>
        {status}
      </div>
    );

  const answered = interview.turns.some((t) => t.answer);
  return (
    <div className="space-y-4">
      {interview.report && <Report report={interview.report} />}
      {!interview.report && <CameraPanel state={cam} error={camError} videoRef={videoRef} onToggle={() => void toggleCamera()} />}
      <div className="panel space-y-8 p-5 sm:p-8">
      <ol className="space-y-8">
        {interview.turns.map((t, i) => (
          <Turn key={i} turn={t} number={i + 1} />
        ))}
      </ol>
      {waitingForMe && (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void run("answer");
          }}
        >
          <Textarea
            aria-label="내 답변"
            required
            maxLength={3000}
            value={answer}
            disabled={!!busy}
            onChange={(e) => setAnswer(e.target.value)}
            placeholder={speech.supported ? "‘말로 답하기’를 누르고 말하거나, 글로 답해 보세요." : "면접에서 말하듯이 답해 보세요."}
            className="min-h-32"
          />
          {speech.interim && <p className="text-sm text-muted-foreground">{speech.interim}</p>}
          {speech.error && (
            <p role="alert" className="text-sm text-urgent">
              {speech.error}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {speech.supported && (
              <Button
                type="button"
                variant={speech.listening ? "outline" : "secondary"}
                onClick={speech.listening ? speech.stop : speech.start}
                disabled={!!busy}
                aria-pressed={speech.listening}
              >
                {speech.listening ? "말 멈추기" : "말로 답하기"}
              </Button>
            )}
            <Button type="submit" disabled={!!busy || !answer.trim()}>
              답변하기
            </Button>
            {answered && (
              <Button variant="ghost" onClick={() => run("finish")} disabled={!!busy}>
                여기서 끝내고 평가받기
              </Button>
            )}
            <span className="ml-auto text-sm text-muted-foreground tabular-nums">
              {interview.remaining > 0 ? `남은 질문 ${interview.remaining}개` : "마지막 질문"}
            </span>
          </div>
        </form>
      )}
      {!interview.report && !waitingForMe && (
        // 마지막 답은 저장됐지만 평가가 실패한 경우
        <Button onClick={() => run("finish")} disabled={!!busy}>
          평가받기
        </Button>
      )}
      {interview.report && (
        <Button variant="outline" onClick={() => run("start")} disabled={!!busy}>
          새 질문으로 다시 하기
        </Button>
      )}
      {status}
      </div>
    </div>
  );
}
