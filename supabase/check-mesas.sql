-- Executar como administrador em um Supabase de testes após a migração.
-- Todos os dados e papéis simulados são limitados a esta transação.
begin;
select set_config('dh.test_gm',gen_random_uuid()::text,true);
select set_config('dh.test_player',gen_random_uuid()::text,true);
insert into auth.users(id) values (current_setting('dh.test_gm')::uuid),(current_setting('dh.test_player')::uuid);
set local role authenticated;
select set_config('request.jwt.claim.sub',current_setting('dh.test_gm'),true);
do $$
declare room public.dh_rooms; sheet public.dh_sheets;
begin
  room := public.dh_create_room('Teste de sessão');
  perform set_config('dh.test_room',room.id::text,true);
  perform set_config('dh.test_invite',public.dh_invite(room.id)::text,true);
  insert into public.dh_sheets(room_id,data) values(room.id,'{"name":"NPC"}') returning * into sheet;
  perform set_config('dh.test_gm_sheet',sheet.id::text,true);
  update public.dh_gm set data='{"secret":"teste"}' where room_id=room.id;
  if not found then raise exception 'Mestre não conseguiu escrever notas.'; end if;
end $$;
select set_config('request.jwt.claim.sub',current_setting('dh.test_player'),true);
do $$
declare target uuid := current_setting('dh.test_room')::uuid;
  sheet public.dh_sheets; state jsonb; event_id uuid := gen_random_uuid();
begin
  if exists(select from public.dh_rooms where id=target) then raise exception 'Mesa visível para visitante.'; end if;
  if exists(select from public.dh_sheets where room_id=target) then raise exception 'Ficha visível para visitante.'; end if;
  perform public.dh_join_room(current_setting('dh.test_invite')::uuid);
  perform public.dh_join_room(current_setting('dh.test_invite')::uuid);
  if not exists(select from public.dh_rooms where id=target) then raise exception 'Jogador não vê a mesa.'; end if;
  if exists(select from public.dh_gm where room_id=target) then raise exception 'Jogador vê notas secretas.'; end if;
  update public.dh_rooms set data='{"fear":10}' where id=target;
  if found then raise exception 'Jogador alterou recursos do mestre.'; end if;
  update public.dh_sheets set data='{}' where id=current_setting('dh.test_gm_sheet')::uuid;
  if found then raise exception 'Jogador editou ficha de outro participante.'; end if;
  insert into public.dh_sheets(room_id,data) values(target,'{"hope":1,"hopeMax":6,"stress":2}') returning * into sheet;
  perform public.dh_add_roll(target,'{"outcome":"critical"}',sheet.id,true,event_id);
  perform public.dh_add_roll(target,'{"outcome":"critical"}',sheet.id,true,event_id);
  select data into state from public.dh_sheets where id=sheet.id;
  if state->>'hope' is distinct from '2' or state->>'stress' is distinct from '1' then raise exception 'Crítico ou idempotência incorretos.'; end if;
  update public.dh_sheets set data='{}' where id=sheet.id and version=sheet.version;
  if found then raise exception 'Uma edição obsoleta sobrescreveu o crítico.'; end if;
  perform public.dh_add_roll(target,'{"outcome":"fear"}',sheet.id,true,gen_random_uuid());
  if not exists(select from public.dh_rooms where id=target and data->>'fear'='1') then raise exception 'Medo não foi aplicado.'; end if;
  if (select count(*) from public.dh_rolls where room_id=target) <> 2 then raise exception 'Histórico incorreto.'; end if;
end $$;
rollback;
