-- =====================================================================
--  Satzbuch – Datenbankschema für Supabase
-- ---------------------------------------------------------------------
--  Komplett in den Supabase SQL-Editor kopieren und auf "Run" klicken.
--  Das Skript ist wiederholbar: Ein erneutes Ausführen legt nichts
--  doppelt an und löscht keine Daten.
--
--  Sicherheit: Alle Tabellen haben Row Level Security (RLS). Jeder
--  angemeldete Nutzer sieht und ändert ausschließlich seine eigenen
--  Daten. Globale Standard-Übungen (owner_id = NULL) sind für alle
--  angemeldeten Nutzer lesbar, aber von niemandem über die App änderbar.
-- =====================================================================


-- ---------------------------------------------------------------------
--  1. Tabellen
-- ---------------------------------------------------------------------

create table if not exists public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  display_name  text not null
                check (char_length(btrim(display_name)) between 1 and 40),
  weekly_goal   smallint not null default 3
                check (weekly_goal between 1 and 7),
  created_at    timestamptz not null default now()
);

create table if not exists public.exercises (
  id             uuid primary key default gen_random_uuid(),
  name           text not null
                 check (char_length(btrim(name)) between 1 and 60),
  muscle_group   text not null
                 check (muscle_group in ('Brust', 'Rücken', 'Beine', 'Schultern', 'Arme', 'Core', 'Sonstiges')),
  -- Bei Körpergewichtsübungen (Klimmzüge, Dips …) bedeutet weight_kg das Zusatzgewicht.
  is_bodyweight  boolean not null default false,
  -- NULL = globale Standard-Übung, sonst eigene Übung des Nutzers
  owner_id       uuid references auth.users (id) on delete cascade,
  created_at     timestamptz not null default now()
);

create table if not exists public.workouts (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  date         date not null default current_date,
  notes        text check (notes is null or char_length(notes) <= 2000),
  started_at   timestamptz,
  finished_at  timestamptz,
  created_at   timestamptz not null default now(),
  -- Wird vom zusammengesetzten Fremdschlüssel in workout_sets benötigt.
  constraint workouts_id_user_key unique (id, user_id)
);

create table if not exists public.workout_sets (
  id           uuid primary key default gen_random_uuid(),
  workout_id   uuid not null,
  user_id      uuid not null references auth.users (id) on delete cascade,
  -- Kein CASCADE: Eine Übung mit Sätzen kann nicht gelöscht werden,
  -- damit kein Trainingsverlauf verloren geht.
  exercise_id  uuid not null references public.exercises (id),
  set_number   integer not null check (set_number between 1 and 100),
  weight_kg    numeric(6, 2) not null default 0
               check (weight_kg >= 0 and weight_kg < 1000),
  reps         integer not null check (reps between 1 and 999),
  rpe          numeric(3, 1) check (rpe is null or rpe between 1 and 10),
  created_at   timestamptz not null default now(),
  -- Garantiert auf Datenbankebene: Ein Satz gehört immer zu einem
  -- Training DESSELBEN Nutzers. Löscht man das Training, verschwinden
  -- seine Sätze mit.
  constraint workout_sets_workout_fkey
    foreign key (workout_id, user_id)
    references public.workouts (id, user_id)
    on delete cascade
);


-- ---------------------------------------------------------------------
--  2. Indizes
-- ---------------------------------------------------------------------

create index if not exists workouts_user_date_idx
  on public.workouts (user_id, date desc);

create index if not exists workout_sets_workout_idx
  on public.workout_sets (workout_id, set_number);

create index if not exists workout_sets_user_exercise_idx
  on public.workout_sets (user_id, exercise_id, created_at);

create index if not exists workout_sets_exercise_idx
  on public.workout_sets (exercise_id);

create index if not exists exercises_owner_idx
  on public.exercises (owner_id);

-- Keine doppelten Namen: global eindeutig bzw. pro Nutzer eindeutig
create unique index if not exists exercises_global_name_uidx
  on public.exercises (lower(name)) where owner_id is null;

create unique index if not exists exercises_owner_name_uidx
  on public.exercises (owner_id, lower(name)) where owner_id is not null;


-- ---------------------------------------------------------------------
--  3. Profil automatisch beim Registrieren anlegen
-- ---------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    left(
      coalesce(
        nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
        nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
        'Athlet'
      ),
      40
    )
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Profile für Nutzer nachtragen, die sich vor diesem Skript registriert haben
insert into public.profiles (id, display_name)
select
  u.id,
  left(
    coalesce(
      nullif(btrim(u.raw_user_meta_data ->> 'display_name'), ''),
      nullif(split_part(coalesce(u.email, ''), '@', 1), ''),
      'Athlet'
    ),
    40
  )
from auth.users u
on conflict (id) do nothing;


-- ---------------------------------------------------------------------
--  4. Zugriffsrechte
--     Nicht angemeldete Besucher (anon) bekommen gar nichts.
--     Angemeldete Nutzer bekommen nur die nötigen Rechte; was davon
--     erlaubt ist, entscheiden die RLS-Regeln unten Zeile für Zeile.
-- ---------------------------------------------------------------------

revoke all on public.profiles, public.exercises, public.workouts, public.workout_sets
  from anon, authenticated;

grant select, update
  on public.profiles to authenticated;

grant select, insert, update, delete
  on public.exercises, public.workouts, public.workout_sets to authenticated;


