import type { Page } from "@playwright/test";

type Pose = "good" | "gaze" | "hands" | "tremble";

// 가짜 MediaPipe 결과: 테스트 카메라에는 사람이 없어서, window.__pose에 넣은 모습을 알아본 것처럼 돌려준다. 녹화와 재생은 진짜다
export const fakeManner = () => {
  const w = window as unknown as { __pose: string };
  w.__pose = "good";
  const detect = (_: unknown, now: number) => {
    const yaw = w.__pose === "gaze" ? 0.6 : 0; // 라디안
    const matrix = [Math.cos(yaw), 0, -Math.sin(yaw), 0, 0, 1, 0, 0, Math.sin(yaw), 0, Math.cos(yaw), 0, 0, 0, 0, 1];
    const reach = { hands: 0.15, tremble: 0.01 }[w.__pose] ?? 0; // 어깨너비는 0.3이다
    const landmarks = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.3, z: 0, visibility: 1 }));
    landmarks[11] = { x: 0.35, y: 0.6, z: 0, visibility: 1 };
    landmarks[12] = { x: 0.65, y: 0.6, z: 0, visibility: 1 };
    landmarks[15] = { x: 0.35 + reach * Math.sin(now / 150), y: 0.8, z: 0, visibility: 1 };
    landmarks[16] = { x: 0.65, y: 0.8, z: 0, visibility: 1 };
    return { faceLandmarks: [landmarks], facialTransformationMatrixes: [{ data: matrix }], faceBlendshapes: [], landmarks: [landmarks] };
  };
  // MediaPipe가 자기 클래스에 detectForVideo를 붙이는 순간 가짜로 바꾼다
  Object.defineProperty(Object.prototype, "detectForVideo", {
    configurable: true,
    set() {
      Object.defineProperty(this, "detectForVideo", { value: detect });
    },
  });
};

export const setManner = (page: Page, pose: Pose) => page.evaluate((p) => ((window as unknown as { __pose: string }).__pose = p), pose);
