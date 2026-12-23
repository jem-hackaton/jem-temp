// MediaPipe 실행 파일(wasm)을 public/mediapipe/wasm으로 복사한다.
// 외부 CDN 없이 우리 사이트에서 불러오려는 것이다. 버전이 패키지와 늘 같도록 커밋하지 않고 설치할 때마다 복사한다.
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const from = join(root, "node_modules", "@mediapipe", "tasks-vision", "wasm");
const to = join(root, "public", "mediapipe", "wasm");
mkdirSync(to, { recursive: true });
for (const name of ["vision_wasm_internal.js", "vision_wasm_internal.wasm"]) copyFileSync(join(from, name), join(to, name));
