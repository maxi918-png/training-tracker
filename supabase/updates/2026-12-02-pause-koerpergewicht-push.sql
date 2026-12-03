-- =====================================================================
--  Satzbuch – Update vom 02.12.2026
--  Pausenzeit, Körpergewicht, ausgeblendete Übungen, Push-Mitteilungen
-- ---------------------------------------------------------------------
--  Für bestehende Installationen: komplett in den Supabase SQL-Editor
--  kopieren und auf "Run" klicken. (Neue Installationen brauchen das
--  nicht – schema.sql enthält bereits alles.)
--
--  Das Update fügt nur hinzu: neue Spalten mit Standardwerten, neue
--  Tabellen und Funktionen. Es löscht keine Daten und ändert keine
--  bestehenden Trainings, Sätze oder Übungen. Mehrfaches Ausführen
--  schadet nicht.
-- =====================================================================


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
