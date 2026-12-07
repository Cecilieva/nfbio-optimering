-- =====================================================================
--  Nordisk Film Biografer - DUI eksamensprojekt
--  Supabase-skema baseret på Figma-flowet:
--  Vælg by -> Forside -> Film + spilletider -> Sædevalg -> (reservation)
--  -> Log ind/gæst -> Betaling (MobilePay / kort / gavekort) -> Billet
-- =====================================================================

-- ---------- ENUMS ----------------------------------------------------
create type movie_status   as enum ('now_playing', 'coming_soon', 'archived');
create type seat_type      as enum ('standard', 'handicap', 'couple', 'premium');
create type booking_status as enum ('reserved', 'paid', 'failed', 'cancelled', 'expired');
create type payment_method as enum ('mobilepay', 'card', 'giftcard');

-- ---------- BYER & BIOGRAFER ----------------------------------------
create table cities (
  id         bigint generated always as identity primary key,
  name       text not null unique,
  slug       text not null unique,
  region     text,                       -- landsdel på /biografer: "Jylland", "København", "Sjælland og øer", "Fyn"
  latitude   double precision,           -- byens midte - "Brug min placering" på /biografer finder den nærmeste by
  longitude  double precision
);

create table cinemas (
  id         bigint generated always as identity primary key,
  city_id    bigint not null references cities(id) on delete cascade,
  name       text not null,
  slug       text not null unique,
  address    text,
  image_url  text,
  opening_hours text,                    -- "Åbningstider" på biografsiden
  parking    text,                       -- "Parkering"
  transport  text,                       -- "Tog og bus"
  email      text                        -- "Kontakt os"
);

create table halls (
  id         bigint generated always as identity primary key,
  cinema_id  bigint not null references cinemas(id) on delete cascade,
  name       text not null,                -- fx "Sal 4"
  unique (cinema_id, name)
);

create table seats (
  id          bigint generated always as identity primary key,
  hall_id     bigint not null references halls(id) on delete cascade,
  row_number  int    not null,             -- række 4
  seat_number int    not null,             -- sæde 6
  col         int    not null,             -- kolonnen i salen (1 = længst til venstre). Huller = gange
  type        seat_type not null default 'standard',   -- couple (daybed) bruges ikke længere
  unique (hall_id, row_number, seat_number),
  unique (hall_id, row_number, col)
);

-- Bygger sæderne i en sal ud fra et layout - én tekst pr. række, ét tegn pr. kolonne:
--   S = sæde   H = kørestolsplads
--   . = gang/tom plads
-- Sædenumrene tælles fra venstre i hver række. Eksisterende sæder i salen slettes først.
create or replace function public.seed_hall_seats(p_hall_id bigint, p_layout text[])
returns void language sql as $$
  delete from seats where hall_id = p_hall_id;

  insert into seats (hall_id, row_number, seat_number, col, type)
  select p_hall_id,
         r.rn,
         row_number() over (partition by r.rn order by c.col),
         c.col,
         case c.ch when 'H' then 'handicap' else 'standard' end::seat_type
  from unnest(p_layout) with ordinality as r(line, rn)
  cross join lateral unnest(string_to_array(r.line, null)) with ordinality as c(ch, col)
  where c.ch in ('S', 'H');
$$;
revoke execute on function public.seed_hall_seats(bigint, text[]) from public, anon, authenticated;

-- ---------- FILM & SPILLETIDER --------------------------------------
create table movies (
  id            bigint generated always as identity primary key,
  tmdb_id       int unique,                -- id fra The Movie Database
  title         text not null,
  slug          text not null unique,
  short_description text,
  description   text,                      -- "Om filmen"
  director      text,
  cast_members  text[] default '{}',
  genres        text[] default '{}',       -- chips: Thriller …
  age_rating    text,                      -- "15 år"
  duration_min  int,                       -- 108 -> "1 t 48 min"
  language      text,                      -- "Engelsk tale"
  premiere_date date,
  status        movie_status not null default 'now_playing',
  poster_url    text,
  hero_url      text,
  trailer_url   text,
  rating        numeric(2,1),              -- bjørne-score, fx 5.0 af 6
  review_count  int default 0,
  created_at    timestamptz not null default now()
);

create table showtimes (
  id         bigint generated always as identity primary key,
  movie_id   bigint not null references movies(id) on delete cascade,
  hall_id    bigint not null references halls(id) on delete cascade,
  starts_at  timestamptz not null,
  format     text not null default '2D',   -- 2D / 3D / 4DX / 70MM
  price_dkk  int  not null default 130,
  tags       text[] not null default '{}', -- forestillingens kendetegn, fx "Babybio", "Dansk undertekst" ("Ekstra filtrering" på /film)
  unique (hall_id, starts_at)
);
create index on showtimes (movie_id, starts_at);

-- ---------- PROFILER -------------------------------------------------
create table profiles (
  id                  uuid primary key references auth.users(id) on delete cascade,
  full_name           text,
  phone               text,
  birthday            date,                                -- Opret profil, trin 2
  postal_code         text,                                -- Opret profil, trin 2
  gender              text check (gender in ('kvinde', 'mand', 'andet', 'vil-ikke-oplyse')),
  newsletter          boolean not null default false,      -- Opret profil, trin 1
  points              int not null default 0,
  favorite_cinema_id  bigint references cinemas(id) on delete set null,
  created_at          timestamptz not null default now()
);

-- Opret automatisk en profil når en bruger signer op
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Felterne fra "Opret profil" (signUp i lib/actions/auth.js sender dem som raw_user_meta_data)
  insert into public.profiles (id, full_name, phone, birthday, postal_code, gender, newsletter)
  values (
    new.id,
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'phone',
    (new.raw_user_meta_data ->> 'birthday')::date,
    new.raw_user_meta_data ->> 'postal_code',
    new.raw_user_meta_data ->> 'gender',
    coalesce((new.raw_user_meta_data ->> 'newsletter')::boolean, false)
  );
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- BOOKINGER ------------------------------------------------
create table bookings (
  id              uuid primary key default gen_random_uuid(),
  showtime_id     bigint not null references showtimes(id) on delete cascade,
  user_id         uuid references auth.users(id) on delete set null,  -- null = gæst
  guest_email     text,
  guest_name      text,
  status          booking_status not null default 'reserved', -- reserved (i gang) eller paid (købt). Udløbne slettes
  reserved_until  timestamptz not null default now() + interval '10 minutes', -- nedtælling
  payment_method  payment_method,
  total_dkk       int not null default 0,
  child_count     int not null default 0,              -- antal børnebilletter
  senior_count    int not null default 0,              -- antal pensionistbilletter
  ticket_code     text unique default upper(substr(md5(random()::text), 1, 8)),
  error_code      text,                                -- fx "MP-408"
  created_at      timestamptz not null default now()
  -- ejer (user_id eller guest_email) sættes efter reservationen via attach_booking_owner()
);

