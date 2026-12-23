import { defineConfig, devices } from "@playwright/test";

// 백엔드는 DEMO_MODE=replay + fixtures/e2e_cache 로 띄워서 API 키/네트워크 없이 전체 흐름을 검증한다
const python = process.platform === "win32" ? ".venv\\Scripts\\python" : ".venv/bin/python";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false, // 백엔드 세션 상태를 공유하므로 순차 실행
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  use: {
    baseURL: "http://localhost:3000",
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        // 면접 웹캠 테스트용 가짜 카메라(테스트 화면). 권한은 그 테스트에서만 준다
        launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
      },
    },
  ],
  webServer: [
    {
      name: "Backend",
      command: `${python} -m uvicorn tests.e2e_app:app --port 8000`,
      cwd: "../backend",
      url: "http://localhost:8000/health",
      env: {
        DEMO_MODE: "replay",
        DEMO_CACHE_DIR: "../fixtures/e2e_cache",
        CORS_ORIGINS: "http://localhost:3000",
        SUPABASE_URL: "", // backend/.env에 값이 있어도 실제 DB에 쓰지 않고 메모리에 저장한다
        SUPABASE_SECRET_KEY: "",
      },
      reuseExistingServer: false, // 실수로 다른 모드의 서버를 재사용하지 않게
      timeout: 60_000,
    },
    {
      name: "Frontend",
      command: "npm run dev",
      url: "http://localhost:3000",
      env: { NEXT_PUBLIC_API_URL: "http://localhost:8000", NEXT_PUBLIC_GOOGLE_CLIENT_ID: "e2e-client", NEXT_PUBLIC_SUPABASE_URL: "https://e2e.supabase.co", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "e2e-key" },
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
