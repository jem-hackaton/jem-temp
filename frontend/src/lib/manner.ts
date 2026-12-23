// 면접 태도 측정: 웹캠 영상을 MediaPipe로 브라우저 안에서 분석해 답변마다 숫자로 요약한다.
// 영상은 서버로 보내지 않는다. 답변은 흐트러진 순간을 보여 주려고 화면을 떠날 때까지만 녹화해 둔다(clips.ts). 기준값(정면, 바른 자세)은 웹캠을 켠 직후 몇 초로 잡는다.
import type { FaceLandmarker, FaceLandmarkerResult, PoseLandmarker } from "@mediapipe/tasks-vision";
import { AnswerRecorder, MomentFinder, pickClips } from "@/lib/clips";
import type { AnswerRecording } from "@/lib/clips";
import type { AnswerSignals } from "@/lib/types";

export type CameraSignals = Omit<AnswerSignals, "seconds" | "chars_per_min" | "fillers">;

const TICK_MS = 100; // 초당 약 10번 분석한다. 포즈는 그 절반
const BASELINE_FRAMES = 15;

// 판정 기준은 가정이다. 시연 전에 직접 앉아 보고 조정한다.
const FRONT_DEG = 15; // 기준보다 고개를 이만큼 넘게 돌리면 정면이 아니다
const EYE_AWAY = 0.55; // 눈동자가 옆이나 위로 간 정도
const EYE_DOWN = 0.65;
const SMILE = 0.4;
const STIFF = 0.35;
const SLOUCH = 0.85; // 목 길이가 기준의 85% 아래로 줄면 구부정하다
const SHOULDER_DEG = 12; // 어깨가 이만큼 넘게 기울면 자세가 무너졌다고 본다
const HAND_WINDOW = 1; // 최근 1초 동안
const HAND_RANGE = 0.5; // 손목이 어깨너비의 절반 넘게 움직이면 큰 손동작이다. 떨림은 이보다 훨씬 작다

const deg = (r: number) => (r * 180) / Math.PI;
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const std = (xs: number[]) => {
  if (xs.length < 2) return 0;
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length);
};
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const clamp = (x: number, hi: number) => Math.min(Math.max(x, 0), hi);
const r3 = (x: number) => Math.round(x * 1000) / 1000;

type Acc = {
  frames: number;
  face: number;
  gaze: number;
  roll: number[];
  yaw: number[];
  pitch: number[];
  smile: number;
  stiff: number;
  pose: number;
  shoulder: number[];
  slouch: number;
};
const emptyAcc = (): Acc => ({ frames: 0, face: 0, gaze: 0, roll: [], yaw: [], pitch: [], smile: 0, stiff: 0, pose: 0, shoulder: [], slouch: 0 });

/** 얼굴 변환 행렬에서 고개 방향(도). 크기 성분을 나눠 없앤다. */
function headAngles(data: number[]) {
  const at = (r: number, c: number) => data[c * 4 + r];
  const s = Math.hypot(at(0, 0), at(1, 0), at(2, 0)) || 1;
  return {
    yaw: deg(Math.asin(Math.max(-1, Math.min(1, -at(2, 0) / s)))),
    pitch: deg(Math.atan2(at(2, 1), at(2, 2))),
    roll: deg(Math.atan2(at(1, 0), at(0, 0))),
  };
}

export class MannerTracker {
  private acc = emptyAcc();
  private faceBase: { yaw: number[]; pitch: number[] } = { yaw: [], pitch: [] };
  private neckBase: number[] = [];
  private raf = 0;
  private last = 0;
  private tick = 0;
  private lastVideoTime = -1;
  private recorder: AnswerRecorder | null = null; // 답하는 동안에만 있다
  private moments = new MomentFinder();
  private wrists: { t: number; x: number; y: number }[][] = [[], []];

  private constructor(
    private video: HTMLVideoElement,
    private stream: MediaStream,
    private face: FaceLandmarker,
    private pose: PoseLandmarker,
  ) {}