create table booking_seats (
  booking_id  uuid   not null references bookings(id) on delete cascade,
  showtime_id bigint not null references showtimes(id) on delete cascade,
  seat_id     bigint not null references seats(id) on delete cascade,
  primary key (booking_id, seat_id),
  unique (showtime_id, seat_id)          -- samme sæde kan ikke bookes to gange
);

-- Optagede sæder til sædevalget (ingen persondata)
create view taken_seats with (security_invoker = false) as
select bs.showtime_id, bs.seat_id
from booking_seats bs
join bookings b on b.id = bs.booking_id
where b.status = 'paid'
   or (b.status = 'reserved' and b.reserved_until > now());

-- Prisen for en booking: voksenpris for hvert sæde minus fradraget for børn og pensionister.
-- Fradragene er de samme som i lib/ticket-types.js (Barn 45 kr., Pensionist 30 kr.)
create or replace function public.ticket_total(p_price int, p_seats int, p_child int, p_senior int)
returns int
language sql immutable as $$
  select p_price * p_seats - 45 * p_child - 30 * p_senior
$$;

-- Reservér sæder atomisk ("Vi popper dine pladser …").
-- p_child_count og p_senior_count: hvor mange af billetterne der er til børn og pensionister.
-- Alle gamle udgaver slettes først, så der kun findes én reserve_seats
do $$
declare f regprocedure;
begin
  for f in select oid::regprocedure from pg_proc
            where proname = 'reserve_seats' and pronamespace = 'public'::regnamespace
  loop
    execute 'drop function ' || f;
  end loop;
end $$;
create or replace function public.reserve_seats(
  p_showtime_id    bigint,
  p_seat_ids       bigint[],
  p_guest_email    text default null,
  p_guest_name     text default null,
  p_child_count    int  default 0,
  p_senior_count   int  default 0
) returns bookings
language plpgsql security definer set search_path = public as $$
declare
  v_booking bookings;
  v_price   int;
  v_seats   int := coalesce(array_length(p_seat_ids, 1), 0);
begin
  if p_child_count < 0 or p_senior_count < 0 or p_child_count + p_senior_count > v_seats then
    raise exception 'Antallet af billetter passer ikke med sæderne';
  end if;

  -- slet alle udløbne reservationer, så tabellen kun har igangværende og betalte køb (sæderne slettes med)
  delete from bookings
   where status = 'reserved' and reserved_until < now();

  select price_dkk into v_price from showtimes where id = p_showtime_id;
  if v_price is null then raise exception 'Forestillingen findes ikke'; end if;

  insert into bookings (showtime_id, user_id, guest_email, guest_name, total_dkk, child_count, senior_count)
  values (p_showtime_id, auth.uid(), p_guest_email, p_guest_name,
          public.ticket_total(v_price, v_seats, p_child_count, p_senior_count),
          p_child_count, p_senior_count)
  returning * into v_booking;

  insert into booking_seats (booking_id, showtime_id, seat_id)
  select v_booking.id, p_showtime_id, unnest(p_seat_ids);   -- fejler hvis et sæde er taget

  return v_booking;
end $$;

-- Skift billettyper på en reservation med de samme sæder (fx en voksen bliver til et barn).
-- Prisen regnes ud igen. Kun en reservation uden ejer, eller ens egen, kan ændres
create or replace function public.update_booking_tickets(
  p_booking_id     uuid,
  p_child_count    int default 0,
  p_senior_count   int default 0
) returns bookings
language plpgsql security definer set search_path = public as $$
declare
  v_booking bookings;
  v_price   int;
  v_seats   int;
begin
  select s.price_dkk, (select count(*) from booking_seats bs where bs.booking_id = b.id)
    into v_price, v_seats
    from bookings b join showtimes s on s.id = b.showtime_id
   where b.id = p_booking_id;

  if p_child_count < 0 or p_senior_count < 0 or p_child_count + p_senior_count > coalesce(v_seats, 0) then
    raise exception 'Antallet af billetter passer ikke med sæderne';
  end if;

  update bookings
     set total_dkk    = public.ticket_total(v_price, v_seats, p_child_count, p_senior_count),
         child_count  = p_child_count,
         senior_count = p_senior_count
   where id = p_booking_id
     and status = 'reserved'
     and reserved_until > now()
     and (user_id is null or user_id = auth.uid())
  returning * into v_booking;

  if v_booking.id is null then
    raise exception 'Reservationen findes ikke, er udløbet eller tilhører en anden';
  end if;
  return v_booking;
end $$;

-- Knyt ejer (indlogget bruger eller gæst) til en reservation bagefter
create or replace function public.attach_booking_owner(
  p_booking_id  uuid,
  p_guest_email text default null,
  p_guest_name  text default null
) returns bookings
language plpgsql security definer set search_path = public as $$
declare v_booking bookings;
begin
  if auth.uid() is null and coalesce(trim(p_guest_email), '') = '' then
    raise exception 'Log ind eller angiv en e-mail for at fortsætte som gæst';
  end if;

  update bookings
     set user_id     = auth.uid(),
         guest_email = case when auth.uid() is null then p_guest_email else null end,
         guest_name  = case when auth.uid() is null then p_guest_name  else null end
   where id = p_booking_id
     and status = 'reserved'
     and reserved_until > now()
     and user_id is null                    -- en andens booking kan ikke overtages
  returning * into v_booking;

  if v_booking.id is null then
    raise exception 'Reservationen findes ikke, er udløbet eller tilhører en anden';
  end if;
  return v_booking;
end $$;

