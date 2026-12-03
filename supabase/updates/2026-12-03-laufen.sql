-- =====================================================================
--  Satzbuch – Update vom 03.12.2026: Laufen
-- ---------------------------------------------------------------------
--  Für bestehende Installationen: komplett in den Supabase SQL-Editor
--  kopieren und auf "Run" klicken. (Neue Installationen brauchen das
--  nicht – schema.sql enthält bereits alles.)
--
--  Das Update legt nur die neue Tabelle „runs“ an. Es löscht keine Daten
--  und ändert nichts an Trainings, Sätzen, Übungen oder Profilen.
--  Mehrfaches Ausführen schadet nicht.
-- =====================================================================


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

-- API über die neue Tabelle informieren
notify pgrst, 'reload schema';