  /** 카메라를 켜고 모델을 불러온다. 권한이 없거나 모델을 못 불러오면 에러를 던진다. */
  static async start(video: HTMLVideoElement): Promise<MannerTracker> {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 }, audio: false });
    try {
      const { FilesetResolver, FaceLandmarker, PoseLandmarker } = await import("@mediapipe/tasks-vision");
      const vision = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
      const make = async (delegate: "GPU" | "CPU") =>
        Promise.all([
          FaceLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: "/mediapipe/face_landmarker.task", delegate },
            runningMode: "VIDEO",
            numFaces: 1,
            outputFaceBlendshapes: true,
            outputFacialTransformationMatrixes: true,
          }),
          PoseLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: "/mediapipe/pose_landmarker_lite.task", delegate },
            runningMode: "VIDEO",
            numPoses: 1,
          }),
        ]);
      const [face, pose] = await make("GPU").catch(() => make("CPU"));
      video.srcObject = stream;
      await video.play();
      const tracker = new MannerTracker(video, stream, face, pose);
      tracker.loop();
      return tracker;
    } catch (e) {
      stream.getTracks().forEach((t) => t.stop());
      throw e;
    }
  }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    if (now - this.last < TICK_MS || this.video.readyState < 2 || this.video.currentTime === this.lastVideoTime) return;
    this.last = now;
    this.lastVideoTime = this.video.currentTime;
    this.acc.frames++;
    this.readFace(this.face.detectForVideo(this.video, now), now);
    if (this.tick++ % 2 === 0) this.readPose(now);
  };

  private readFace(result: FaceLandmarkerResult, now: number) {
    const matrix = result.facialTransformationMatrixes?.[0];
    if (!result.faceLandmarks.length || !matrix) return;
    const a = this.acc;
    a.face++;
    const { yaw, pitch, roll } = headAngles(matrix.data);
    if (this.faceBase.yaw.length < BASELINE_FRAMES) {
      this.faceBase.yaw.push(yaw);
      this.faceBase.pitch.push(pitch);
    }
    const dy = yaw - median(this.faceBase.yaw);
    const dp = pitch - median(this.faceBase.pitch);
    a.yaw.push(dy);
    a.pitch.push(dp);
    a.roll.push(Math.abs(roll));

    const b = Object.fromEntries((result.faceBlendshapes[0]?.categories ?? []).map((c) => [c.categoryName, c.score]));
    const pair = (name: string) => ((b[`${name}Left`] ?? 0) + (b[`${name}Right`] ?? 0)) / 2;
    const eyesAway = Math.max(b.eyeLookOutLeft ?? 0, b.eyeLookOutRight ?? 0, b.eyeLookInLeft ?? 0, b.eyeLookInRight ?? 0, pair("eyeLookUp"));
    const front = Math.abs(dy) < FRONT_DEG && Math.abs(dp) < FRONT_DEG && eyesAway < EYE_AWAY && pair("eyeLookDown") < EYE_DOWN;
    if (front) a.gaze++;
    if (this.recorder) this.moments.feed("gaze", !front, this.recorder.time(now));
    if (pair("mouthSmile") > SMILE) a.smile++;
    if (pair("browDown") > STIFF || pair("mouthPress") > STIFF) a.stiff++;
  }

  private readPose(now: number) {
    const lm = this.pose.detectForVideo(this.video, now).landmarks[0];
    if (!lm) return;
    const [nose, left, right] = [lm[0], lm[11], lm[12]];
    if ((left.visibility ?? 0) < 0.6 || (right.visibility ?? 0) < 0.6) return;
    const w = this.video.videoWidth || 640;
    const h = this.video.videoHeight || 480;
    const dx = (right.x - left.x) * w;
    const dy = (right.y - left.y) * h;
    const width = Math.hypot(dx, dy);
    if (width < 1) return;
    const a = this.acc;
    a.pose++;
    const tilt = deg(Math.atan2(Math.abs(dy), Math.abs(dx)));
    a.shoulder.push(tilt);
    const neck = (((left.y + right.y) / 2 - nose.y) * h) / width;
    let slouching = false;
    if (this.neckBase.length < BASELINE_FRAMES) this.neckBase.push(neck);
    else slouching = neck < median(this.neckBase) * SLOUCH;
    if (slouching) a.slouch++;
    if (!this.recorder) return;
    const t = this.recorder.time(now);
    this.moments.feed("posture", slouching || tilt > SHOULDER_DEG, t);
    // 몸이 함께 움직인 것은 빼려고 어깨 가운데를 기준으로 잰다
    const moving = [lm[15], lm[16]].map((wrist, i) => {
      const seen = this.wrists[i].filter((p) => t - p.t <= HAND_WINDOW);
      if ((wrist.visibility ?? 0) >= 0.6 && wrist.x >= 0 && wrist.x <= 1 && wrist.y >= 0 && wrist.y <= 1)
        seen.push({ t, x: ((wrist.x - (left.x + right.x) / 2) * w) / width, y: ((wrist.y - (left.y + right.y) / 2) * h) / width });
      this.wrists[i] = seen;
      if (seen.length < 3) return false;
      const range = (vs: number[]) => Math.max(...vs) - Math.min(...vs);
      return Math.hypot(range(seen.map((p) => p.x)), range(seen.map((p) => p.y))) > HAND_RANGE;
    });
    this.moments.feed("hands", moving.some(Boolean), t);
  }

  /** 답변을 시작할 때 부른다. 기준값은 유지하고 녹화를 새로 시작한다. */
  reset() {
    this.acc = emptyAcc();
    this.moments = new MomentFinder();
    this.wrists = [[], []];
    void this.recorder?.stop();
    this.recorder = new AnswerRecorder(this.stream);
  }

  /** 녹화를 끝내고 흐트러진 순간을 고른다. 녹화하지 못했으면 null. */
  async endRecording(): Promise<AnswerRecording | null> {
    const recorder = this.recorder;
    this.recorder = null;
    if (!recorder) return null;
    const ranges = pickClips(this.moments.end(), recorder.time());
    const blob = await recorder.stop();
    return blob && { blob, ranges };
  }

  /** 지난 reset 이후의 요약. 분석한 장면이 없으면 null. */
  summary(): CameraSignals | null {
    const a = this.acc;
    if (!a.frames) return null;
    const seen = a.face > 0;
    return {
      face: r3(a.face / a.frames),
      gaze: seen ? r3(a.gaze / a.face) : null,
      head_tilt: seen ? Math.round(clamp(mean(a.roll), 90) * 10) / 10 : null,
      head_motion: seen ? Math.round(clamp(Math.hypot(std(a.yaw), std(a.pitch)), 90) * 10) / 10 : null,
      smile: seen ? r3(a.smile / a.face) : null,
      stiff: seen ? r3(a.stiff / a.face) : null,
      shoulder_tilt: a.pose ? Math.round(clamp(mean(a.shoulder), 90) * 10) / 10 : null,
      slouch: a.pose ? r3(a.slouch / a.pose) : null,
    };
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.stream.getTracks().forEach((t) => t.stop());
    this.video.srcObject = null;
    this.face.close();
    this.pose.close();
  }
}
