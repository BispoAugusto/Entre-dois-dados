begin;

create schema if not exists dh_private;
revoke all on schema dh_private from public, anon, authenticated;
grant usage on schema dh_private to authenticated;

create table public.dh_rooms (
  id uuid primary key default gen_random_uuid(),
  gm_id uuid not null references auth.users on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  data jsonb not null default '{}' check (jsonb_typeof(data) = 'object'),
  version integer not null default 1,
  created_at timestamptz not null default now()
);
create table dh_private.members (
  room_id uuid not null references public.dh_rooms on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  primary key (room_id,user_id)
);
create table dh_private.invites (
  room_id uuid primary key references public.dh_rooms on delete cascade,
  code uuid unique not null default gen_random_uuid()
);
revoke all on dh_private.members, dh_private.invites from public, anon, authenticated;

create table public.dh_gm (
  room_id uuid primary key references public.dh_rooms on delete cascade,
  data jsonb not null default '{}' check (jsonb_typeof(data) = 'object'),
  version integer not null default 1
);
create table public.dh_sheets (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.dh_rooms on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users on delete cascade,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  version integer not null default 1,
  created_at timestamptz not null default now()
);
create index dh_sheets_by_room on public.dh_sheets(room_id,created_at);
create table public.dh_rolls (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.dh_rooms on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  created_at timestamptz not null default now()
);
create index dh_rolls_by_room on public.dh_rolls(room_id,created_at desc);

create function dh_private.in_room(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from dh_private.members where room_id = target and user_id = auth.uid());
$$;
create function dh_private.is_gm(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.dh_rooms where id = target and gm_id = auth.uid());
$$;
create function dh_private.next_version() returns trigger language plpgsql set search_path = '' as $$
begin
  new.version := old.version + 1;
  return new;
end $$;
create trigger dh_room_changes before update on public.dh_rooms for each row execute function dh_private.next_version();
create trigger dh_sheet_changes before update on public.dh_sheets for each row execute function dh_private.next_version();
create trigger dh_gm_changes before update on public.dh_gm for each row execute function dh_private.next_version();
revoke all on all functions in schema dh_private from public, anon, authenticated;
grant execute on function dh_private.in_room(uuid), dh_private.is_gm(uuid) to authenticated;

alter table public.dh_rooms enable row level security;
alter table public.dh_gm enable row level security;
alter table public.dh_sheets enable row level security;
alter table public.dh_rolls enable row level security;
revoke all on public.dh_rooms, public.dh_gm, public.dh_sheets, public.dh_rolls from public, anon, authenticated;
grant select on public.dh_rooms, public.dh_gm, public.dh_sheets, public.dh_rolls to authenticated;
grant update(data) on public.dh_rooms, public.dh_gm, public.dh_sheets to authenticated;
grant insert(room_id,data) on public.dh_sheets to authenticated;

create policy read_room on public.dh_rooms for select to authenticated using (dh_private.in_room(id));
create policy edit_room on public.dh_rooms for update to authenticated using (gm_id = auth.uid()) with check (gm_id = auth.uid());
create policy read_gm on public.dh_gm for select to authenticated using (dh_private.is_gm(room_id));
create policy edit_gm on public.dh_gm for update to authenticated using (dh_private.is_gm(room_id)) with check (dh_private.is_gm(room_id));
create policy read_sheets on public.dh_sheets for select to authenticated using (dh_private.in_room(room_id));
create policy insert_sheet on public.dh_sheets for insert to authenticated with check (owner_id = auth.uid() and dh_private.in_room(room_id));
create policy edit_sheet on public.dh_sheets for update to authenticated using (dh_private.in_room(room_id) and (owner_id = auth.uid() or dh_private.is_gm(room_id)));
create policy read_rolls on public.dh_rolls for select to authenticated using (dh_private.in_room(room_id));

create function public.dh_create_room(room_name text) returns public.dh_rooms
language plpgsql security definer set search_path = '' as $$
declare result public.dh_rooms;
begin
  if auth.uid() is null then raise exception 'Entre na sua conta.'; end if;
  insert into public.dh_rooms(name,gm_id) values(trim(room_name),auth.uid()) returning * into result;
  insert into dh_private.members values(result.id,auth.uid());
  insert into dh_private.invites(room_id) values(result.id);
  insert into public.dh_gm(room_id) values(result.id);
  return result;
end $$;
create function public.dh_join_room(invite_code uuid) returns public.dh_rooms
language plpgsql security definer set search_path = '' as $$
declare result public.dh_rooms;
begin
  if auth.uid() is null then raise exception 'Entre na sua conta.'; end if;
  select r.* into result from public.dh_rooms r join dh_private.invites i on r.id = i.room_id where i.code = invite_code;
  if result.id is null then raise exception 'Convite inválido.'; end if;
  insert into dh_private.members values(result.id,auth.uid()) on conflict do nothing;
  return result;
end $$;
create function public.dh_invite(target uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if not dh_private.is_gm(target) then raise exception 'Somente o mestre pode convidar.'; end if;
  return (select code from dh_private.invites where room_id = target);
end $$;
revoke all on function public.dh_create_room(text), public.dh_join_room(uuid), public.dh_invite(uuid) from public, anon, authenticated;
grant execute on function public.dh_create_room(text), public.dh_join_room(uuid), public.dh_invite(uuid) to authenticated;

-- A repeated request with the same event UUID returns the original roll.
create function public.dh_add_roll(target uuid, payload jsonb, sheet uuid, apply_effect boolean, event_id uuid)
returns public.dh_rolls language plpgsql security definer set search_path = '' as $$
declare
  event public.dh_rolls;
  character_row public.dh_sheets;
  state jsonb;
  outcome text := payload->>'outcome';
  next_value integer;
begin
  if not dh_private.in_room(target) then raise exception 'Entre na mesa para rolar.'; end if;
  insert into public.dh_rolls(id,room_id,user_id,data) values(event_id,target,auth.uid(),payload)
    on conflict (id) do nothing returning * into event;
  if event.id is null then
    select * into strict event from public.dh_rolls where id=event_id and room_id=target and user_id=auth.uid();
    return event;
  end if;
  if not apply_effect then return event; end if;
  select * into character_row from public.dh_sheets where id=sheet and room_id=target for update;
  if character_row.id is null or (character_row.owner_id <> auth.uid() and not dh_private.is_gm(target))
    then raise exception 'Escolha uma ficha que você possa editar.'; end if;
  if outcome in ('hope','critical') then
    state := character_row.data;
    next_value := least(coalesce((state->>'hopeMax')::int,6),coalesce((state->>'hope')::int,0)+1);
    state := jsonb_set(state,'{hope}',to_jsonb(next_value));
    if outcome = 'critical' then
      state := jsonb_set(state,'{stress}',to_jsonb(greatest(0,coalesce((state->>'stress')::int,0)-1)));
    end if;
    update public.dh_sheets set data=state where id=sheet;
  elsif outcome = 'fear' then
    select data into state from public.dh_rooms where id=target for update;
    next_value := least(coalesce((state->>'fearMax')::int,12),coalesce((state->>'fear')::int,0)+1);
    update public.dh_rooms set data=jsonb_set(state,'{fear}',to_jsonb(next_value)) where id=target;
  else raise exception 'Resultado de dualidade inválido.';
  end if;
  return event;
end $$;
revoke all on function public.dh_add_roll(uuid,jsonb,uuid,boolean,uuid) from public, anon, authenticated;
grant execute on function public.dh_add_roll(uuid,jsonb,uuid,boolean,uuid) to authenticated;
commit;
