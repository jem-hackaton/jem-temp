"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ScoreMark } from "@/components/score-mark";
import { Button } from "@/components/ui/button";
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
  ["질문 4개에 답해요", "AI 면접관이 이 공고와 내 스펙, 여기서 쓴 자소서를 읽고 물어봐요. 답이 모호하면 꼬리 질문이 이어져요."],
  ["화상 면접처럼 말로 답해요", "카메라를 보고 '답변 시작하기'를 누른 뒤 말하고, 다 말하면 '답변 끝내기'를 눌러요."],
  ["답변마다 평가받아요", "끝나면 점수와 모범 답안, 시선과 자세, 말 속도와 군말을 알려 드려요."],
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

/** 끝난 면접의 결과: 총평과 답변별 피드백 */
export function InterviewResult({ interview, children }: { interview: Interview; children?: ReactNode }) {
  if (!interview.report) return null;
  return (
    <>
      <Report report={interview.report} />
      <div className="panel space-y-8 p-5 sm:p-8">
        <ol className="space-y-8">
          {interview.turns.map((t, i) => (
            <Turn key={i} turn={t} number={i + 1} />
          ))}
        </ol>
        {children}
      </div>
    </>
  );
}

type Devices = "off" | "loading" | "on";

function deviceError(e: unknown): string {
  const name = e instanceof DOMException ? e.name : "";
  if (name === "NotAllowedError") return "카메라와 마이크를 허용해야 면접을 할 수 있어요. 주소창 왼쪽의 권한 설정에서 둘 다 허용해 주세요.";
  if (name === "NotFoundError") return "카메라나 마이크를 찾지 못했어요. 연결한 뒤 다시 눌러 주세요.";
  if (name === "NotReadableError") return "다른 앱이 카메라나 마이크를 쓰고 있어요. 그 앱을 닫고 다시 눌러 주세요.";
  return "카메라를 켜지 못했어요. 새로 고친 뒤 다시 눌러 주세요.";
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
  const [answering, setAnswering] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const tracker = useRef<MannerTracker | null>(null);
  const answerStart = useRef(0);
  const speech = useSpeech();

  const last = interview?.turns[interview.turns.length - 1];
  const inProgress = !!interview && !interview.report;
  const waitingForMe = inProgress && last?.answer === null;
  const answered = !!interview?.turns.some((t) => t.answer);

  const stopDevices = useCallback(() => {
    tracker.current?.stop();
    tracker.current = null;
    setDevices("off");
  }, []);

  // 화면을 떠나면 카메라를 끈다 (마이크는 useSpeech가 끈다)
  useEffect(() => () => tracker.current?.stop(), []);

  // 답변 중 경과 시간
  useEffect(() => {
    if (!answering) return;
    const timer = setInterval(() => setElapsed(Math.floor((performance.now() - answerStart.current) / 1000)), 500);
    return () => clearInterval(timer);
  }, [answering]);

  /** 카메라와 마이크를 켜고 분석 모델을 불러온다. 하나라도 안 되면 면접을 시작하지 않는다. */
  const prepare = async (): Promise<boolean> => {
    if (tracker.current) return true;
    setError(null);
    if (!speech.supported) {
      setError("이 브라우저는 음성 답변을 지원하지 않아요. Chrome으로 열어 주세요.");
      return false;
    }
    if (!videoRef.current) return false;
    setBusy("prepare");
    setDevices("loading");
    try {
      // 마이크 권한을 미리 받아 둔다. 녹음은 음성 인식이 따로 한다
      (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach((t) => t.stop());
      tracker.current = await MannerTracker.start(videoRef.current);
      setDevices("on");
      return true;
    } catch (e) {
      setDevices("off");
      setError(deviceError(e));
      return false;
    } finally {
      setBusy(null);
    }
  };

  const run = async (action: InterviewRequest["action"], body?: Partial<InterviewRequest>) => {
    setBusy(action);
    setError(null);
    try {
      const next = await request<Interview>("POST", `/api/saved/${encodeURIComponent(postingId)}/interview`, {
        action,
        answer: "",
        ...body,
      } satisfies InterviewRequest);
      if (next.report) {
        // 면접이 끝나면 카메라와 마이크를 끈다
        speech.cancel();
        stopDevices();
      }
      onChange(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : "알 수 없는 오류가 났어요.");
    } finally {
      setBusy(null);
    }
  };

  const begin = async () => {
    if (await prepare()) await run("start");
  };

  const startAnswer = () => {
    setError(null);
    tracker.current?.reset();
    answerStart.current = performance.now();
    setElapsed(0);
    speech.start();
    setAnswering(true);
  };

  const finishAnswer = async () => {
    setAnswering(false);
    setBusy("hearing");
    const spoken = await speech.finish();
    const seconds = Math.min(3600, Math.round((performance.now() - answerStart.current) / 100) / 10);
    const camera = tracker.current?.summary() ?? null;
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
    await run("answer", { answer: spoken.text.slice(0, 3000), signals });
  };

  const status = (
    <>
      <p role="status" className="text-sm text-muted-foreground empty:sr-only">
        {busy === "prepare" && "카메라와 마이크를 켜고 있어요. 처음에는 몇 초 걸려요."}
        {busy === "start" && "공고와 내 스펙, 자소서를 읽고 질문을 준비하고 있어요."}
        {busy === "hearing" && "마지막 말까지 받아 적고 있어요."}
        {busy === "answer" && (interview?.remaining ? "답변을 듣고 있어요." : "답변을 듣고 있어요. 마지막 답변이면 평가까지 10초쯤 걸려요.")}
        {busy === "finish" && "면접을 평가하고 있어요. 10초쯤 걸려요."}
      </p>
      {(error || speech.error) && (
        <p role="alert" className="text-sm break-keep text-urgent">
          {error ?? speech.error}
        </p>
      )}
    </>
  );

  // 면접장: 가운데 내 모습, 그 위에 지금 질문. 비디오는 카메라를 켜기 전에도 있어야 하므로 늘 그리고 숨긴다
  const live = devices !== "off" && !interview?.report;
  const number = interview?.turns.length ?? 0;
  const room = (
    <section aria-label="면접장" hidden={!live} className="panel space-y-5 p-5 sm:p-8">
      <div className="min-h-24 text-center">
        {waitingForMe && last && (
          <>
            <p className="text-sm text-muted-foreground">
              질문 {number} · {last.kind}
              {interview.remaining > 0 ? ` · 남은 질문 ${interview.remaining}개` : " · 마지막 질문"}
            </p>
            <h2 className="mt-2 text-xl leading-snug font-semibold break-keep sm:text-2xl">{last.question}</h2>
          </>
        )}
      </div>
      <div className="relative mx-auto max-w-3xl overflow-hidden rounded-2xl bg-secondary">
        {/* 거울처럼 보이게 좌우만 뒤집는다. 분석은 원본 영상으로 한다 */}
        <video ref={videoRef} muted playsInline aria-label="내 모습" className="aspect-[4/3] w-full -scale-x-100 object-cover" />
        {answering && (
          <p className="absolute top-4 left-4 flex items-center gap-2 rounded-full bg-background/85 px-3 py-1 text-sm font-medium tabular-nums">
            <span aria-hidden className="size-2.5 animate-pulse rounded-full bg-urgent" />
            답변 중 {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}
          </p>
        )}
      </div>
      {devices === "on" && inProgress && (
        <div className="flex flex-wrap items-center justify-center gap-2">
          {waitingForMe &&
            (answering ? (
              <Button size="lg" onClick={() => void finishAnswer()}>
                답변 끝내기
              </Button>
            ) : (
              <Button size="lg" onClick={startAnswer} disabled={!!busy}>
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
    </section>
  );

  return (
    <div className="space-y-4">
      {!interview && (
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
            카메라와 마이크가 필요해요. 영상은 이 브라우저 안에서만 분석하고 저장하지 않아요. 말은 Chrome 음성 인식으로 글자로
            바꿔요.
          </p>
          <Button onClick={() => void begin()} disabled={!!busy}>
            면접 시작
          </Button>
        </div>
      )}
      {inProgress && devices === "off" && (
        <div className="panel space-y-4 p-5 sm:p-8">
          <p className="break-keep">진행 중인 면접이 있어요. 카메라와 마이크를 켜고 이어서 답해 주세요.</p>
          <Button onClick={() => void prepare()} disabled={!!busy}>
            면접 이어하기
          </Button>
        </div>
      )}
      {interview?.report && (
        <InterviewResult interview={interview}>
          <Button variant="outline" onClick={() => void begin()} disabled={!!busy}>
            새 질문으로 다시 하기
          </Button>
        </InterviewResult>
      )}
      {room}
      {status}
    </div>
  );
}