-- Slip en reservation igen (når man går tilbage og vælger andre sæder).
-- Kun en reservation uden ejer, eller ens egen, kan slippes
create or replace function public.release_booking(p_booking_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  -- reservationen slettes, og dens sæder slettes med (on delete cascade)
  delete from bookings
   where id = p_booking_id
     and status = 'reserved'
     and ((user_id is null and guest_email is null) or user_id = auth.uid());
end $$;

-- Gennemfør / afvis betaling (simuleret i prototypen) - kræver ejer og aktiv reservation
create or replace function public.complete_payment(
  p_booking_id uuid,
  p_method     payment_method,
  p_success    boolean default true,
  p_error_code text default null
) returns bookings
language plpgsql security definer set search_path = public as $$
declare v_booking bookings;
begin
  update bookings
     set payment_method = p_method,
         status     = case when p_success then 'paid'::booking_status else status end,
         error_code = case when p_success then null else p_error_code end
   where id = p_booking_id
     and status = 'reserved'
     and reserved_until > now()
     and (user_id is not null or guest_email is not null)
     and (user_id = auth.uid() or user_id is null)
  returning * into v_booking;

  if v_booking.id is null then
    raise exception 'Reservationen er udløbet, betalt eller mangler login/gæsteoplysninger';
  end if;

  if p_success and v_booking.user_id is not null then
    update profiles set points = points + v_booking.total_dkk / 10
     where id = v_booking.user_id;
  end if;
  return v_booking;
end $$;

-- ---------- ROW LEVEL SECURITY --------------------------------------
alter table cities        enable row level security;
alter table cinemas       enable row level security;
alter table halls         enable row level security;
alter table seats         enable row level security;
alter table movies        enable row level security;
alter table showtimes     enable row level security;
alter table profiles      enable row level security;
alter table bookings      enable row level security;
alter table booking_seats enable row level security;

-- Offentligt katalog: alle må læse
create policy "public read" on cities    for select using (true);
create policy "public read" on cinemas   for select using (true);
create policy "public read" on halls     for select using (true);
create policy "public read" on seats     for select using (true);
create policy "public read" on movies    for select using (true);
create policy "public read" on showtimes for select using (true);

-- Profiler: kun egen
create policy "own profile read"   on profiles for select using (auth.uid() = id);
create policy "own profile update" on profiles for update using (auth.uid() = id);

-- Bookinger: indloggede ser egne (gæster får bookingen retur fra reserve_seats)
create policy "own bookings" on bookings for select using (auth.uid() = user_id);
create policy "own booking seats" on booking_seats for select
  using (exists (select 1 from bookings b where b.id = booking_id and b.user_id = auth.uid()));

grant select on taken_seats to anon, authenticated;
grant execute on function public.reserve_seats(bigint, bigint[], text, text, int, int) to anon, authenticated;
grant execute on function public.complete_payment to anon, authenticated;
grant execute on function public.attach_booking_owner to anon, authenticated;
grant execute on function public.release_booking to anon, authenticated;
grant execute on function public.update_booking_tickets to anon, authenticated;

-- =====================================================================
--  TESTDATA
-- =====================================================================
insert into cities (name, slug) values
  ('København', 'koebenhavn'), ('Aarhus', 'aarhus'),
  ('Odense', 'odense'), ('Aalborg', 'aalborg');

insert into cinemas (city_id, name, slug, address) values
  ((select id from cities where slug='koebenhavn'), 'Palads',       'palads',      'Axeltorv 9, 1609 København V'),
  ((select id from cities where slug='koebenhavn'), 'Imperial',     'imperial',    'Ved Vesterport 4, 1612 København V'),
  ((select id from cities where slug='aarhus'),     'Aarhus C',     'aarhus-c',    'Sankt Knuds Torv 15, 8000 Aarhus C'),
  ((select id from cities where slug='odense'),     'Odense',       'odense',      'Kongensgade 35, 5000 Odense C'),
  ((select id from cities where slug='aalborg'),    'Aalborg City', 'aalborg-city','Kennedy Arkaden 1, 9000 Aalborg');

-- 4 sale pr. biograf (Figma "Sal/1" … "Sal/7"). Alle har Bio 1 og Bio 5 (4DX).
-- Den 3. og 4. sal skifter mellem biograferne, så salene varierer: Bio 3 + Bio 7 eller Bio 6 + Bio 4.
insert into halls (cinema_id, name)
select c.id, n.name
from (select id, row_number() over (order by id) as nr from cinemas) c
cross join lateral (values
  ('Bio 1'), ('Bio 5'),
  (case when c.nr % 2 = 1 then 'Bio 3' else 'Bio 6' end),
  (case when c.nr % 2 = 1 then 'Bio 7' else 'Bio 4' end)
) n(name);

-- Sæderne i hver sal - tegnet efter Figma (se seed_hall_seats for tegnene)
select public.seed_hall_seats(h.id, l.layout)
from halls h
join (values
  ('Bio 1', array[
    '..SSSSSSSSSSSSSSSSHH...',
    '..SSSSSSSSSSSSSSSSSSS..',
    '..SSSSSSSSSSSSSSSSSSS..',
    '..SSSSSSSSSSSSSSSSSSS..',
    '..SSSSSSSSSSSSSSSSSSS..',
    '..SSSSSSSSSSSSSSSSSSS..',
    '..SSSSSSSSSSSSSSSSSSS..',
    'SSSSSSS.........SSSSSSS']),
  ('Bio 3', array[
    'SSSSSSSSS',
    'SSSSSSSSS',
    'SSSSSSSSS',
    '.HHSSSSSS']),
  ('Bio 4', array[
    'SSSSSSSSS',
    'SSSSSSSSS',
    'SSSSSSSSS',
    'SSSSSSHH.']),
  ('Bio 5', array[
    'SSSS..SSSS..SSSS',
    'SSSS..SSSS..SSSS',
    'SSSS..SSSS..SSSS',
    'SSSS..SSSS..SSSS',
    'SSSS..SSSS..SSSS',
    'SSSS..SSSS..SSSS',
    'SSSS..SSSS..SSSS',
    'SSSH..HSSH..HSSS']),
  ('Bio 6', array[
    '..SSSSS..',
    'SSSSSSSSS',
    'SSSSSSSSS',
    'SSSSSSSSS',
    '.HHSSSSSS']),
  ('Bio 7', array[
    'SSSSSSSSSSS',
    'SSSSSSSSSSS',
    'SSSSSSSSSSS',
    'SSSSSSSSSHH'])
) l(name, layout) on l.name = h.name;

insert into movies (title, slug, short_description, director, cast_members,
                    genres, age_rating, duration_min, language, status, rating, review_count)
values
  ('Clayface', 'clayface',
   'Efter en ulykke vansiret af en gangster, får filmstjernen Matt Hagen evnen til at forme sin krop som ler.',
   'James Watkins', array['Tom Rhys Harries','Naomi Ackie','David Dencik','Max Minghella','Eddie Marsan'],
   array['Thriller'], '15 år', 108, 'Engelsk tale', 'coming_soon', 5.0, 597),
  ('The Hunger Games: Sunrise on the Reaping', 'sunrise-on-the-reaping', null,
   null, '{}', array['Action','Eventyr'], '15 år', null, 'Engelsk tale', 'now_playing', null, 0);

-- Spilletider de næste 7 dage for Clayface i alle biografer.
-- Salen skifter med dag og tidspunkt, så filmen ikke altid går i den samme sal.
insert into showtimes (movie_id, hall_id, starts_at, price_dkk)
select (select id from movies where slug='clayface'), h.id,
       date_trunc('day', now()) + d * interval '1 day' + t.tid,
       135
from (select id, row_number() over (partition by cinema_id order by id) - 1 as idx from halls) h,
     generate_series(0, 6) d,
     unnest(array[interval '17 hours', interval '19 hours 30 minutes', interval '21 hours 45 minutes'])
       with ordinality t(tid, nr)
where h.idx = (d + t.nr) % 4;

-- Aktuelle film, hvis premiere er mere end 30 dage siden, får en premiere i løbet af de sidste 20 dage.
-- Så har de stadig spilletider (se blokken nedenfor). Kørt i Supabase 20. nov 2026.
update movies
set premiere_date = current_date - (id % 20)::int
where status = 'now_playing' and premiere_date + 29 < current_date;

-- Spilletider for alle aktuelle og kommende film: 30 dage fra premieren.
-- Kl. 17.00 og 21.45 er 2D (135 kr.), kl. 19.30 er 4DX (175 kr.).
-- Tiderne skubbes 5 min pr. film. Salene fordeles bagefter (se blokken nedenfor).
-- Kør den igen efter import af nye film - tider, der allerede findes, springes over.
insert into showtimes (movie_id, hall_id, starts_at, format, price_dkk)
select m.id, h.id,
       ((m.premiere_date + d) + t + (m.id / 4) * interval '5 minutes') at time zone 'Europe/Copenhagen',
       case when t = time '19:30' then '4DX' else '2D' end,
       case when t = time '19:30' then 175 else 135 end
from movies m
join (select id, row_number() over (partition by cinema_id order by id) - 1 as idx from halls) h
  on h.idx = m.id % 4
cross join generate_series(0, 29) d
cross join unnest(array[time '17:00', time '19:30', time '21:45']) t
where m.status in ('now_playing', 'coming_soon')
  and m.premiere_date is not null
  and m.premiere_date + 29 >= current_date
on conflict (hall_id, starts_at) do nothing;

-- Fordel spilletiderne på salene, så salen skifter med dag og klokkeslæt.
-- Film, der starter samtidig i samme biograf, får hver sin sal. Kørt i Supabase 20. nov 2026.
begin;

-- Reglen "én film pr. sal pr. starttid" slås fra, mens vi bytter rundt (ellers fejler byt mellem to sale)
alter table showtimes drop constraint showtimes_hall_id_starts_at_key;

-- Flyt hver spilletid til en sal i samme biograf.
-- Salen skifter med dag + time, og film, der starter samtidig, får hver sin sal.
with ranked as (
  select s.id, s.starts_at, h.cinema_id,
         row_number() over (partition by h.cinema_id, s.starts_at order by s.movie_id, s.id) - 1 as rank_in_slot
  from showtimes s
  join halls h on h.id = s.hall_id
),
cinema_halls as (
  select id as hall_id, cinema_id,
         row_number() over (partition by cinema_id order by id) - 1 as idx,
         count(*) over (partition by cinema_id) as n
  from halls
),
target as (
  select r.id, ch.hall_id
  from ranked r
  join cinema_halls ch
    on ch.cinema_id = r.cinema_id
   and ch.idx = (r.rank_in_slot
                 + extract(doy  from r.starts_at at time zone 'Europe/Copenhagen')::int
                 + extract(hour from r.starts_at at time zone 'Europe/Copenhagen')::int) % ch.n
)
update showtimes s
set hall_id = t.hall_id
from target t
where t.id = s.id
  and s.hall_id <> t.hall_id;

-- Slå reglen til igen (tjekker samtidig, at ingen sal har to film på samme tid)
alter table showtimes add constraint showtimes_hall_id_starts_at_key unique (hall_id, starts_at);

-- Bookede sæder, der hører til den gamle sal, passer ikke længere - de fjernes
delete from booking_seats bs
using showtimes s, seats se
where bs.showtime_id = s.id
  and se.id = bs.seat_id
  and se.hall_id <> s.hall_id;

commit;

-- 3D og 70MM: den sene forestilling (kl. 21.45) bliver 3D eller 70MM for udvalgte film.
-- Kl. 17.00 forbliver 2D og kl. 19.30 forbliver 4DX. 3D koster 155 kr., 70MM koster 165 kr.
-- Filmene findes på deres slug. Tiden er skubbet lidt pr. film, så "efter kl. 21" rammer den sene forestilling.
update showtimes s
set format    = case when m.slug in ('0-0', 'katten-med-hatten', 'den-store-diamantjagt') then '3D' else '70MM' end,
    price_dkk = case when m.slug in ('0-0', 'katten-med-hatten', 'den-store-diamantjagt') then 155 else 165 end
from movies m
where m.id = s.movie_id
  and m.slug in ('0-0', 'katten-med-hatten', 'den-store-diamantjagt', 'sunrise-on-the-reaping', 'rose')
  and extract(hour from s.starts_at at time zone 'Europe/Copenhagen') >= 21;

-- Nye biografer: sale, sæder og spilletider til de biografer, der ikke har nogen spilletider endnu.
-- De gamle biografer røres ikke. Kan køres igen, hvis der kommer flere biografer.
begin;

-- De biografer, der mangler spilletider
create temp table new_cinemas on commit drop as
select c.id from cinemas c
where not exists (select 1 from halls h join showtimes s on s.hall_id = h.id where h.cinema_id = c.id);

-- 1. Fire sale pr. ny biograf (samme fordeling som de andre: Bio 1, Bio 5 og Bio 3 + 7 eller Bio 6 + 4)
insert into halls (cinema_id, name)
select c.id, n.name
from (select id, row_number() over (order by id) as nr from cinemas) c
cross join lateral (values
  ('Bio 1'), ('Bio 5'),
  (case when c.nr % 2 = 1 then 'Bio 3' else 'Bio 6' end),
  (case when c.nr % 2 = 1 then 'Bio 7' else 'Bio 4' end)
) n(name)
where c.id in (select id from new_cinemas)
  and not exists (select 1 from halls h where h.cinema_id = c.id);

-- 2. Sæderne i de nye sale (samme tegninger som de andre sale)
select public.seed_hall_seats(h.id, l.layout)
from halls h
join (values
  ('Bio 1', array[
    '..SSSSSSSSSSSSSSSSHH...',
    '..SSSSSSSSSSSSSSSSSSS..',
    '..SSSSSSSSSSSSSSSSSSS..',
    '..SSSSSSSSSSSSSSSSSSS..',
    '..SSSSSSSSSSSSSSSSSSS..',
    '..SSSSSSSSSSSSSSSSSSS..',
    '..SSSSSSSSSSSSSSSSSSS..',
    'SSSSSSS.........SSSSSSS']),
  ('Bio 3', array[
    'SSSSSSSSS',
    'SSSSSSSSS',
    'SSSSSSSSS',
    '.HHSSSSSS']),
  ('Bio 4', array[
    'SSSSSSSSS',
    'SSSSSSSSS',
    'SSSSSSSSS',
    'SSSSSSHH.']),
  ('Bio 5', array[
    'SSSS..SSSS..SSSS',
    'SSSS..SSSS..SSSS',
    'SSSS..SSSS..SSSS',
    'SSSS..SSSS..SSSS',
    'SSSS..SSSS..SSSS',
    'SSSS..SSSS..SSSS',
    'SSSS..SSSS..SSSS',
    'SSSH..HSSH..HSSS']),
  ('Bio 6', array[
    '..SSSSS..',
    'SSSSSSSSS',
    'SSSSSSSSS',
    'SSSSSSSSS',
    '.HHSSSSSS']),
  ('Bio 7', array[
    'SSSSSSSSSSS',
    'SSSSSSSSSSS',
    'SSSSSSSSSSS',
    'SSSSSSSSSHH'])
) l(name, layout) on l.name = h.name
where h.cinema_id in (select id from new_cinemas)
  and not exists (select 1 from seats s where s.hall_id = h.id);

-- 3. Spilletider: samme opskrift som de andre biografer (30 dage fra premieren, kl. 17.00, 19.30 og 21.45)
insert into showtimes (movie_id, hall_id, starts_at, format, price_dkk)
select m.id, h.id,
       ((m.premiere_date + d) + t + (m.id / 4) * interval '5 minutes') at time zone 'Europe/Copenhagen',
       case when t = time '19:30' then '4DX' else '2D' end,
       case when t = time '19:30' then 175 else 135 end
from movies m
join (select id, cinema_id, row_number() over (partition by cinema_id order by id) - 1 as idx from halls) h
  on h.idx = m.id % 4
cross join generate_series(0, 29) d
cross join unnest(array[time '17:00', time '19:30', time '21:45']) t
where h.cinema_id in (select id from new_cinemas)
  and m.status in ('now_playing', 'coming_soon')
  and m.premiere_date is not null
  and m.premiere_date + 29 >= current_date
on conflict (hall_id, starts_at) do nothing;

-- 4. Fordel de nye spilletider på salene, så salen skifter med dag og klokkeslæt
alter table showtimes drop constraint showtimes_hall_id_starts_at_key;

with ranked as (
  select s.id, s.starts_at, h.cinema_id,
         row_number() over (partition by h.cinema_id, s.starts_at order by s.movie_id, s.id) - 1 as rank_in_slot
  from showtimes s
  join halls h on h.id = s.hall_id
  where h.cinema_id in (select id from new_cinemas)
),
cinema_halls as (
  select id as hall_id, cinema_id,
         row_number() over (partition by cinema_id order by id) - 1 as idx,
         count(*) over (partition by cinema_id) as n
  from halls
),
target as (
  select r.id, ch.hall_id
  from ranked r
  join cinema_halls ch
    on ch.cinema_id = r.cinema_id
   and ch.idx = (r.rank_in_slot
                 + extract(doy  from r.starts_at at time zone 'Europe/Copenhagen')::int
                 + extract(hour from r.starts_at at time zone 'Europe/Copenhagen')::int) % ch.n
)
update showtimes s
set hall_id = t.hall_id
from target t
where t.id = s.id
  and s.hall_id <> t.hall_id;

alter table showtimes add constraint showtimes_hall_id_starts_at_key unique (hall_id, starts_at);

-- 5. 3D og 70MM på den sene forestilling (samme film og priser som i de andre biografer)
update showtimes s
set format    = case when m.slug in ('0-0', 'katten-med-hatten', 'den-store-diamantjagt') then '3D' else '70MM' end,
    price_dkk = case when m.slug in ('0-0', 'katten-med-hatten', 'den-store-diamantjagt') then 155 else 165 end
from movies m
where m.id = s.movie_id
  and m.slug in ('0-0', 'katten-med-hatten', 'den-store-diamantjagt', 'sunrise-on-the-reaping', 'rose')
  and extract(hour from s.starts_at at time zone 'Europe/Copenhagen') >= 21;

commit;


-- Biografsiderne (/biografer): landsdel, billede og praktisk info pr. biograf.
-- Teksterne er hentet fra nfbio.dk/biografer/<slug> (22. nov 2026). Kolonnerne står i create table ovenfor.
-- 2. Landsdel pr. by (som på nfbio.dk/biografer)
update cities set region = 'København'       where slug = 'storkoebenhavn';
update cities set region = 'Jylland'         where slug in ('aalborg', 'aarhus', 'esbjerg', 'herning', 'kolding', 'randers', 'viborg');
update cities set region = 'Sjælland og øer' where slug in ('frederikssund', 'hilleroed', 'koege', 'nykoebingfalster', 'naestved');
update cities set region = 'Fyn'             where slug = 'odense';

-- Byernes midte (til "Brug min placering")
update cities c set latitude = v.lat, longitude = v.lng
from (values
  ('storkoebenhavn', 55.6761, 12.5683), ('aalborg', 57.0488, 9.9217), ('aarhus', 56.1629, 10.2039),
  ('esbjerg', 55.4765, 8.4594), ('frederikssund', 55.8396, 12.0690), ('herning', 56.1393, 8.9738),
  ('hilleroed', 55.9267, 12.3109), ('kolding', 55.4904, 9.4722), ('koege', 55.4580, 12.1821),
  ('nykoebingfalster', 54.7691, 11.8743), ('naestved', 55.2299, 11.7609), ('odense', 55.4038, 10.4024),
  ('randers', 56.4607, 10.0364), ('viborg', 56.4532, 9.4020)
) as v(slug, lat, lng)
where c.slug = v.slug;

-- 3. Samme slug som på nfbio.dk
update cinemas set slug = 'aarhus-bio' where slug = 'aarhus-c';

-- 4. Billede: et af de 9 publikumsbilleder fra Figma (public/biografer)
update cinemas set image_url = '/biografer/publikum-' || (((id - 1) % 9) + 1) || '.jpg';

-- 5. Åbningstider: ens for alle undtagen Reservoir
update cinemas set opening_hours = 'Vi åbner 30 min. før første forestilling. Mandag–søndag (samt helligdage).';
update cinemas set opening_hours = 'Mandag–torsdag: 15.00–23.00. Fredag–søndag: 10.00–23.00.' where slug = 'reservoir';

-- 6. Parkering, tog og bus og e-mail pr. biograf
update cinemas c set parking = v.parking, transport = v.transport, email = v.email
from (values
  ('dagmar-teatret', 'Hos Q-Park Vesterport i Nyropsgade.',
   'S-tog: Vesterport Station og Københavns Hovedbanegård. Metro: Rådhuspladsen og Københavns Hovedbanegård. Regionaltog: Københavns Hovedbanegård.',
   'servicedagmar@nfbio.dk'),
  ('falkoner-bio', 'Parkeringskælderen ved Sylows Allé. Frederiksbergs parkeringsregler gælder.',
   'Metro: Frederiksberg Station. Bus: linje 14, 15 og 18.',
   'servicefalkoner@nfbio.dk'),
  ('fields', '1 times gratis parkering i Field''s p-kælder. Registrerer du din nummerplade på tabletten i biografen, får du 3 timer mere.',
   'Metro og regionaltog: Ørestad Station. Bus: linje 18, 32 og 33.',
   'servicefields@nfbio.dk'),
  ('herlev-bio', '2 timers parkering i stueplan og 4 timer på tagparkeringen. Husk p-skiven.',
   'S-tog: Herlev Station. Bus: linje 5C, 350S og 161.',
   'serviceherlev@nfbio.dk'),
  ('imperial', 'Hos Q-Park Vesterport i Nyropsgade.',
   'S-tog: Vesterport Station og Københavns Hovedbanegård. Metro: Københavns Hovedbanegård og Rådhuspladsen. Regionaltog: Københavns Hovedbanegård.',
   'serviceimperial@nfbio.dk'),
  ('kinopalaeet', 'Betalingsparkering i p-kælderen under Lyngby Storcenter (9 kr. pr. påbegyndt halve time).',
   'S-tog: Ca. 7 minutters gang (500 meter) fra Lyngby Station.',
   'servicelyngby@nfbio.dk'),
  ('nordhavn-bio', 'P-hus Lüders og p-kælderen på Kronløbsøen ligger tæt på.',
   'Metro: Nordhavn St. (M4). S-tog: Nordhavn Station. Bus: linje 14 og 23.',
   'servicenordhavn@nfbio.dk'),
  ('palads', 'Hos Q-Park Vesterport i Nyropsgade.',
   'S-tog: Vesterport Station og Københavns Hovedbanegård. Metro: Rådhuspladsen og Københavns Hovedbanegård. Regionaltog: Københavns Hovedbanegård.',
   'servicepalads@nfbio.dk'),
  ('reservoir', 'I p-kælderen under Caroline Hus ved Bryggernes Plads og Ottilia Jacobsens Plads.',
   'Bus: linje 1A, 8A, 11, 18 og 26. Tog: Carlsberg Station.',
   'service@reservoirkbh.dk'),
  ('taastrup', '4 timers parkering på City 2''s 2.000 p-pladser. Ekstra timer kan fås i biografen.',
   'S-tog og regionaltog: Høje Taastrup Station. Bus: linje 120, 123, 400, 400S og 93N.',
   'servicetaastrup@nfbio.dk'),
  ('waves', 'Gratis parkering i Waves uden tidsbegrænsning. Brug tagparkeringen (indgang L) eller stueparkeringen (indgang F).',
   'S-tog: Hundige Station. Bus: linje 224, 225, 400 og 600S.',
   'servicewaves@nfbio.dk'),
  ('aalborg-city-syd', 'Gratis parkering på p-pladserne ved City Syd.',
   'Bus: linje 1 stopper ved Aalborg Busterminal og ved Bilka på Hobrovej.',
   'serviceaalborgcitysyd@nfbio.dk'),
  ('aalborg-kennedy', 'Arkadens P-hus (indkørsel fra Østre Allé) og p-pladsen øst for Arkaden. Begge koster p-afgift.',
   'Biografen ligger ved siden af Banegården og Busterminalen.',
   'serviceaalborg@nfbio.dk'),
  ('aarhus-bio', 'Parkering i nærheden hos Q-Park og i Bruuns Galleri.',
   'Biografen ligger ca. 200 meter fra gågaden og Banegården.',
   'serviceaarhus@nfbio.dk'),
  ('esbjerg-broen', '4 timers gratis parkering på BROEN Shoppings 600 p-pladser på taget.',
   'Ca. 650 meters gang fra Esbjerg tog- og busstation.',
   'serviceesbjerg@nfbio.dk'),
  ('herning-bio', 'P-pladsen lige bag biografen (Smedegade). 3 timer på hverdage kl. 8–18, ubegrænset i weekenden.',
   'Alle bybusser og tog holder lige uden for døren.',
   'serviceherning@nfbio.dk'),
  ('kolding', '2.500 gratis p-pladser ved Kolding Storcenter. Indgang "Lilla" eller "G" er tættest på biografen.',
   'Ca. 15 minutter i bil fra Kolding Station.',
   'servicekolding@nfbio.dk'),
  ('randers', '3 timers gratis parkering i kommunens p-hus ved Randers Sundhedscenter frem til kl. 18. Gratis fra kl. 18–24.',
   'Ca. 15 minutters gang fra Randers Station.',
   'serviceranders@nfbio.dk'),
  ('troejborg', 'Der kan parkeres i gaderne omkring biografen.',
   'Bus 1A holder lige uden for døren.',
   'servicetroejborg@nfbio.dk'),
  ('viborg', 'Gratis p-pladser ved siden af og bag biografen samt p-kælder ved stadion.',
   null,
   'serviceviborg@nfbio.dk'),
  ('frederikssund', '2 timers gratis parkering i Sillebroens p-anlæg. Registrér din nummerplade på iPad''en i biografen, og få 2 timer mere.',
   'S-tog: Ca. 5 minutters gang fra Frederikssund Station. Bus: linje 310R og 312.',
   'servicefrederikssund@nfbio.dk'),
  ('hillerod-bio', '4 timers gratis parkering i Gallerierne. Indtast din nummerplade på iPad''en i biografen.',
   'S-tog: Ca. 15–20 minutters gang fra Hillerød Station.',
   'servicehilleroed@nfbio.dk'),
  ('koge', 'Betalingsparkering Bag Haverne (ved biografen), på Havnen og ved Torvebyen på hverdage kl. 8–18 og lørdage kl. 8–15.',
   'Bybusser og tog 250 meter fra biografen.',
   'servicekoege@nfbio.dk'),
  ('nykobing-falster', 'Betalingsparkering bag biografen (Slotsbryggen 11) og 3 timers parkering i gaderne omkring.',
   'Ca. 10 minutters gang fra stationen.',
   'servicenykoebingf@nfbio.dk'),
  ('naestved', 'Registrér din nummerplade med QR-koden i biografen, og få 5 timers gratis parkering (Avantpark).',
   'Tog: Ca. 15 minutters gang fra stationen. Bus: Bybussen stopper tæt ved biografen.',
   'servicenaestved@nfbio.dk'),
  ('odense', '201 p-pladser med 4 timers gratis parkering i Banegårdscentret ved Dannebrogsgade (med registrering).',
   'Bus og tog: Odense Station.',
   'serviceodense@nfbio.dk')
) as v(slug, parking, transport, email)
where c.slug = v.slug;


-- Udløbne reservationer slettes automatisk hvert minut (Supabase pg_cron).
-- Så har bookings kun igangværende og betalte køb. Sæderne slettes med (on delete cascade).
create extension if not exists pg_cron;
select cron.schedule(
  'slet-udloebne-reservationer',
  '* * * * *',
  $$delete from public.bookings where status = 'reserved' and reserved_until < now()$$
);


-- Flere aktuelle film: ny premiere og nye spilletider til de aktuelle film, hvis spilletider snart slutter.
-- En aktuel film vises kun på /film, når den har spilletider fra i dag og frem (getNowPlaying),
-- og spilletiderne laves for 30 dage fra premieren. Så film forsvinder, når de 30 dage er gået.
--   1. Aktuelle film, hvis spilletider slutter inden for 20 dage, får premiere 0-9 dage før i dag.
--   2. De får spilletider fra nu og til 30 dage efter den nye premiere, i alle biografer:
--      kl. 17.00 (2D), 19.30 (4DX) og 21.45 (2D, 3D eller 70MM), skubbet 5 min pr. film som før.
--      Hver spilletid kommer i en sal, der er ledig på det tidspunkt (salen skifter med dag og klokkeslæt).
--   Eksisterende spilletider og køb røres ikke. Kør testsalget (nedenfor) bagefter.
do $$
declare
  m       record;
  c       record;
  v_day   date;
  v_time  time;
  v_start timestamptz;
  v_local timestamp;
  v_hall  bigint;
  v_shift int;
begin
  -- Filmene, der skal have ny premiere
  create temp table moved_movies on commit drop as
  select id from movies
  where status = 'now_playing'
    and premiere_date is not null
    and premiere_date + 29 < current_date + 20;

  -- 1. Ny premiere: 0-9 dage før i dag (afhænger af filmens id)
  update movies
  set premiere_date = current_date - (id % 10)::int
  where id in (select id from moved_movies);

  -- 2. Spilletider
  for m in
    select mv.id, mv.slug, mv.premiere_date
    from movies mv
    where mv.id in (select id from moved_movies)
  loop
    for c in select id from cinemas loop
      for v_day in
        select generate_series(greatest(m.premiere_date, current_date), m.premiere_date + 29, interval '1 day')::date
      loop
        foreach v_time in array array[time '17:00', time '19:30', time '21:45'] loop
          v_local := (v_day + v_time) + (m.id / 4) * interval '5 minutes';
          v_start := v_local at time zone 'Europe/Copenhagen';

          continue when v_start <= now();

          -- Har filmen allerede en spilletid i biografen på det tidspunkt? Så springes den over
          continue when exists (
            select 1 from showtimes s join halls h on h.id = s.hall_id
            where s.movie_id = m.id and h.cinema_id = c.id and s.starts_at = v_start
          );

          -- Den første ledige sal. Rækkefølgen skifter med dag og klokkeslæt, så filmen ikke altid går i samme sal
          v_shift := extract(doy from v_local)::int + extract(hour from v_local)::int;
          select h.id into v_hall
          from (
            select id,
                   row_number() over (order by id) - 1 as idx,
                   count(*) over () as n
            from halls where cinema_id = c.id
          ) h
          where not exists (select 1 from showtimes s where s.hall_id = h.id and s.starts_at = v_start)
          order by ((h.idx - v_shift) % h.n + h.n) % h.n
          limit 1;

          continue when v_hall is null;   -- alle sale er optaget

          insert into showtimes (movie_id, hall_id, starts_at, format, price_dkk)
          values (
            m.id, v_hall, v_start,
            case
              when v_time = time '19:30' then '4DX'
              when v_time = time '21:45' and m.slug in ('0-0', 'katten-med-hatten', 'den-store-diamantjagt') then '3D'
              when v_time = time '21:45' and m.slug in ('sunrise-on-the-reaping', 'rose') then '70MM'
              else '2D'
            end,
            case
              when v_time = time '19:30' then 175
              when v_time = time '21:45' and m.slug in ('0-0', 'katten-med-hatten', 'den-store-diamantjagt') then 155
              when v_time = time '21:45' and m.slug in ('sunrise-on-the-reaping', 'rose') then 165
              else 135
            end
          );
        end loop;
      end loop;
    end loop;
  end loop;
end $$;


-- Testdata: "Udsolgt" og "Få pladser" på spilletiderne.
-- Kører for nogle få dage ad gangen (fra_dag og til_dag øverst), ellers giver SQL Editor timeout.
-- Kør det flere gange: 0-5, 5-10, 10-15 osv. (dag 0 = i dag).
-- Sletter først de gamle testkøb (guest_email = 'testsalg@example.com' - sæderne slettes med) i de dage,
-- og laver så nye, betalte testkøb til forestillingerne:
--   ca. 10 % bliver udsolgt (rød), ca. 20 % får få pladser (gul, 9-18 % ledige), resten er 10-59 % solgt (grøn).
-- Testsalget følger samme regel som sædevalget (lib/seat-rules.js): grupper på 1-6 personer sidder samlet,
-- og der efterlades aldrig ét ledigt sæde alene. Midterrækkerne fyldes først.
-- Kør scriptet igen, når datoerne er gået forbi. Jeres egne køb røres ikke - testsalget fylder op omkring dem.
do $$
declare
  fra_dag     int := 0;   -- første dag (0 = i dag)
  til_dag     int := 5;   -- til (men ikke med) denne dag
  st          record;
  seg         record;
  v_ids       bigint[];   -- sæderne i ét stykke (ledige sæder side om side i samme række)
  v_chosen    bigint[];   -- de sæder, testsalget køber til forestillingen
  v_total     int;
  v_want      int;        -- hvor mange sæder der mangler at blive solgt
  v_roll      int;
  v_share     numeric;
  v_gapchance numeric;    -- chancen for et mellemrum mellem grupperne
  v_center    numeric;
  v_len       int;
  v_pos       int;
  v_group     int;
  v_gap       int;
  v_booking   uuid;
begin
  -- 1. Slet de gamle testkøb i de dage
  delete from bookings b
  using showtimes s
  where s.id = b.showtime_id
    and b.guest_email = 'testsalg@example.com'
    and s.starts_at >= current_date + fra_dag
    and s.starts_at < current_date + til_dag;

  -- 2. Hver forestilling i de dage, der ikke er startet endnu
  for st in
    select s.id, s.hall_id, s.price_dkk
    from showtimes s
    where s.starts_at > now()
      and s.starts_at >= current_date + fra_dag
      and s.starts_at < current_date + til_dag
  loop
    -- roll (0-99) bestemmer, hvor fuld salen bliver
    v_roll := abs(hashtext('fill-' || st.id)) % 100;
    v_share := case
                 when v_roll < 10 then 1.0                           -- udsolgt
                 when v_roll < 30 then 0.82 + (v_roll % 10) / 100.0  -- få pladser
                 else 0.10 + (v_roll % 50) / 100.0                   -- ledige pladser
               end;

    select count(*), (min(row_number) + max(row_number)) / 2.0
      into v_total, v_center
      from seats where hall_id = st.hall_id;

    v_want := ceil(v_total * v_share)::int
            - (select count(*) from booking_seats where showtime_id = st.id)::int;
    v_chosen := '{}';

    if v_roll < 10 then
      -- Udsolgt: alle ledige sæder
      select coalesce(array_agg(se.id), '{}') into v_chosen
      from seats se
      where se.hall_id = st.hall_id
        and not exists (select 1 from booking_seats bs where bs.showtime_id = st.id and bs.seat_id = se.id);
    else
      -- Runde 1 med mellemrum mellem grupperne, runde 2 fylder op uden mellemrum
      for v_pass in 1..2 loop
        exit when v_want <= 0;
        v_gapchance := case when v_pass = 1 then 1 - v_share else 0 end;

        -- Stykkerne af ledige sæder, midterrækkerne først (med lidt tilfældighed)
        for seg in
          select array_agg(x.id order by x.col) as ids
          from (
            select se.id, se.row_number as r, se.col,
                   se.col - row_number() over (partition by se.row_number order by se.col) as grp
            from seats se
            where se.hall_id = st.hall_id
              and not (se.id = any (v_chosen))
              and not exists (select 1 from booking_seats bs where bs.showtime_id = st.id and bs.seat_id = se.id)
          ) x
          group by x.r, x.grp
          order by abs(x.r - v_center) + random() * 3
        loop
          exit when v_want <= 0;
          v_ids := seg.ids;
          v_len := array_length(v_ids, 1);

          -- Ledige sæder før den første gruppe: 0 eller mindst 2
          v_pos := 0;
          if random() < v_gapchance then
            v_pos := 2 + floor(random() * 3)::int;
          end if;
          if v_len - v_pos = 1 then
            v_pos := v_len;
          end if;

          while v_pos < v_len and v_want > 0 loop
            -- En gruppe på 1-6 personer (oftest 2)
            v_group := (array[1, 2, 2, 2, 2, 3, 3, 4, 4, 5, 6])[1 + floor(random() * 11)::int];
            v_group := least(v_group, v_want, v_len - v_pos);

            -- Ville der blive ét sæde tilbage i stykket? Så gør gruppen én mindre eller én større
            if v_len - v_pos - v_group = 1 then
              if v_group >= 2 then
                v_group := v_group - 1;
              elsif v_want >= 2 then
                v_group := 2;
              else
                exit;
              end if;
            end if;

            v_chosen := v_chosen || v_ids[v_pos + 1 : v_pos + v_group];
            v_want := v_want - v_group;
            v_pos := v_pos + v_group;

            -- Mellemrum til næste gruppe: 0 eller mindst 2 (og aldrig så der bliver ét sæde tilbage)
            if random() < v_gapchance then
              v_gap := 2 + floor(random() * 3)::int;
              if v_len - v_pos - v_gap = 1 then
                v_gap := v_gap + 1;
              end if;
              v_pos := v_pos + v_gap;
            end if;
          end loop;
        end loop;
      end loop;
    end if;

    -- 3. Ét betalt testkøb pr. forestilling med alle sæderne
    if coalesce(array_length(v_chosen, 1), 0) > 0 then
      v_booking := gen_random_uuid();

      insert into bookings (id, showtime_id, guest_email, guest_name, status, reserved_until,
                            payment_method, total_dkk, ticket_code)
      values (v_booking, st.id, 'testsalg@example.com', 'Testsalg', 'paid', now(),
              'mobilepay', st.price_dkk * array_length(v_chosen, 1),
              'TEST-' || upper(substr(md5(v_booking::text), 1, 12)));

      insert into booking_seats (booking_id, showtime_id, seat_id)
      select v_booking, st.id, unnest(v_chosen);
    end if;
  end loop;
end $$;
