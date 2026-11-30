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