-- ---------------------------------------------------------------------
--  5. Row Level Security
--     (select auth.uid()) statt auth.uid(): wird nur einmal pro Abfrage
--     ausgewertet und ist dadurch deutlich schneller.
-- ---------------------------------------------------------------------

alter table public.profiles     enable row level security;
alter table public.exercises    enable row level security;
alter table public.workouts     enable row level security;
alter table public.workout_sets enable row level security;

-- profiles: nur das eigene Profil lesen und ändern.
-- Anlegen passiert ausschließlich per Trigger, Löschen mit dem Konto.
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- exercises: globale + eigene lesen, nur eigene anlegen/ändern/löschen.
drop policy if exists exercises_select on public.exercises;
create policy exercises_select on public.exercises
  for select to authenticated
  using (owner_id is null or owner_id = (select auth.uid()));

drop policy if exists exercises_insert_own on public.exercises;
create policy exercises_insert_own on public.exercises
  for insert to authenticated
  with check (owner_id = (select auth.uid()));

drop policy if exists exercises_update_own on public.exercises;
create policy exercises_update_own on public.exercises
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists exercises_delete_own on public.exercises;
create policy exercises_delete_own on public.exercises
  for delete to authenticated
  using (owner_id = (select auth.uid()));

-- workouts: nur eigene.
drop policy if exists workouts_select_own on public.workouts;
create policy workouts_select_own on public.workouts
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists workouts_insert_own on public.workouts;
create policy workouts_insert_own on public.workouts
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists workouts_update_own on public.workouts;
create policy workouts_update_own on public.workouts
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists workouts_delete_own on public.workouts;
create policy workouts_delete_own on public.workouts
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- workout_sets: nur eigene. Beim Anlegen und Ändern muss zusätzlich
-- das Training dem Nutzer gehören und die Übung für ihn sichtbar sein
-- (global oder eigene).
drop policy if exists workout_sets_select_own on public.workout_sets;
create policy workout_sets_select_own on public.workout_sets
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists workout_sets_insert_own on public.workout_sets;
create policy workout_sets_insert_own on public.workout_sets
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.workouts w
      where w.id = workout_id and w.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.exercises e
      where e.id = exercise_id
        and (e.owner_id is null or e.owner_id = (select auth.uid()))
    )
  );

drop policy if exists workout_sets_update_own on public.workout_sets;
create policy workout_sets_update_own on public.workout_sets
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.workouts w
      where w.id = workout_id and w.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.exercises e
      where e.id = exercise_id
        and (e.owner_id is null or e.owner_id = (select auth.uid()))
    )
  );

drop policy if exists workout_sets_delete_own on public.workout_sets;
create policy workout_sets_delete_own on public.workout_sets
  for delete to authenticated
  using (user_id = (select auth.uid()));


-- ---------------------------------------------------------------------
--  6. Standard-Übungen (global, für alle lesbar)
-- ---------------------------------------------------------------------

insert into public.exercises (name, muscle_group, is_bodyweight) values
  -- Brust
  ('Bankdrücken',                 'Brust',     false),
  ('Schrägbankdrücken',           'Brust',     false),
  ('Kurzhantel-Bankdrücken',      'Brust',     false),
  ('Butterfly',                   'Brust',     false),
  ('Dips',                        'Brust',     true),
  ('Liegestütze',                 'Brust',     true),
  -- Rücken
  ('Kreuzheben',                  'Rücken',    false),
  ('Klimmzüge',                   'Rücken',    true),
  ('Latziehen',                   'Rücken',    false),
  ('Langhantelrudern',            'Rücken',    false),
  ('Kurzhantelrudern',            'Rücken',    false),
  ('Kabelrudern',                 'Rücken',    false),
  ('Rückenstrecker',              'Rücken',    true),
  -- Beine
  ('Kniebeuge',                   'Beine',     false),
  ('Beinpresse',                  'Beine',     false),
  ('Rumänisches Kreuzheben',      'Beine',     false),
  ('Ausfallschritte',             'Beine',     false),
  ('Beinstrecker',                'Beine',     false),
  ('Beinbeuger',                  'Beine',     false),
  ('Wadenheben',                  'Beine',     false),
  ('Hip Thrust',                  'Beine',     false),
  -- Schultern
  ('Schulterdrücken',             'Schultern', false),
  ('Kurzhantel-Schulterdrücken',  'Schultern', false),
  ('Seitheben',                   'Schultern', false),
  ('Face Pulls',                  'Schultern', false),
  ('Reverse Butterfly',           'Schultern', false),
  -- Arme
  ('Bizepscurls',                 'Arme',      false),
  ('Kurzhantel-Curls',            'Arme',      false),
  ('Hammercurls',                 'Arme',      false),
  ('Trizepsdrücken am Kabel',     'Arme',      false),
  ('French Press',                'Arme',      false),
  ('Enges Bankdrücken',           'Arme',      false),
  -- Core
  ('Crunches',                    'Core',      true),
  ('Hängendes Beinheben',         'Core',      true),
  ('Kabel-Crunch',                'Core',      false),
  ('Bauchroller',                 'Core',      true)
on conflict do nothing;


-- ---------------------------------------------------------------------
--  7. Profil: Pausenzeit, Körpergewicht, ausgeblendete Übungen
-- ---------------------------------------------------------------------

alter table public.profiles
  add column if not exists rest_seconds smallint not null default 210
    constraint profiles_rest_seconds_check check (rest_seconds between 0 and 900),
  add column if not exists body_weight_kg numeric(5, 2)
    constraint profiles_body_weight_check check (body_weight_kg is null or body_weight_kg between 20 and 400),
  add column if not exists hidden_exercise_ids uuid[] not null default '{}'
    constraint profiles_hidden_exercises_check check (cardinality(hidden_exercise_ids) <= 500);

