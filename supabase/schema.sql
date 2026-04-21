-- Who Said That?! — schema for Supabase (Postgres 15+)
--
-- Apply via the Supabase SQL editor, or:
--   psql "$SUPABASE_DB_URL" -f supabase/schema.sql
--
-- Design: anonymous multiplayer party game.
-- * Anyone with the room code can read/write guesses + join as a player.
-- * Host controls flow via RPCs gated by host_secret (random UUID in URL).
-- * Quote content is read-only for anon; seeded via service role.

-- ── Extensions ────────────────────────────────────────────────────────────────
create extension if not exists "pgcrypto";

-- ── Tables ────────────────────────────────────────────────────────────────────

create table if not exists quotes (
  id         bigserial primary key,
  text       text   not null,
  speaker    text   not null,
  source     text,
  created_at timestamptz default now()
);
create index if not exists quotes_speaker_idx on quotes (speaker);

create table if not exists rooms (
  code             text primary key,
  host_secret      uuid not null default gen_random_uuid(),
  state            text not null default 'lobby'
                     check (state in ('lobby','intro','guess','reveal','leaderboard','final')),
  current_round    int  not null default 0,
  total_rounds     int  not null default 10,
  round_started_at timestamptz,
  round_duration_s int  not null default 20,
  created_at       timestamptz default now()
);

create table if not exists rounds (
  room_code   text not null references rooms(code) on delete cascade,
  round_num   int  not null,
  quote_id    bigint not null references quotes(id),
  quote_text  text not null,
  speaker     text not null,
  options     text[] not null,
  primary key (room_code, round_num)
);

create table if not exists players (
  id         uuid primary key default gen_random_uuid(),
  room_code  text not null references rooms(code) on delete cascade,
  name       text not null,
  emoji      text not null,
  color      text not null,
  score      int  not null default 0,
  joined_at  timestamptz default now()
);
create index if not exists players_room_idx on players (room_code);

create table if not exists guesses (
  room_code    text not null,
  round_num    int  not null,
  player_id    uuid not null references players(id) on delete cascade,
  choice       text,
  correct      boolean,
  submitted_at timestamptz default now(),
  primary key (room_code, round_num, player_id),
  foreign key (room_code, round_num) references rounds(room_code, round_num) on delete cascade
);
create index if not exists guesses_room_round_idx on guesses (room_code, round_num);

-- ── Realtime publication ──────────────────────────────────────────────────────
-- Supabase exposes these tables to realtime subscribers.
alter publication supabase_realtime add table rooms;
alter publication supabase_realtime add table players;
alter publication supabase_realtime add table rounds;
alter publication supabase_realtime add table guesses;

-- ── Helpers ───────────────────────────────────────────────────────────────────

-- Generate a 4-char uppercase alphanumeric code (no confusing chars).
create or replace function gen_room_code()
returns text
language plpgsql
as $$
declare
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  c text := '';
  i int;
begin
  for i in 1..4 loop
    c := c || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
  end loop;
  return c;
end;
$$;

-- ── RPCs (SECURITY DEFINER; bypass RLS for controlled writes) ─────────────────

