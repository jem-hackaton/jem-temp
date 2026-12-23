import { createClient } from "@supabase/supabase-js";

// 브라우저용 (publishable key). 테이블마다 RLS를 켜 둘 것
export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
);