-- Ändern dürfen Nutzer ihr Profil bereits (Regel profiles_update_own) –
-- das gilt automatisch auch für die neuen Spalten.


-- ---------------------------------------------------------------------
--  8. Push-Mitteilungen am Ende der Satzpause
--
--  Ablauf: Beim Start einer Pause meldet die App „in N Sekunden“
--  (schedule_rest_push). Ein Cron-Job schaut alle 5 Sekunden nach
--  abgelaufenen Pausen und ruft für jede die Edge Function „rest-push“
--  mit einem Einmal-Token auf. Die Function tauscht den Token gegen die
--  Geräteadressen des Nutzers (claim_rest_push) und schickt die
--  Mitteilung über Apple/Google an das Handy.
--
--  Sicherheit: Die Tabellen liegen im Schema „private“, das die API
--  nicht anbietet. Die App kommt nur über die Funktionen unten heran,
--  und die arbeiten ausschließlich mit den Daten des angemeldeten
--  Nutzers. Ein service_role-Key wird nirgends gebraucht.
-- ---------------------------------------------------------------------

-- Erweiterungen nur anlegen, wenn sie fehlen (Supabase richtet die
-- Rechte dafür beim Anlegen selbst ein)
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_net') then
    create extension pg_net with schema extensions;
  end if;
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    create extension pg_cron with schema pg_catalog;
  end if;
end;
$$;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.settings (
  key    text primary key,
  value  text not null
);

