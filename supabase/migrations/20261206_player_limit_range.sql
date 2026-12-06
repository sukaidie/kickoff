-- Apply after 20261203_waiting_list.sql. Keep existing limits and the default of 10.
begin;

alter table public.matches
 drop constraint if exists matches_player_limit_check,
 add constraint matches_player_limit_check check (player_limit between 10 and 20);

create or replace function public.set_match_player_limit(p_match uuid,p_limit integer,p_token text default null)
returns void language plpgsql security definer set search_path='' as $$
declare m public.matches;
begin
 if auth.uid() is null then raise exception 'Sign in first';end if;
 select * into m from public.matches where id=p_match for update;
 if not found or m.cancelled or m.starts_at<=now() then raise exception 'This match is closed';end if;
 if m.owner_id<>auth.uid() and (p_token is null or not public.admin_valid(p_token)) then raise exception 'Only the host or Admin can change the player limit';end if;
 if p_limit is null or p_limit not between 10 and 20 then raise exception 'Choose a whole number from 10 to 20';end if;
 if (select count(*) from public.players where match_id=m.id and not waitlisted)>p_limit then raise exception 'The limit cannot be below the current player count';end if;
 update public.matches set player_limit=p_limit where id=m.id;
end $$;
create or replace function public.create_match_with_limit(p_title text,p_venue text,p_date date,p_time time,p_name text,p_limit integer,p_token text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare mid uuid;
begin
 if p_limit is null or p_limit not between 10 and 20 then raise exception 'Choose a whole number from 10 to 20';end if;
 if p_token is null then mid:=public.create_match(p_title,p_venue,p_date,p_time,p_name);
 else mid:=public.admin_mutate(p_token,'create_match',jsonb_build_object('title',p_title,'venue',p_venue,'date',p_date,'time',p_time,'name',p_name));end if;
 update public.matches set player_limit=p_limit where id=mid;
 return mid;
end $$;

commit;