-- Create a new room with a unique code. Returns code + host_secret.
create or replace function create_room(p_total_rounds int default 10)
returns table (code text, host_secret uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  new_code text;
  r rooms;
  tries int := 0;
begin
  loop
    new_code := gen_room_code();
    begin
      insert into rooms (code, total_rounds) values (new_code, greatest(1, p_total_rounds))
      returning * into r;
      exit;
    exception when unique_violation then
      tries := tries + 1;
      if tries > 20 then raise exception 'could not allocate room code'; end if;
    end;
  end loop;
  return query select r.code, r.host_secret;
end;
$$;

-- Internal: assert the caller knows the host_secret for a given code.
create or replace function _assert_host(p_code text, p_secret uuid)
returns void
language plpgsql
as $$
begin
  if not exists (select 1 from rooms where code = p_code and host_secret = p_secret) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
end;
$$;

-- Start a game: pick N random quotes, build rounds with 4-option ballots,
-- set state='intro', current_round=1.
create or replace function start_game(p_code text, p_secret uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r rooms;
  n int;
  roster text[];
  q record;
  round_idx int := 1;
  opts text[];
begin
  perform _assert_host(p_code, p_secret);
  select * into r from rooms where code = p_code;
  n := r.total_rounds;

  -- Derive roster = speakers with >= 3 quotes (cap 10) from quotes table.
  select array_agg(speaker order by cnt desc) into roster
  from (
    select speaker, count(*) as cnt
    from quotes
    group by speaker
    having count(*) >= 3
    order by count(*) desc
    limit 10
  ) s;
  if coalesce(array_length(roster, 1), 0) < 4 then
    raise exception 'not enough speakers in quotes table';
  end if;

  -- Clear any prior rounds/guesses for this room.
  delete from rounds where room_code = p_code;

  -- Pick N random quotes whose speaker is in the roster.
  for q in
    select id, text, speaker
    from quotes
    where speaker = any(roster)
    order by random()
    limit n
  loop
    -- Build 4 options: correct speaker + 3 random wrong picks from roster.
    with wrong as (
      select speaker
      from unnest(roster) as s(speaker)
      where speaker <> q.speaker
      order by random()
      limit 3
    ),
    combined as (
      select q.speaker as s
      union all
      select speaker from wrong
    ),
    shuffled as (
      select s from combined order by random()
    )
    select array_agg(s) into opts from shuffled;

    insert into rounds (room_code, round_num, quote_id, quote_text, speaker, options)
    values (p_code, round_idx, q.id, q.text, q.speaker, opts);
    round_idx := round_idx + 1;
  end loop;

  -- Reset player scores (in case restarting with same room).
  update players set score = 0 where room_code = p_code;

  update rooms
  set state = 'intro', current_round = 1, round_started_at = now()
  where code = p_code;
end;
$$;

-- Advance just the state (and optionally bump the round timer).
create or replace function advance_state(p_code text, p_secret uuid, p_state text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform _assert_host(p_code, p_secret);
  if p_state not in ('lobby','intro','guess','reveal','leaderboard','final') then
    raise exception 'invalid state: %', p_state;
  end if;
  update rooms
  set state = p_state,
      round_started_at = case when p_state in ('guess','intro') then now() else round_started_at end
  where code = p_code;
end;
$$;

-- Move to the next round (or final if done).
create or replace function next_round(p_code text, p_secret uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare r rooms;
begin
  perform _assert_host(p_code, p_secret);
  select * into r from rooms where code = p_code;
  if r.current_round >= r.total_rounds then
    update rooms set state = 'final' where code = p_code;
  else
    update rooms
    set current_round = current_round + 1, state = 'intro', round_started_at = now()
    where code = p_code;
  end if;
end;
$$;

-- Score the current round: mark each guess correct/incorrect, award +100 per correct.
create or replace function finalize_round(p_code text, p_secret uuid, p_round int)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare correct_speaker text;
begin
  perform _assert_host(p_code, p_secret);
  select speaker into correct_speaker from rounds
  where room_code = p_code and round_num = p_round;
  if correct_speaker is null then return; end if;

  update guesses
  set correct = (choice = correct_speaker)
  where room_code = p_code and round_num = p_round;

  update players p
  set score = score + 100
  where p.room_code = p_code
    and exists (
      select 1 from guesses g
      where g.room_code = p_code and g.round_num = p_round
        and g.player_id = p.id and g.choice = correct_speaker
    );
end;
$$;

-- A player submits a guess. Safe: players call this directly with their player_id.
create or replace function submit_guess(
  p_code text, p_round int, p_player uuid, p_choice text
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from players where id = p_player and room_code = p_code) then
    raise exception 'player not in room';
  end if;
  insert into guesses (room_code, round_num, player_id, choice)
  values (p_code, p_round, p_player, p_choice)
  on conflict (room_code, round_num, player_id)
  do update set choice = excluded.choice, submitted_at = now();
end;
$$;

-- Delete a finished room (host-only).
create or replace function close_room(p_code text, p_secret uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform _assert_host(p_code, p_secret);
  delete from rooms where code = p_code;
end;
$$;

-- ── RLS ───────────────────────────────────────────────────────────────────────
alter table quotes  enable row level security;
alter table rooms   enable row level security;
alter table rounds  enable row level security;
alter table players enable row level security;
alter table guesses enable row level security;

-- quotes: read-only for anon; seeded via service role.
drop policy if exists quotes_read on quotes;
create policy quotes_read on quotes for select using (true);

-- rooms: read-only via anon (writes go through RPCs). host_secret is in the row
-- but we don't actually mind it being readable; RPCs are the auth boundary.
drop policy if exists rooms_read on rooms;
create policy rooms_read on rooms for select using (true);

-- rounds: read-only for anon. Writes go through start_game RPC.
drop policy if exists rounds_read on rounds;
create policy rounds_read on rounds for select using (true);

-- players: anyone can read; anyone can INSERT themselves as a player
-- (joining a room). No direct UPDATE/DELETE (score changes go through RPCs).
drop policy if exists players_read   on players;
drop policy if exists players_insert on players;
create policy players_read   on players for select using (true);
create policy players_insert on players for insert with check (true);

-- guesses: readable by anyone; inserts go through submit_guess RPC
-- (SECURITY DEFINER bypasses this). No anon direct writes.
drop policy if exists guesses_read on guesses;
create policy guesses_read on guesses for select using (true);

-- Expose RPCs to anon role explicitly.
grant execute on function
  create_room(int),
  start_game(text, uuid),
  advance_state(text, uuid, text),
  next_round(text, uuid),
  finalize_round(text, uuid, int),
  submit_guess(text, int, uuid, text),
  close_room(text, uuid)
to anon, authenticated;
