begin;
-- Preserve existing rosters; only new matches get a default cap.
alter table public.matches add column if not exists player_limit integer check(player_limit in (10,12,15,18));
alter table public.players add column if not exists waitlisted boolean not null default false;
alter table public.matches alter column player_limit set default 10;
-- Preserve the actual duration of historical games before changing the default.
update public.matches m set duration_override_minutes=120 where m.starts_at<=now() and m.duration_override_minutes is null and (select count(*) from public.players p where p.match_id=m.id)>=15;
-- Existing upcoming rosters are not demoted. Hosts can choose a supported limit
-- once the current number of players fits.
create or replace function public.assign_waiting_list()
returns trigger language plpgsql security definer set search_path='' as $$
declare m public.matches;
begin
 select * into m from public.matches where id=new.match_id for update;
 if not found then raise exception 'Match not found'; end if;
 new.waitlisted:=m.player_limit is not null and m.starts_at>now() and
  (select count(*) from public.players where match_id=m.id and not waitlisted)>=m.player_limit;
 if new.waitlisted then new.paid:=false;new.payment_due:=false;end if;
 return new;
end $$;
create or replace function public.promote_waiting_players(p_match uuid)
returns void language plpgsql security definer set search_path='' as $$
declare m public.matches; slots integer;
begin
 select * into m from public.matches where id=p_match for update;
 if not found or m.cancelled or m.starts_at<=now() or m.player_limit is null then return;end if;
 select greatest(0,m.player_limit-count(*)::integer) into slots from public.players where match_id=m.id and not waitlisted;
 update public.players set waitlisted=false, payment_due=(m.venue<>'Cosmo' or m.booked)
 where id in (select id from public.players where match_id=m.id and waitlisted order by created_at,id limit slots);
end $$;
create or replace function public.waiting_after_delete()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not old.waitlisted then perform public.promote_waiting_players(old.match_id);end if;
 return old;
end $$;
create or replace function public.waiting_after_capacity()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.player_limit is distinct from old.player_limit or (old.cancelled and not new.cancelled) then perform public.promote_waiting_players(new.id);end if;
 return new;
end $$;
create or replace function public.waiting_payment_guard()
returns trigger language plpgsql set search_path='' as $$
begin
 if new.waitlisted then new.paid:=false;new.payment_due:=false;new.payment_updated_at:=null;new.payment_updated_by:=null;end if;
 return new;
end $$;
drop trigger if exists zz_assign_waiting_list on public.players;
create trigger zz_assign_waiting_list before insert on public.players for each row execute function public.assign_waiting_list();
drop trigger if exists zz_waiting_payment_guard on public.players;
create trigger zz_waiting_payment_guard before insert or update on public.players for each row execute function public.waiting_payment_guard();
drop trigger if exists waiting_after_delete on public.players;
create trigger waiting_after_delete after delete on public.players for each row execute function public.waiting_after_delete();
drop trigger if exists waiting_after_capacity on public.matches;
create trigger waiting_after_capacity after update of player_limit,cancelled on public.matches for each row execute function public.waiting_after_capacity();
create or replace function public.set_match_player_limit(p_match uuid,p_limit integer,p_token text default null)
returns void language plpgsql security definer set search_path='' as $$
declare m public.matches;
begin
 if auth.uid() is null then raise exception 'Sign in first';end if;
 select * into m from public.matches where id=p_match for update;
 if not found or m.cancelled or m.starts_at<=now() then raise exception 'This match is closed';end if;
 if m.owner_id<>auth.uid() and (p_token is null or not public.admin_valid(p_token)) then raise exception 'Only the host or Admin can change the player limit';end if;
 if p_limit is null or p_limit not in (10,12,15,18) then raise exception 'Choose 10, 12, 15 or 18';end if;
 if (select count(*) from public.players where match_id=m.id and not waitlisted)>p_limit then raise exception 'The limit cannot be below the current player count';end if;
 update public.matches set player_limit=p_limit where id=m.id;
end $$;
create or replace function public.create_match_with_limit(p_title text,p_venue text,p_date date,p_time time,p_name text,p_limit integer,p_token text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare mid uuid;
begin
 if p_limit is null or p_limit not in (10,12,15,18) then raise exception 'Choose 10, 12, 15 or 18';end if;
 if p_token is null then mid:=public.create_match(p_title,p_venue,p_date,p_time,p_name);
 else mid:=public.admin_mutate(p_token,'create_match',jsonb_build_object('title',p_title,'venue',p_venue,'date',p_date,'time',p_time,'name',p_name));end if;
 update public.matches set player_limit=p_limit where id=mid;
 return mid;
end $$;
revoke all on function public.assign_waiting_list(),public.promote_waiting_players(uuid),public.waiting_after_delete(),public.waiting_after_capacity(),public.waiting_payment_guard() from public,anon,authenticated;
revoke all on function public.set_match_player_limit(uuid,integer,text),public.create_match_with_limit(text,text,date,time,text,integer,text) from public,anon;
grant execute on function public.set_match_player_limit(uuid,integer,text),public.create_match_with_limit(text,text,date,time,text,integer,text) to authenticated;
commit;
