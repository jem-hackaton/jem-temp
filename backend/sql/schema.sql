-- Supabase SQL Editor에서 한 번 실행한다. 여러 번 실행해도 안전하다.
create table if not exists public.specs (
  user_id uuid primary key,
  data jsonb not null
);

create table if not exists public.saved_postings (
  user_id uuid not null,
  posting_id text not null,
  data jsonb not null,
  primary key (user_id, posting_id)
);

create table if not exists public.plans (
  user_id uuid primary key,
  data jsonb not null
);

-- 공고별 이력서, 자소서, 면접 기록
create table if not exists public.documents (
  user_id uuid not null,
  posting_id text not null,
  data jsonb not null,
  primary key (user_id, posting_id)
);

-- 정책 없이 RLS만 켜서 브라우저(publishable key)의 직접 접근을 막는다. 백엔드 secret key만 읽고 쓴다.
alter table public.specs enable row level security;
alter table public.saved_postings enable row level security;
alter table public.plans enable row level security;
alter table public.documents enable row level security;
grant select, insert, update, delete on public.specs, public.saved_postings, public.plans, public.documents to service_role;
