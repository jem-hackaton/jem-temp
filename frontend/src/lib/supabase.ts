import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/** 설정이 없으면 로그인만 안 되고 공고 목록은 보인다 */
export const hasSupabase = !!(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);

let client: SupabaseClient | null = null;

/** 브라우저용 Supabase 클라이언트 (publishable key). 처음 쓸 때 만든다. 테이블마다 RLS를 켜 둘 것 */
export function getSupabase(): SupabaseClient {
  if (client) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY 가 설정되지 않았습니다 (frontend/.env.local).");
  }
  client = createClient(url, key, { auth: { flowType: "pkce" } }); // 로그인 토큰이 주소에 드러나지 않게
  return client;
}
