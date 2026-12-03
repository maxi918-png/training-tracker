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

