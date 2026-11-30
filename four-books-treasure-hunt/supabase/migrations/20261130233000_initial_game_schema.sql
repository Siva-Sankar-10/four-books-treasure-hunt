create extension if not exists pgcrypto with schema extensions;

create table if not exists public.hunt_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.hunt_stages (
  stage_no integer primary key check (stage_no between 1 and 3),
  book_title text not null,
  riddle text not null default '',
  hint text not null default '',
  secret_code text,
  duration_seconds integer not null default 10800 check (duration_seconds = 10800),
  hint_after_seconds integer not null default 5400 check (hint_after_seconds = 5400),
  updated_at timestamptz not null default now(),
  check (
    (stage_no in (1,2) and secret_code is not null)
    or (stage_no = 3 and secret_code is null)
  )
);

create table if not exists public.hunt_qr_tokens (
  id uuid primary key default gen_random_uuid(),
  stage_no integer not null references public.hunt_stages(stage_no),
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  first_scanned_at timestamptz,
  revoked_at timestamptz
);

create table if not exists public.hunt_stage_progress (
  stage_no integer primary key references public.hunt_stages(stage_no),
  qr_token_id uuid not null unique references public.hunt_qr_tokens(id),
  started_at timestamptz not null,
  deadline_at timestamptz not null,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.hunt_game_state (
  singleton boolean primary key default true check (singleton),
  overall_started_at timestamptz,
  overall_deadline_at timestamptz,
  updated_at timestamptz not null default now()
);

insert into public.hunt_game_state(singleton)
values (true)
on conflict (singleton) do nothing;

insert into public.hunt_stages(stage_no, book_title, secret_code)
values
  (1, 'Twisted Love', 'Always Late and Silent'),
  (2, 'Twisted Games', 'Let''s Dance Together'),
  (3, 'Twisted Lies', null)
on conflict (stage_no) do nothing;

alter table public.hunt_admins enable row level security;
alter table public.hunt_stages enable row level security;
alter table public.hunt_qr_tokens enable row level security;
alter table public.hunt_stage_progress enable row level security;
alter table public.hunt_game_state enable row level security;

revoke all on public.hunt_admins from anon, authenticated;
revoke all on public.hunt_stages from anon, authenticated;
revoke all on public.hunt_qr_tokens from anon, authenticated;
revoke all on public.hunt_stage_progress from anon, authenticated;
revoke all on public.hunt_game_state from anon, authenticated;

grant all on public.hunt_admins to service_role;
grant all on public.hunt_stages to service_role;
grant all on public.hunt_qr_tokens to service_role;
grant all on public.hunt_stage_progress to service_role;
grant all on public.hunt_game_state to service_role;


create or replace function public.start_hunt_stage(p_token_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_qr public.hunt_qr_tokens%rowtype;
    v_stage public.hunt_stages%rowtype;
    v_progress public.hunt_stage_progress%rowtype;
    v_now timestamptz := clock_timestamp();
begin
    select * into v_qr
    from public.hunt_qr_tokens
    where token_hash = p_token_hash and revoked_at is null
    for update;

    if not found then return jsonb_build_object('status', 'invalid_qr'); end if;

    update public.hunt_qr_tokens
    set first_scanned_at = coalesce(first_scanned_at, v_now)
    where id = v_qr.id
    returning * into v_qr;

    select * into v_stage from public.hunt_stages where stage_no = v_qr.stage_no;

    insert into public.hunt_stage_progress(stage_no, qr_token_id, started_at, deadline_at)
    values (v_qr.stage_no, v_qr.id, v_qr.first_scanned_at,
      v_qr.first_scanned_at + make_interval(secs => v_stage.duration_seconds))
    on conflict (stage_no) do nothing;

    select * into v_progress from public.hunt_stage_progress where stage_no = v_qr.stage_no;
    if v_progress.qr_token_id <> v_qr.id then
      return jsonb_build_object('status', 'invalid_qr');
    end if;

    return jsonb_build_object(
      'status', case when v_progress.completed_at is not null then 'completed'
        when v_now >= v_progress.deadline_at then 'expired' else 'active' end,
      'stage_no', v_stage.stage_no,
      'book_title', v_stage.book_title,
      'riddle', v_stage.riddle,
      'secret_code', case when v_stage.stage_no in (1, 2) then v_stage.secret_code else null end,
      'hint', case when v_now >= v_progress.started_at + make_interval(secs => v_stage.hint_after_seconds)
        then v_stage.hint else null end,
      'hint_available_at', v_progress.started_at + make_interval(secs => v_stage.hint_after_seconds),
      'started_at', v_progress.started_at,
      'deadline_at', v_progress.deadline_at,
      'server_time', v_now
    );
end;
$function$;

create or replace function public.verify_and_generate_next_qr(p_code text, p_next_token_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_progress public.hunt_stage_progress%rowtype;
    v_stage public.hunt_stages%rowtype;
    v_next_stage integer;
    v_now timestamptz := clock_timestamp();
begin
    select * into v_progress
    from public.hunt_stage_progress
    where stage_no in (1, 2) and completed_at is null
    order by stage_no
    limit 1
    for update;

    if not found then return jsonb_build_object('status', 'no_active_stage'); end if;
    if v_now >= v_progress.deadline_at then return jsonb_build_object('status', 'expired'); end if;

    select * into v_stage from public.hunt_stages where stage_no = v_progress.stage_no;
    if lower(btrim(coalesce(p_code, ''))) <> lower(btrim(coalesce(v_stage.secret_code, ''))) then
      return jsonb_build_object('status', 'incorrect_code');
    end if;

    v_next_stage := v_progress.stage_no + 1;
    update public.hunt_stage_progress set completed_at = v_now where stage_no = v_progress.stage_no;
    insert into public.hunt_qr_tokens(stage_no, token_hash) values (v_next_stage, p_next_token_hash);

    return jsonb_build_object('status', 'success', 'completed_stage', v_progress.stage_no, 'next_stage', v_next_stage);
end;
$function$;

revoke all on function public.start_hunt_stage(text) from public, anon, authenticated;
revoke all on function public.verify_and_generate_next_qr(text, text) from public, anon, authenticated;
grant execute on function public.start_hunt_stage(text) to service_role;
grant execute on function public.verify_and_generate_next_qr(text, text) to service_role;
