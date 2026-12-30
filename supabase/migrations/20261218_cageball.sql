alter table public.matches
  drop constraint matches_venue_check,
  add constraint matches_venue_check check (venue in ('Cosmo','Merkur Spiel-Arena','Cageball Düsseldorf'));