-- Geräte, die Mitteilungen bekommen (eine Zeile pro Gerät/Browser)
create table if not exists private.push_subscriptions (
  endpoint    text primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  p256dh      text not null,
  auth        text not null,
  created_at  timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx
  on private.push_subscriptions (user_id);

-- Laufende Pause pro Nutzer
create table if not exists private.rest_timers (
  user_id        uuid primary key references auth.users (id) on delete cascade,
  fire_at        timestamptz not null,
  token          uuid not null default gen_random_uuid(),
  dispatched_at  timestamptz,
  claimed_at     timestamptz
);
create unique index if not exists rest_timers_token_idx
  on private.rest_timers (token);
create index if not exists rest_timers_due_idx
  on private.rest_timers (fire_at) where dispatched_at is null;

alter table private.settings           enable row level security;
alter table private.push_subscriptions enable row level security;
alter table private.rest_timers        enable row level security;
revoke all on private.settings, private.push_subscriptions, private.rest_timers
  from public, anon, authenticated;


-- Gerät registrieren. Meldet sich auf einem Gerät jemand anderes an,
-- wandert das Gerät zu dessen Konto.
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'Nicht angemeldet' using errcode = '42501';
  end if;
  -- Nur echte Push-Dienste (Apple, Google, Mozilla, Microsoft) zulassen
  if p_endpoint is null
     or char_length(p_endpoint) > 1000
     or p_endpoint !~ '^https://([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)/'
  then
    raise exception 'Unbekannter Push-Dienst' using errcode = '22023';
  end if;
  if p_p256dh is null or p_p256dh !~ '^[A-Za-z0-9_=-]{80,100}$'
     or p_auth is null or p_auth !~ '^[A-Za-z0-9_=-]{16,32}$'
  then
    raise exception 'Ungültige Schlüssel' using errcode = '22023';
  end if;

  insert into private.push_subscriptions (endpoint, user_id, p256dh, auth)
  values (p_endpoint, uid, p_p256dh, p_auth)
  on conflict (endpoint) do update
    set user_id = excluded.user_id,
        p256dh = excluded.p256dh,
        auth = excluded.auth,
        created_at = now();

  -- Höchstens 10 Geräte pro Nutzer, die ältesten fallen raus
  delete from private.push_subscriptions s
  where s.user_id = uid
    and s.endpoint not in (
      select s2.endpoint from private.push_subscriptions s2
      where s2.user_id = uid
      order by s2.created_at desc
      limit 10
    );
end;
$$;

create or replace function public.delete_push_subscription(p_endpoint text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.push_subscriptions
  where endpoint = p_endpoint and user_id = (select auth.uid());
$$;

-- Pause starten oder ändern: Mitteilung in p_seconds Sekunden
create or replace function public.schedule_rest_push(p_seconds integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'Nicht angemeldet' using errcode = '42501';
  end if;
  if p_seconds is null or p_seconds < 1 or p_seconds > 1800 then
    raise exception 'Ungültige Pausenlänge' using errcode = '22023';
  end if;
  insert into private.rest_timers (user_id, fire_at, token, dispatched_at, claimed_at)
  values (uid, now() + make_interval(secs => p_seconds), gen_random_uuid(), null, null)
  on conflict (user_id) do update
    set fire_at = excluded.fire_at,
        token = excluded.token,
        dispatched_at = null,
        claimed_at = null;
end;
$$;

-- Pause beendet oder übersprungen: keine Mitteilung schicken
create or replace function public.cancel_rest_push()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.rest_timers where user_id = (select auth.uid());
$$;

-- Für die Edge Function: Einmal-Token gegen die Geräte des Nutzers
-- tauschen. Gilt nur einmal und nur in der ersten Minute nach dem
-- Versand durch den Cron-Job – ohne gültigen Token kommt nichts zurück.
create or replace function public.claim_rest_push(p_token uuid)
returns table (endpoint text, p256dh text, auth text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid;
begin
  update private.rest_timers r
     set claimed_at = now()
   where r.token = p_token
     and r.dispatched_at is not null
     and r.claimed_at is null
     and r.dispatched_at > now() - interval '1 minute'
  returning r.user_id into uid;

  if uid is null then
    return;
  end if;

  return query
    select s.endpoint, s.p256dh, s.auth
    from private.push_subscriptions s
    where s.user_id = uid;
end;
$$;

-- Für die Edge Function: Gerät entfernen, das der Push-Dienst nicht mehr
-- kennt (z. B. App gelöscht). Nur mit frisch eingelöstem Token.
create or replace function public.drop_push_subscription(p_token uuid, p_endpoint text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.push_subscriptions s
  using private.rest_timers r
  where r.token = p_token
    and r.claimed_at > now() - interval '5 minutes'
    and s.user_id = r.user_id
    and s.endpoint = p_endpoint;
$$;

-- Wird vom Cron-Job alle 5 Sekunden aufgerufen
create or replace function private.dispatch_rest_pushes()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  fn_url text;
  t record;
  sent integer := 0;
begin
  select s.value into fn_url from private.settings s where s.key = 'rest_push_url';
  if fn_url is null then
    return 0;
  end if;

  for t in
    update private.rest_timers r
       set dispatched_at = now()
     where r.dispatched_at is null
       and r.fire_at <= now()
       and r.fire_at > now() - interval '2 minutes'
       and exists (select 1 from private.push_subscriptions s where s.user_id = r.user_id)
    returning r.token
  loop
    perform net.http_post(
      url := fn_url,
      body := jsonb_build_object('token', t.token),
      headers := jsonb_build_object('Content-Type', 'application/json'),
      timeout_milliseconds := 15000
    );
    sent := sent + 1;
  end loop;

  delete from private.rest_timers where fire_at < now() - interval '15 minutes';
  return sent;
end;
$$;

revoke all on function public.save_push_subscription(text, text, text) from public, anon;
revoke all on function public.delete_push_subscription(text)          from public, anon;
revoke all on function public.schedule_rest_push(integer)             from public, anon;
revoke all on function public.cancel_rest_push()                      from public, anon;
grant execute on function
  public.save_push_subscription(text, text, text),
  public.delete_push_subscription(text),
  public.schedule_rest_push(integer),
  public.cancel_rest_push()
  to authenticated;

revoke all on function public.claim_rest_push(uuid)              from public;
revoke all on function public.drop_push_subscription(uuid, text) from public;
grant execute on function
  public.claim_rest_push(uuid),
  public.drop_push_subscription(uuid, text)
  to anon, authenticated;

revoke all on function private.dispatch_rest_pushes() from public, anon, authenticated;

-- Cron-Jobs (gleicher Name = wird beim erneuten Ausführen nur aktualisiert)
select cron.schedule('satzbuch-rest-push', '5 seconds', $$select private.dispatch_rest_pushes()$$);
select cron.schedule(
  'satzbuch-cron-cleanup',
  '23 4 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '2 days'$$
);

-- API über die Änderungen informieren
notify pgrst, 'reload schema';


-- ---------------------------------------------------------------------
--  9. Adresse der Edge Function für die Push-Mitteilungen
--     Erst ausführen, wenn die Function „rest-push“ veröffentlicht ist
--     (siehe SETUP.md). DEIN-PROJEKT durch die eigene Projekt-ID ersetzen.
-- ---------------------------------------------------------------------

-- insert into private.settings (key, value)
-- values ('rest_push_url', 'https://DEIN-PROJEKT.supabase.co/functions/v1/rest-push')
-- on conflict (key) do update set value = excluded.value;


-- ---------------------------------------------------------------------
--  10. Laufen: nachträglich eingetragene Läufe
--
--  Gespeichert werden nur Messwerte in festen Einheiten (Meter, Sekunden),
--  keine abgeleiteten Größen: Pace, Distanzklasse und die bereinigte Pace
--  berechnet die App. So bleiben alte Läufe korrekt, wenn sich das
--  Rechenmodell verbessert.
-- ---------------------------------------------------------------------

create table if not exists public.runs (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users (id) on delete cascade,
  date              date not null default current_date,
  -- Strecke in Metern (100 m bis 300 km)
  distance_m        integer not null
                    check (distance_m between 100 and 300000),
  -- Zeit in Sekunden (30 s bis 48 h)
  duration_s        integer not null
                    check (duration_s between 30 and 172800),
  -- Höhenmeter bergauf (optional)
  elevation_gain_m  integer
                    check (elevation_gain_m is null or elevation_gain_m between 0 and 10000),
  -- Durchschnittspuls (optional)
  avg_heart_rate    smallint
                    check (avg_heart_rate is null or avg_heart_rate between 30 and 240),
  -- Anstrengung 1–10 (optional, wie RPE bei den Sätzen)
  rpe               numeric(3, 1)
                    check (rpe is null or rpe between 1 and 10),
  -- Art: locker, Tempo, Intervalle, Wettkampf
  kind              text not null default 'easy'
                    check (kind in ('easy', 'tempo', 'interval', 'race')),
  notes             text
                    check (notes is null or char_length(notes) <= 2000),
  created_at        timestamptz not null default now(),
  -- Tippfehler abfangen: schneller als 1:30 min/km oder langsamer als 60 min/km gibt es nicht
  constraint runs_pace_check check (
    duration_s::bigint * 1000 >= distance_m::bigint * 90
    and duration_s::bigint * 1000 <= distance_m::bigint * 3600
  )
);

create index if not exists runs_user_date_idx
  on public.runs (user_id, date desc);

-- Rechte: nur angemeldete Nutzer, und die nur über die RLS-Regeln unten
revoke all on public.runs from anon, authenticated;
grant select, insert, update, delete on public.runs to authenticated;

alter table public.runs enable row level security;

-- runs: nur eigene Läufe lesen, anlegen, ändern und löschen
drop policy if exists runs_select_own on public.runs;
create policy runs_select_own on public.runs
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists runs_insert_own on public.runs;
create policy runs_insert_own on public.runs
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists runs_update_own on public.runs;
create policy runs_update_own on public.runs
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists runs_delete_own on public.runs;
create policy runs_delete_own on public.runs
  for delete to authenticated
  using (user_id = (select auth.uid()));



-- ---------------------------------------------------------------------
--  11. Feed: Freunde, Beiträge, Likes, Kommentare
--
--  Sicherheit: Freunde sehen NIE deine Trainings-, Satz- oder Lauf-
--  Tabellen, sondern nur die Zusammenfassung, die du als Beitrag teilst.
--  Freundschaften, Likes, Kommentare und Mitteilungen liegen im Schema
--  „private“ (für die API unsichtbar); die App erreicht sie nur über die
--  Funktionen unten, die jeweils prüfen, ob ihr befreundet seid.
-- ---------------------------------------------------------------------

alter table public.profiles
  add column if not exists share_mode text
    constraint profiles_share_mode_check check (share_mode in ('auto', 'manual')),
  add column if not exists notify_social boolean not null default true;

-- Beiträge: Zusammenfassung genau eines Trainings oder Laufs.
-- Wird das Training/der Lauf gelöscht, verschwindet der Beitrag mit.
create table if not exists public.posts (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  workout_id     uuid references public.workouts (id) on delete cascade,
  run_id         uuid references public.runs (id) on delete cascade,
  activity_date  date not null,
  summary        jsonb not null
                 check (jsonb_typeof(summary) = 'object' and octet_length(summary::text) <= 8000),
  caption        text
                 check (caption is null or char_length(caption) <= 300),
  created_at     timestamptz not null default now(),
  constraint posts_one_activity check ((workout_id is null) <> (run_id is null))
);
create unique index if not exists posts_workout_idx on public.posts (workout_id) where workout_id is not null;
create unique index if not exists posts_run_idx on public.posts (run_id) where run_id is not null;
create index if not exists posts_user_created_idx on public.posts (user_id, created_at desc);

revoke all on public.posts from anon, authenticated;
grant select, insert, update, delete on public.posts to authenticated;
alter table public.posts enable row level security;

-- Direkt (für die Offline-Synchronisierung) nur die eigenen Beiträge;
-- die Beiträge von Freunden liefert get_feed().
drop policy if exists posts_select_own on public.posts;
create policy posts_select_own on public.posts
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists posts_insert_own on public.posts;
create policy posts_insert_own on public.posts
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (workout_id is null or exists (
      select 1 from public.workouts w where w.id = workout_id and w.user_id = (select auth.uid())))
    and (run_id is null or exists (
      select 1 from public.runs r where r.id = run_id and r.user_id = (select auth.uid())))
  );

drop policy if exists posts_update_own on public.posts;
create policy posts_update_own on public.posts
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (workout_id is null or exists (
      select 1 from public.workouts w where w.id = workout_id and w.user_id = (select auth.uid())))
    and (run_id is null or exists (
      select 1 from public.runs r where r.id = run_id and r.user_id = (select auth.uid())))
  );

drop policy if exists posts_delete_own on public.posts;
create policy posts_delete_own on public.posts
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- Freundschaften (gegenseitig, als Paar mit user_a < user_b gespeichert)
create table if not exists private.friendships (
  user_a      uuid not null references auth.users (id) on delete cascade,
  user_b      uuid not null references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (user_a, user_b),
  constraint friendships_order check (user_a < user_b)
);
create index if not exists friendships_b_idx on private.friendships (user_b);

-- Persönlicher Freundes-Code (8 Zeichen ohne Verwechslungsgefahr)
create table if not exists private.friend_codes (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  code        text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{8}$'),
  created_at  timestamptz not null default now()
);

create table if not exists private.post_likes (
  post_id     uuid not null references public.posts (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index if not exists post_likes_user_idx on private.post_likes (user_id);

create table if not exists private.post_comments (
  id          uuid primary key default gen_random_uuid(),
  post_id     uuid not null references public.posts (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  body        text not null check (char_length(btrim(body)) between 1 and 500),
  created_at  timestamptz not null default now()
);
create index if not exists post_comments_post_idx on private.post_comments (post_id, created_at);
create index if not exists post_comments_user_idx on private.post_comments (user_id);

-- Ausgehende Mitteilungen (Like, Kommentar, neuer Freund) – werden wie die
-- Pausen-Mitteilung per Cron-Job und Edge Function verschickt
create table if not exists private.notifications (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  title          text not null,
  body           text not null,
  url            text not null default '#/feed',
  dedupe         text,
  token          uuid not null default gen_random_uuid() unique,
  created_at     timestamptz not null default now(),
  dispatched_at  timestamptz,
  claimed_at     timestamptz
);
create unique index if not exists notifications_dedupe_idx on private.notifications (dedupe) where dedupe is not null;
create index if not exists notifications_due_idx on private.notifications (created_at) where dispatched_at is null;

alter table private.friendships   enable row level security;
alter table private.friend_codes  enable row level security;
alter table private.post_likes    enable row level security;
alter table private.post_comments enable row level security;
alter table private.notifications enable row level security;
revoke all on private.friendships, private.friend_codes, private.post_likes, private.post_comments, private.notifications
  from public, anon, authenticated;


-- ---------- Hilfsfunktionen ----------

create or replace function private.are_friends(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from private.friendships f
    where f.user_a = least(a, b) and f.user_b = greatest(a, b)
  );
$$;

create or replace function private.can_see_post(p_post uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.posts p
    where p.id = p_post
      and (p.user_id = p_user or private.are_friends(p.user_id, p_user))
  );
$$;

create or replace function private.display_name(p_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select pr.display_name from public.profiles pr where pr.id = p_user), 'Jemand');
$$;

create or replace function private.new_friend_code()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  b bytea;
  c text;
begin
  loop
    b := extensions.gen_random_bytes(8);
    c := '';
    for i in 0..7 loop
      c := c || substr(alphabet, (get_byte(b, i) % 32) + 1, 1);
    end loop;
    exit when not exists (select 1 from private.friend_codes f where f.code = c);
  end loop;
  return c;
end;
$$;

create or replace function private.normalize_code(p_code text)
returns text
language sql
immutable
set search_path = ''
as $$
  select upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
$$;

-- Mitteilung vormerken – nur wenn gewünscht und ein Gerät angemeldet ist
create or replace function private.notify(p_user uuid, p_title text, p_body text, p_url text, p_dedupe text default null)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into private.notifications (user_id, title, body, url, dedupe)
  select p_user, left(p_title, 80), left(p_body, 180), p_url, p_dedupe
  where exists (select 1 from public.profiles pr where pr.id = p_user and pr.notify_social)
    and exists (select 1 from private.push_subscriptions s where s.user_id = p_user)
  on conflict (dedupe) where dedupe is not null do nothing;
$$;

-- Beschreibung eines Beitrags für Mitteilungen („dein Training „Brust““)
create or replace function private.post_label(p_post uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case when p.run_id is not null then 'deinen Lauf' else 'dein Training' end
         || coalesce(' „' || left(p.summary ->> 'title', 40) || '“', '')
  from public.posts p where p.id = p_post;
$$;


-- ---------- Freunde ----------

create or replace function public.my_friend_code()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  c text;
begin
  if uid is null then raise exception 'Nicht angemeldet' using errcode = '42501'; end if;
  select f.code into c from private.friend_codes f where f.user_id = uid;
  if c is null then
    insert into private.friend_codes (user_id, code) values (uid, private.new_friend_code())
    on conflict (user_id) do nothing;
    select f.code into c from private.friend_codes f where f.user_id = uid;
  end if;
  return c;
end;
$$;

create or replace function public.regenerate_friend_code()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  c text := private.new_friend_code();
begin
  if uid is null then raise exception 'Nicht angemeldet' using errcode = '42501'; end if;
  insert into private.friend_codes (user_id, code) values (uid, c)
  on conflict (user_id) do update set code = excluded.code, created_at = now();
  return c;
end;
$$;

-- Wem gehört ein Code? (für „Max lädt dich ein“)
create or replace function public.preview_friend_code(p_code text)
returns table (user_id uuid, display_name text, own boolean, already_friends boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select f.user_id, private.display_name(f.user_id), f.user_id = (select auth.uid()),
         private.are_friends(f.user_id, (select auth.uid()))
  from private.friend_codes f
  where (select auth.uid()) is not null
    and f.code = private.normalize_code(p_code);
$$;

create or replace function public.redeem_friend_code(p_code text)
returns table (user_id uuid, display_name text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  owner uuid;
  inserted int;
begin
  if uid is null then raise exception 'Nicht angemeldet' using errcode = '42501'; end if;
  select f.user_id into owner from private.friend_codes f where f.code = private.normalize_code(p_code);
  if owner is null then raise exception 'Diesen Code gibt es nicht' using errcode = 'P0002'; end if;
  if owner = uid then raise exception 'Das ist dein eigener Code' using errcode = '22023'; end if;
  insert into private.friendships (user_a, user_b) values (least(uid, owner), greatest(uid, owner))
  on conflict do nothing;
  get diagnostics inserted = row_count;
  if inserted > 0 then
    perform private.notify(owner, 'Neuer Freund', private.display_name(uid) || ' ist jetzt mit dir befreundet.',
                           '#/feed', 'friend:' || owner || ':' || uid);
  end if;
  return query select owner, private.display_name(owner);
end;
$$;

create or replace function public.remove_friend(p_user uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.friendships f
  where f.user_a = least((select auth.uid()), p_user) and f.user_b = greatest((select auth.uid()), p_user);
$$;

-- Du und deine Freunde mit der laufenden Woche (für die Ringe im Feed)
create or replace function public.get_friends()
returns table (
  user_id uuid, display_name text, since timestamptz, is_self boolean,
  week_count integer, weekly_goal integer, last_activity date
)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select (select auth.uid()) as id),
  week as (select date_trunc('week', now() at time zone 'Europe/Berlin')::date as start),
  people as (
    select me.id as uid, null::timestamptz as since, true as is_self from me where me.id is not null
    union all
    select case when f.user_a = me.id then f.user_b else f.user_a end, f.created_at, false
    from private.friendships f, me
    where f.user_a = me.id or f.user_b = me.id
  )
  select p.uid, pr.display_name, p.since, p.is_self,
    (
      (select count(*) from public.workouts w, week
        where w.user_id = p.uid and w.date >= week.start
          and exists (select 1 from public.workout_sets s where s.workout_id = w.id))
      + (select count(*) from public.runs r, week where r.user_id = p.uid and r.date >= week.start)
    )::integer,
    pr.weekly_goal::integer,
    greatest(
      (select max(w.date) from public.workouts w
        where w.user_id = p.uid and exists (select 1 from public.workout_sets s where s.workout_id = w.id)),
      (select max(r.date) from public.runs r where r.user_id = p.uid)
    )
  from people p
  join public.profiles pr on pr.id = p.uid
  order by p.is_self desc, pr.display_name;
$$;


-- ---------- Feed ----------

create or replace function public.get_feed(p_before timestamptz default null, p_limit integer default 20, p_post uuid default null)
returns table (
  id uuid, user_id uuid, author text, workout_id uuid, run_id uuid, activity_date date,
  summary jsonb, caption text, created_at timestamptz,
  like_count integer, comment_count integer, liked boolean, own boolean, likers text[]
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.user_id, pr.display_name, p.workout_id, p.run_id, p.activity_date,
    p.summary, p.caption, p.created_at,
    (select count(*) from private.post_likes l where l.post_id = p.id)::integer,
    (select count(*) from private.post_comments c where c.post_id = p.id)::integer,
    exists (select 1 from private.post_likes l where l.post_id = p.id and l.user_id = (select auth.uid())),
    p.user_id = (select auth.uid()),
    array(
      select private.display_name(l.user_id) from private.post_likes l
      where l.post_id = p.id order by l.created_at desc limit 3
    )
  from public.posts p
  join public.profiles pr on pr.id = p.user_id
  where (select auth.uid()) is not null
    and (p.user_id = (select auth.uid()) or private.are_friends((select auth.uid()), p.user_id))
    and (p_post is null or p.id = p_post)
    and (p_before is null or p.created_at < p_before)
  order by p.created_at desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

-- Like setzen oder entfernen; liefert die neue Anzahl
create or replace function public.set_like(p_post uuid, p_liked boolean)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  owner uuid;
  inserted int := 0;
begin
  if uid is null or not private.can_see_post(p_post, uid) then
    raise exception 'Beitrag nicht gefunden' using errcode = 'P0002';
  end if;
  if p_liked then
    insert into private.post_likes (post_id, user_id) values (p_post, uid) on conflict do nothing;
    get diagnostics inserted = row_count;
    select p.user_id into owner from public.posts p where p.id = p_post;
    if inserted > 0 and owner <> uid then
      perform private.notify(owner, 'Neues Like',
        private.display_name(uid) || ' gefällt ' || private.post_label(p_post) || '.',
        '#/feed?beitrag=' || p_post, 'like:' || p_post || ':' || uid);
    end if;
  else
    delete from private.post_likes l where l.post_id = p_post and l.user_id = uid;
  end if;
  return (select count(*) from private.post_likes l where l.post_id = p_post)::integer;
end;
$$;

-- Likes und Kommentare eines Beitrags
create or replace function public.get_post_social(p_post uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when not private.can_see_post(p_post, (select auth.uid())) then null else jsonb_build_object(
    'likes', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', l.user_id, 'name', private.display_name(l.user_id)) order by l.created_at)
      from private.post_likes l where l.post_id = p_post), '[]'::jsonb),
    'comments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'user_id', c.user_id, 'name', private.display_name(c.user_id), 'body', c.body,
        'created_at', c.created_at, 'own', c.user_id = (select auth.uid()),
        'can_delete', c.user_id = (select auth.uid()) or p.user_id = (select auth.uid())
      ) order by c.created_at)
      from private.post_comments c join public.posts p on p.id = c.post_id
      where c.post_id = p_post), '[]'::jsonb)
  ) end;
$$;

create or replace function public.add_comment(p_post uuid, p_body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  owner uuid;
  new_id uuid;
  clean text := btrim(coalesce(p_body, ''));
begin
  if uid is null or not private.can_see_post(p_post, uid) then
    raise exception 'Beitrag nicht gefunden' using errcode = 'P0002';
  end if;
  if char_length(clean) not between 1 and 500 then
    raise exception 'Kommentar zu lang oder leer' using errcode = '22023';
  end if;
  insert into private.post_comments (post_id, user_id, body) values (p_post, uid, clean) returning id into new_id;
  select p.user_id into owner from public.posts p where p.id = p_post;
  if owner <> uid then
    perform private.notify(owner, 'Neuer Kommentar',
      private.display_name(uid) || ': „' || left(clean, 80) || case when char_length(clean) > 80 then '…' else '' end || '“',
      '#/feed?beitrag=' || p_post, 'comment:' || new_id);
  end if;
  return new_id;
end;
$$;

-- Eigene Kommentare – und Kommentare unter eigenen Beiträgen – löschen
create or replace function public.delete_comment(p_comment uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.post_comments c
  using public.posts p
  where c.id = p_comment and p.id = c.post_id
    and (c.user_id = (select auth.uid()) or p.user_id = (select auth.uid()));
$$;

-- Aktivität rund um dich: Likes und Kommentare unter deinen Beiträgen, neue Freunde
create or replace function public.get_activity(p_limit integer default 40)
returns table (kind text, actor_id uuid, actor text, post_id uuid, post_title text, body text, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select * from (
    select 'like'::text, l.user_id, private.display_name(l.user_id), p.id, p.summary ->> 'title', null::text, l.created_at
    from private.post_likes l join public.posts p on p.id = l.post_id
    where p.user_id = (select auth.uid()) and l.user_id <> (select auth.uid())
    union all
    select 'comment', c.user_id, private.display_name(c.user_id), p.id, p.summary ->> 'title', c.body, c.created_at
    from private.post_comments c join public.posts p on p.id = c.post_id
    where p.user_id = (select auth.uid()) and c.user_id <> (select auth.uid())
    union all
    select 'friend', case when f.user_a = (select auth.uid()) then f.user_b else f.user_a end,
      private.display_name(case when f.user_a = (select auth.uid()) then f.user_b else f.user_a end),
      null, null, null, f.created_at
    from private.friendships f
    where f.user_a = (select auth.uid()) or f.user_b = (select auth.uid())
  ) a
  order by 7 desc
  limit least(greatest(coalesce(p_limit, 40), 1), 100);
$$;


-- ---------- Mitteilungen verschicken (gleicher Weg wie die Pausen-Mitteilung) ----------

create or replace function private.dispatch_notifications()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  fn_url text;
  t record;
  sent integer := 0;
begin
  select s.value into fn_url from private.settings s where s.key = 'rest_push_url';
  if fn_url is null then return 0; end if;
  for t in
    update private.notifications n
       set dispatched_at = now()
     where n.dispatched_at is null
       and n.created_at > now() - interval '10 minutes'
    returning n.token
  loop
    perform net.http_post(
      url := fn_url,
      body := jsonb_build_object('note', t.token),
      headers := jsonb_build_object('Content-Type', 'application/json'),
      timeout_milliseconds := 15000
    );
    sent := sent + 1;
  end loop;
  delete from private.notifications where created_at < now() - interval '3 days';
  return sent;
end;
$$;

-- Für die Edge Function: Einmal-Token gegen Text und Geräte tauschen
create or replace function public.claim_notification(p_token uuid)
returns table (endpoint text, p256dh text, auth text, title text, body text, url text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  n record;
begin
  update private.notifications x
     set claimed_at = now()
   where x.token = p_token
     and x.dispatched_at is not null
     and x.claimed_at is null
     and x.dispatched_at > now() - interval '2 minutes'
  returning x.user_id, x.title, x.body, x.url into n;
  if n.user_id is null then return; end if;
  return query
    select s.endpoint, s.p256dh, s.auth, n.title, n.body, n.url
    from private.push_subscriptions s where s.user_id = n.user_id;
end;
$$;

-- Unbekannte Geräte entfernen – jetzt auch nach Feed-Mitteilungen
create or replace function public.drop_push_subscription(p_token uuid, p_endpoint text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.push_subscriptions s
  where s.endpoint = p_endpoint
    and (
      exists (select 1 from private.rest_timers r
              where r.token = p_token and r.claimed_at > now() - interval '5 minutes' and r.user_id = s.user_id)
      or exists (select 1 from private.notifications n
              where n.token = p_token and n.claimed_at > now() - interval '5 minutes' and n.user_id = s.user_id)
    );
$$;


-- ---------- Rechte ----------

revoke all on function private.are_friends(uuid, uuid)                       from public, anon, authenticated;
revoke all on function private.can_see_post(uuid, uuid)                      from public, anon, authenticated;
revoke all on function private.display_name(uuid)                           from public, anon, authenticated;
revoke all on function private.new_friend_code()                             from public, anon, authenticated;
revoke all on function private.notify(uuid, text, text, text, text)          from public, anon, authenticated;
revoke all on function private.post_label(uuid)                              from public, anon, authenticated;
revoke all on function private.dispatch_notifications()                      from public, anon, authenticated;

revoke all on function public.my_friend_code()                               from public, anon;
revoke all on function public.regenerate_friend_code()                       from public, anon;
revoke all on function public.preview_friend_code(text)                      from public, anon;
revoke all on function public.redeem_friend_code(text)                       from public, anon;
revoke all on function public.remove_friend(uuid)                            from public, anon;
revoke all on function public.get_friends()                                  from public, anon;
revoke all on function public.get_feed(timestamptz, integer, uuid)           from public, anon;
revoke all on function public.set_like(uuid, boolean)                        from public, anon;
revoke all on function public.get_post_social(uuid)                          from public, anon;
revoke all on function public.add_comment(uuid, text)                        from public, anon;
revoke all on function public.delete_comment(uuid)                           from public, anon;
revoke all on function public.get_activity(integer)                          from public, anon;
grant execute on function
  public.my_friend_code(), public.regenerate_friend_code(), public.preview_friend_code(text),
  public.redeem_friend_code(text), public.remove_friend(uuid), public.get_friends(),
  public.get_feed(timestamptz, integer, uuid), public.set_like(uuid, boolean), public.get_post_social(uuid),
  public.add_comment(uuid, text), public.delete_comment(uuid), public.get_activity(integer)
  to authenticated;

revoke all on function public.claim_notification(uuid)          from public;
revoke all on function public.drop_push_subscription(uuid, text) from public;
grant execute on function public.claim_notification(uuid), public.drop_push_subscription(uuid, text)
  to anon, authenticated;

-- Der Cron-Job verschickt jetzt Pausen- und Feed-Mitteilungen
select cron.schedule(
  'satzbuch-rest-push',
  '5 seconds',
  $$select private.dispatch_rest_pushes(); select private.dispatch_notifications();$$
);

