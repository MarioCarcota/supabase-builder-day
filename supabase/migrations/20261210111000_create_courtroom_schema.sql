-- Phase 1: AI Slop Courtroom database schema

create extension if not exists pg_trgm with schema extensions;

create table public.cases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid default auth.uid() references auth.users(id) on delete set null,
  defendant_name text not null default 'Anonymous Coder',
  category text not null check (category in ('code', 'design', 'text')),
  source_url text,
  evidence_text text,
  evidence_image_url text,
  charges jsonb not null default '[]'::jsonb,
  verdict text check (verdict in ('GUILTY', 'CASE DISMISSED')),
  sentence text,
  fine_usd int not null default 0 check (fine_usd >= 0),
  one_liner text,
  created_at timestamptz not null default now()
);

alter table public.cases enable row level security;

create policy "Public read access to cases"
  on public.cases
  for select
  to anon, authenticated
  using (true);

create policy "Authenticated users can insert own cases"
  on public.cases
  for insert
  to authenticated
  with check (user_id is null or user_id = auth.uid());

create table public.judge_notes (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.cases(id) on delete cascade,
  severity_score int,
  internal_note text,
  created_at timestamptz not null default now()
);

alter table public.judge_notes enable row level security;
-- No policies on judge_notes: only the Edge Function using service_role can read or write it.

create index cases_charges_trgm_idx
  on public.cases
  using gin ((charges::text) extensions.gin_trgm_ops);

create index cases_hall_of_shame_idx
  on public.cases (fine_usd desc, created_at desc);

create index cases_user_id_idx
  on public.cases (user_id);

create index cases_category_idx
  on public.cases (category);

create index judge_notes_case_id_idx
  on public.judge_notes (case_id);

alter publication supabase_realtime add table public.cases;

create or replace function public.find_precedent_case(
  p_category text,
  p_charges_text text,
  p_exclude_case_id uuid default null
)
returns table (
  id uuid,
  defendant_name text,
  charges jsonb,
  similarity_score real
)
language sql
stable
security invoker
set search_path = public, extensions
as $$
  select
    c.id,
    c.defendant_name,
    c.charges,
    similarity(c.charges::text, p_charges_text) as similarity_score
  from public.cases c
  where c.category = p_category
    and (p_exclude_case_id is null or c.id <> p_exclude_case_id)
    and c.charges::text % p_charges_text
  order by similarity(c.charges::text, p_charges_text) desc
  limit 1;
$$;
