import type { Page } from "@playwright/test";

const user = { id: "00000000-0000-4000-8000-00000000000a", aud: "authenticated", email: "me@example.com", app_metadata: {}, user_metadata: {}, created_at: "2026-12-23T00:00:00Z" };
export const SESSION = { access_token: "e2e-token", refresh_token: "e2e-refresh", token_type: "bearer", expires_in: 3600, user };

/** 로그인한 상태로 시작한다. 키 이름은 playwright.config.ts의 NEXT_PUBLIC_SUPABASE_URL에서 정해진다 */
export async function signIn(page: Page, token = SESSION.access_token) {
  await page.addInitScript((session) => {
    const expires_at = Math.floor(Date.now() / 1000) + 3600;
    localStorage.setItem("sb-e2e-auth-token", JSON.stringify({ ...session, expires_at }));
  }, { ...SESSION, access_token: token });
}
