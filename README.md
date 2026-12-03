# Satzbuch

Krafttraining- und Lauf-Tracker als Web-App fürs iPhone („Zum Home-Bildschirm“): Sätze mit Gewicht und Wiederholungen eintragen, Läufe nachtragen, Rekorde feiern und den Fortschritt in Diagrammen sehen – beim Laufen als bereinigte Pace je Distanzklasse. Im Feed sehen Freunde die geteilten Trainings, liken und kommentieren. Mehrere Nutzer, jeder sieht nur seine eigenen Daten.

**Einrichtung:** siehe [SETUP.md](SETUP.md).

## Technik

- **Frontend:** Vite, React 19, TypeScript, Tailwind CSS 4, Motion (Animationen), Recharts (Diagramme), React Router (HashRouter)
- **Backend:** Supabase (Postgres + Auth) direkt per `supabase-js`, Absicherung über Row Level Security
- **Mitteilungen:** Web Push (VAPID) über eine Supabase Edge Function, ausgelöst von `pg_cron`
- **Hosting:** GitHub Pages, automatisches Deployment per GitHub Actions
- **PWA:** Manifest, Service Worker (App-Shell offline), iOS-Icons und -Startbildschirme

## Aufbau

```
supabase/schema.sql        Tabellen, Indizes, Trigger, RLS-Regeln, Standard-Übungen
supabase/templates/        Mail-Vorlage für den Passwort-Code
supabase/updates/          Datenbank-Updates für bestehende Installationen
supabase/functions/        Edge Function „rest-push“ (Mitteilung am Pausenende)
scripts/test-rls.mjs       Sicherheitstest der RLS-Regeln (lokal)
scripts/test-push.mjs      Ende-zu-Ende-Test der Push-Mitteilungen (lokal)
scripts/seed-dev.mjs       Demo-Daten für die lokale Entwicklung
src/data/store.ts          lokaler Datenspeicher mit Offline-Warteschlange
src/data/actions.ts        alle Datenänderungen der App
src/lib/analytics.ts       e1RM, Rekorde, Wochenstatistik, Serie
src/lib/running.ts         Laufen: Distanzklassen, bereinigte Pace, Kalman-Trend
src/features/*             Seiten: Start, Training, Feed, Verlauf, Fortschritt, Profil, Login, Lauf-Fenster
src/lib/feed.ts            Feed: Zusammenfassungen für Beiträge, Freundes-Codes
src/components/*           UI-Bausteine und Layout
```

## Offline-Logik in Kürze

Die App lädt den eigenen Datenbestand einmal und hält ihn im Gerät (IndexedDB). Jede Änderung wird sofort angezeigt, in einer Warteschlange gespeichert und der Reihe nach an Supabase geschickt. Alle IDs entstehen in der App, geschrieben wird per Upsert. Deshalb schadet ein erneutes Senden nach einem Verbindungsabbruch nicht.

## Befehle

| Befehl | Zweck |
|---|---|
| `npm run dev` | Entwicklungsserver |
| `npm run build` | Typprüfung und Produktions-Build |
| `npm test` | Unit-Tests |
| `npm run test:rls` | RLS-Sicherheitstest gegen die lokale Supabase |
| `npm run test:push` | Push-Mitteilungen Ende-zu-Ende gegen die lokale Supabase |
| `npm run vapid` | Neue Schlüssel für Push-Mitteilungen erzeugen |
| `npm run icons` | Icons und Startbildschirme neu erzeugen |

## Laufen: Skala und Modell in Kürze

- **Distanzklassen** auf einem logarithmischen Raster (Faktor ≈ √2): 3 · 5 · 7 · 10 · 15 · 21,1 · 30 · 42,2 km. Die Grenzen liegen *zwischen* den Standardstrecken, damit GPS-Schwankungen einen 10er nicht in eine andere Klasse schieben.
- **Bereinigte Pace:** ln(Pace) = Form(t) + β·ln(Strecke/10 km) + γ·Höhenmeter/Strecke + δ·Art. β (Riegel-Exponent − 1), γ (Höhenmeter-Kosten) und δ (Tempo/Wettkampf) starten mit Literaturwerten und werden pro Person gelernt.
- **Trend:** Zustandsraummodell mit Kalman-Filter und Rauch-Tung-Striebel-Glättung, Rauschgrößen per Maximum-a-posteriori, Ausreißer per Huber-Gewichtung gedämpft; je Klasse ein eigener Glätter mit Start aus der Gesamtform (Partial Pooling). Getestet mit künstlichen Daten bekannter Wahrheit (`src/lib/running.test.ts`).

## Feed in Kürze

- **Freunde** verbinden sich über einen persönlichen 8-stelligen Code (ohne verwechselbare Zeichen) oder einen Einladungslink; Freundschaften sind gegenseitig.
- **Beiträge** sind Zusammenfassungen (Titel, Kennzahlen, Highlights) – Freunde bekommen nie Zugriff auf Trainings-, Satz-, Lauf- oder Profiltabellen. Teilen automatisch oder von Hand, jederzeit wieder entfernbar; geteilte Beiträge ziehen Änderungen am Training automatisch nach.
- **Sicherheit:** Freundschaften, Likes, Kommentare und Mitteilungen liegen im nicht öffentlichen Schema `private`; die App erreicht sie nur über Funktionen, die jede Anfrage gegen die Freundschaft prüfen (`scripts/test-rls.mjs`).
- **Mitteilungen** bei Likes, Kommentaren und neuen Freunden laufen über dieselbe Edge Function wie die Pausen-Mitteilung (`scripts/test-push.mjs`).
