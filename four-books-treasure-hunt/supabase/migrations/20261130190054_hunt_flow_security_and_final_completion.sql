create or replace function public.start_hunt_stage(p_token_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare
  v_qr public.hunt_qr_tokens%rowtype;
  v_stage public.hunt_stages%rowtype;
  v_progress public.hunt_stage_progress%rowtype;
  v_game public.hunt_game_state%rowtype;
  v_now timestamptz := clock_timestamp();
begin
  select * into v_game from public.hunt_game_state where singleton = true for update;
  if v_game.overall_deadline_at is not null and v_now >= v_game.overall_deadline_at then
    return jsonb_build_object('status','expired','scope','overall');
  end if;
  select * into v_qr from public.hunt_qr_tokens where token_hash=p_token_hash and revoked_at is null for update;
  if not found then return jsonb_build_object('status','invalid_qr'); end if;
  update public.hunt_qr_tokens set first_scanned_at=coalesce(first_scanned_at,v_now) where id=v_qr.id returning * into v_qr;
  update public.hunt_game_state set overall_started_at=coalesce(overall_started_at,v_now),
    overall_deadline_at=coalesce(overall_deadline_at,v_now+interval '24 hours'),updated_at=v_now
    where singleton=true returning * into v_game;
  select * into v_stage from public.hunt_stages where stage_no=v_qr.stage_no;
  insert into public.hunt_stage_progress(stage_no,qr_token_id,started_at,deadline_at)
  values(v_qr.stage_no,v_qr.id,v_qr.first_scanned_at,v_qr.first_scanned_at+make_interval(secs=>v_stage.duration_seconds))
  on conflict(stage_no) do nothing;
  select * into v_progress from public.hunt_stage_progress where stage_no=v_qr.stage_no;
  if v_progress.qr_token_id<>v_qr.id then return jsonb_build_object('status','invalid_qr'); end if;
  return jsonb_build_object(
    'status',case when v_progress.completed_at is not null then 'completed' when v_now>=v_progress.deadline_at then 'expired' else 'active' end,
    'stage_no',v_stage.stage_no,'book_title',v_stage.book_title,'riddle',v_stage.riddle,
    'hint',case when v_now>=v_progress.started_at+make_interval(secs=>v_stage.hint_after_seconds) then v_stage.hint else null end,
    'hint_available_at',v_progress.started_at+make_interval(secs=>v_stage.hint_after_seconds),
    'started_at',v_progress.started_at,'deadline_at',v_progress.deadline_at,
    'overall_deadline_at',v_game.overall_deadline_at,'server_time',v_now);
end;$function$;

create or replace function public.verify_and_generate_next_qr(p_code text,p_next_token_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare
  v_progress public.hunt_stage_progress%rowtype;
  v_stage public.hunt_stages%rowtype;
  v_game public.hunt_game_state%rowtype;
  v_next_stage integer;
  v_now timestamptz:=clock_timestamp();
begin
  select * into v_game from public.hunt_game_state where singleton=true for update;
  if v_game.overall_deadline_at is not null and v_now>=v_game.overall_deadline_at then
    return jsonb_build_object('status','expired','scope','overall');
  end if;
  select * into v_progress from public.hunt_stage_progress
  where stage_no in (1,2) and completed_at is null order by stage_no limit 1 for update;
  if not found then return jsonb_build_object('status','no_active_stage'); end if;
  if v_now>=v_progress.deadline_at then return jsonb_build_object('status','expired','scope','stage'); end if;
  select * into v_stage from public.hunt_stages where stage_no=v_progress.stage_no;
  if lower(btrim(coalesce(p_code,'')))<>lower(btrim(coalesce(v_stage.secret_code,''))) then
    return jsonb_build_object('status','incorrect_code');
  end if;
  v_next_stage:=v_progress.stage_no+1;
  update public.hunt_stage_progress set completed_at=v_now where stage_no=v_progress.stage_no;
  insert into public.hunt_qr_tokens(stage_no,token_hash) values(v_next_stage,p_next_token_hash);
  return jsonb_build_object('status','success','completed_stage',v_progress.stage_no,'next_stage',v_next_stage);
end;$function$;

create or replace function public.complete_final_stage(p_token_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare
  v_qr public.hunt_qr_tokens%rowtype;
  v_progress public.hunt_stage_progress%rowtype;
  v_game public.hunt_game_state%rowtype;
  v_now timestamptz:=clock_timestamp();
begin
  select * into v_game from public.hunt_game_state where singleton=true for update;
  if v_game.overall_deadline_at is not null and v_now>=v_game.overall_deadline_at then
    return jsonb_build_object('status','expired','scope','overall');
  end if;
  select * into v_qr from public.hunt_qr_tokens
  where token_hash=p_token_hash and stage_no=3 and revoked_at is null for update;
  if not found then return jsonb_build_object('status','invalid_qr'); end if;
  select * into v_progress from public.hunt_stage_progress where stage_no=3 for update;
  if not found or v_progress.qr_token_id<>v_qr.id then return jsonb_build_object('status','stage_not_started'); end if;
  if v_progress.completed_at is not null then return jsonb_build_object('status','completed'); end if;
  if v_now>=v_progress.deadline_at then return jsonb_build_object('status','expired','scope','stage'); end if;
  update public.hunt_stage_progress set completed_at=v_now where stage_no=3;
  return jsonb_build_object('status','completed','completed_at',v_now);
end;$function$;

revoke all on function public.start_hunt_stage(text) from public,anon,authenticated;
revoke all on function public.verify_and_generate_next_qr(text,text) from public,anon,authenticated;
revoke all on function public.complete_final_stage(text) from public,anon,authenticated;
grant execute on function public.start_hunt_stage(text) to service_role;
grant execute on function public.verify_and_generate_next_qr(text,text) to service_role;
grant execute on function public.complete_final_stage(text) to service_role;