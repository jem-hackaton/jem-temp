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

-- 공고별 자소서, 면접 기록
create table if not exists public.documents (
  user_id uuid not null,
  posting_id text not null,
  data jsonb not null,
  primary key (user_id, posting_id)
);

-- 수집한 공고와 웹 검색으로 찾은 상세 내용. 모든 사용자가 함께 쓴다 (ADR 0029)
create table if not exists public.postings (
  id text primary key,
  data jsonb not null
);

-- 크루와 크루원. user_id가 기본 키라 한 사람은 크루 하나에만 속한다 (ADR 0036)
create table if not exists public.crews (
  id uuid primary key,
  code text not null unique,
  data jsonb not null
);

create table if not exists public.crew_members (
  user_id uuid primary key,
  crew_id uuid not null references public.crews (id) on delete cascade,
  data jsonb not null
);
create index if not exists crew_members_crew_id on public.crew_members (crew_id);

-- LLM 호출별 토큰 수. 보낸 글과 사용자 정보는 남기지 않는다 (ADR 0042)
create table if not exists public.llm_usage (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  name text not null,
  model text not null,
  input_tokens integer not null,
  cached_tokens integer not null,
  cache_write_tokens integer not null,
  output_tokens integer not null,
  reasoning_tokens integer not null,
  searches integer not null
);
create index if not exists llm_usage_at on public.llm_usage (at);

-- 정책 없이 RLS만 켜서 브라우저(publishable key)의 직접 접근을 막는다. 백엔드 secret key만 읽고 쓴다.
alter table public.specs enable row level security;
alter table public.saved_postings enable row level security;
alter table public.plans enable row level security;
alter table public.documents enable row level security;
alter table public.postings enable row level security;
alter table public.crews enable row level security;
alter table public.crew_members enable row level security;
grant select, insert, update, delete on public.specs, public.saved_postings, public.plans, public.documents, public.postings, public.crews, public.crew_members to service_role;
alter table public.llm_usage enable row level security;
grant select, insert on public.llm_usage to service_role;

-- 포트폴리오 PDF. 비공개 버킷이고 정책이 없어 브라우저는 직접 열 수 없다. 백엔드 secret key만 읽고 쓴다.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('portfolios', 'portfolios', false, 10485760, array['application/pdf'])
on conflict (id) do nothing;
