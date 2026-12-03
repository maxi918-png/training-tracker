# Satzbuch einrichten – Schritt für Schritt

Diese Anleitung bringt die App von deinem Mac ins Internet und auf dein iPhone.
Du brauchst dafür etwa **30 Minuten**, ein **GitHub-Konto** und ein **Supabase-Konto** (beides kostenlos).

> **Was ist was?**
> - **Supabase** ist die Datenbank in der Cloud: Dort liegen Konten, Trainings und Sätze.
> - **GitHub** speichert den Code, und **GitHub Pages** stellt die App als Webseite bereit.
> - Die App selbst ist eine Webseite, die sich auf dem iPhone wie eine echte App anfühlt.

---

## 1. Supabase-Projekt anlegen

1. Öffne [supabase.com](https://supabase.com) und klicke auf **Start your project**. Melde dich am einfachsten mit deinem GitHub-Konto an.
2. Klicke auf **New project**.
   - **Name:** `satzbuch`
   - **Database Password:** Klick auf *Generate a password* und speichere es in deinem Passwort-Manager (du brauchst es im Alltag nicht, aber gut zu haben).
   - **Region:** *Central EU (Frankfurt)* – kurze Wege, Daten in der EU.
   - **Plan:** *Free*
3. Klicke auf **Create new project** und warte 1–2 Minuten, bis das Projekt bereit ist.

## 2. Datenbank einrichten (`schema.sql` ausführen)

1. Öffne im linken Menü den **SQL Editor** und klicke auf **New query** (oder das **+**).
2. Öffne auf deinem Mac die Datei [`supabase/schema.sql`](supabase/schema.sql), markiere **alles** (⌘A), kopiere es (⌘C) und füge es im SQL Editor ein (⌘V).
3. Klicke unten rechts auf **Run**.
   - Supabase warnt eventuell vor einer „destructive operation“. Das liegt an den Zeilen, die alte Regeln vor dem Neuanlegen entfernen – klicke auf **Run this query**.
   - Erfolgreich ist es, wenn unten *Success. No rows returned* steht.
4. Kontrolle: Im **Table Editor** gibt es jetzt die Tabellen `profiles`, `exercises`, `workouts` und `workout_sets`. In `exercises` stehen 36 Standard-Übungen.

> Das Skript ist **wiederholbar**: Falls etwas schiefgeht, kannst du es einfach noch einmal ausführen. Es löscht keine Daten.

## 3. Anmeldung einstellen

Öffne **Authentication** im linken Menü.

### 3a. E-Mail-Bestätigung abschalten (empfohlen)

**Sign In / Providers → Email:**
- **Enable Email provider**: an
- **Confirm email**: **aus** → **Save**

**Warum?** Der eingebaute E-Mail-Versand von Supabase schickt Mails **nur an Mitglieder deines Supabase-Teams** und höchstens **2 pro Stunde**. Deine Freunde würden die Bestätigungsmail also nie bekommen und könnten sich nicht anmelden. Ohne Bestätigung prüft niemand, ob die E-Mail-Adresse echt ist – unter Freunden ist das kein Problem.

Optional im selben Bereich: **Minimum password length** auf `8` setzen (die App verlangt ohnehin 8 Zeichen).

### 3b. Adresse der App eintragen

**URL Configuration:**
- **Site URL:** `https://<dein-github-name>.github.io/training-tracker/`
- **Redirect URLs** → *Add URL*: dieselbe Adresse noch einmal. Für die Entwicklung auf dem Mac zusätzlich `http://localhost:5173/`

(`<dein-github-name>` ersetzt du durch deinen GitHub-Benutzernamen, siehe Schritt 5. Kleinbuchstaben.)

### 3c. Später: Registrierung schließen (empfohlen)

Wenn alle deine Freunde ein Konto haben, kannst du unter **Sign In / Providers → Allow new users to sign up** die Registrierung abschalten. Dann kann sich niemand Fremdes mehr anmelden, bestehende Konten funktionieren weiter.

## 4. „Passwort vergessen“ – zwei Möglichkeiten

Wegen der Mail-Grenzen aus Schritt 3a kommen Mails zum Zurücksetzen bei deinen Freunden nur an, wenn du einen eigenen Mail-Dienst einrichtest. Du hast zwei Möglichkeiten:

### Möglichkeit A: Eigener Mail-Dienst über Brevo (ca. 10 Minuten, kostenlos)

1. Konto bei [brevo.com](https://www.brevo.com) anlegen (Gratis-Plan: 300 Mails pro Tag).
2. In Brevo unter **Senders, Domains & Dedicated IPs → Senders** deine Absender-Adresse hinzufügen und per Mail bestätigen.
3. In Brevo unter **SMTP & API → SMTP** auf **Generate a new SMTP key** klicken und den Schlüssel kopieren.
4. In Supabase: **Authentication → Emails → SMTP Settings** → **Enable custom SMTP** und eintragen:
   - **Sender email:** deine bestätigte Absender-Adresse
   - **Sender name:** `Satzbuch`
   - **Host:** `smtp-relay.brevo.com` · **Port:** `587`
   - **Username:** dein Brevo-Login (steht auf der SMTP-Seite)
   - **Password:** der SMTP-Schlüssel aus Schritt 3
5. Danach in Supabase unter **Authentication → Emails → Templates → Reset Password**:
   - **Subject:** `Dein Code zum Zurücksetzen des Passworts`
   - **Body:** den Inhalt von [`supabase/templates/recovery.html`](supabase/templates/recovery.html) einfügen → **Save**

So bekommt man einen **6-stelligen Code**, den man direkt in der App eingibt. Das ist auf dem iPhone ideal, weil man in der Home-Bildschirm-App bleibt. Der Link in der Mail funktioniert zusätzlich.

> Neue Gratis-Projekte (seit Juni 2026) dürfen die Mail-Vorlagen **nur mit eigenem Mail-Dienst** ändern. Ohne Brevo verschickt Supabase seine englische Standard-Mail mit Link. Die App kommt auch damit klar: Link antippen → im Browser neues Passwort festlegen → danach in der App anmelden.

### Möglichkeit B: Ohne Mail-Dienst – du setzt das Passwort als Admin

Wenn ein Freund sein Passwort vergessen hat, öffnest du in Supabase den **SQL Editor** und führst das hier aus (E-Mail und neues Passwort anpassen):

```sql
update auth.users
set encrypted_password = extensions.crypt('NeuesPasswort123', extensions.gen_salt('bf'))
where email = 'freund@example.com';
```

Dann schickst du ihm das neue Passwort, und er meldet sich damit an.

## 5. Projekt-URL und Schlüssel finden

In Supabase:
- **Project URL:** Klick oben auf **Connect** (oder **Project Settings → Data API**). Sie sieht so aus: `https://abcdefghijkl.supabase.co`
- **Öffentlicher Schlüssel:** **Project Settings → API Keys**.
  - Nimm den **Publishable key** (`sb_publishable_…`), oder im Reiter *Legacy API keys* den **anon public**-Schlüssel. Beide funktionieren.
  - ⚠️ **Niemals** den *Secret key* (`sb_secret_…`) oder den *service_role*-Schlüssel verwenden! Der öffentliche Schlüssel darf in die App, weil die Datenbank-Regeln (Row Level Security) jeden Zugriff absichern.

### Lokal auf dem Mac (optional, nur zum Entwickeln)

Die Datei `.env.local` zeigt im Moment auf die lokale Test-Datenbank in Docker. Willst du lokal mit dem echten Projekt arbeiten, ersetze die beiden Werte:

```
VITE_SUPABASE_URL=https://abcdefghijkl.supabase.co
VITE_SUPABASE_ANON_KEY=sb_publishable_...
```

`.env.local` wird nie zu GitHub hochgeladen.

## 6. GitHub-Repository und Deployment

### 6a. Repository anlegen und Code hochladen

**Variante 1 – mit der GitHub-CLI (geht am schnellsten, `gh` ist schon installiert):**

```bash
gh auth login
```

Wähle *GitHub.com → HTTPS → Login with a web browser* und folge den Anweisungen. Danach im Projektordner:

```bash
gh repo create training-tracker --public --source=. --remote=origin --push
```

**Variante 2 – im Browser:**
1. Auf [github.com/new](https://github.com/new) ein Repository namens `training-tracker` anlegen, **Public**, **ohne** README.
2. Im Terminal im Projektordner:

```bash
git remote add origin https://github.com/<dein-github-name>/training-tracker.git
```

```bash
git push -u origin main
```

> **Warum öffentlich?** GitHub Pages ist im Gratis-Plan nur für öffentliche Repositories verfügbar. Im Code stehen keine Geheimnisse – die Schlüssel kommen als Secrets dazu, und deine Daten schützt die Datenbank.

### 6b. Secrets eintragen

Im Repository auf GitHub: **Settings → Secrets and variables → Actions → New repository secret**. Zwei Secrets anlegen:

| Name | Wert |
|---|---|
| `VITE_SUPABASE_URL` | deine Project URL aus Schritt 5 |
| `VITE_SUPABASE_ANON_KEY` | dein Publishable key bzw. anon key aus Schritt 5 |

### 6c. GitHub Pages aktivieren

**Settings → Pages → Build and deployment → Source:** **GitHub Actions** auswählen.

### 6d. Veröffentlichen

Öffne den Reiter **Actions**, wähle links **Deploy auf GitHub Pages** und klicke auf **Run workflow** (beim ersten Push lief er evtl. schon, bevor die Secrets da waren – dann einfach neu starten). Nach 1–2 Minuten ist die App online unter:

**`https://<dein-github-name>.github.io/training-tracker/`**

Jeder weitere Push auf `main` veröffentlicht automatisch die neue Version.

## 7. App auf dem iPhone installieren

1. Öffne die Adresse in **Safari**.
2. Tippe unten auf **Teilen** (Quadrat mit Pfeil nach oben).
3. Scrolle nach unten und tippe auf **„Zum Home-Bildschirm“**. Falls ein Schalter **„Als Web-App öffnen“** angezeigt wird, lass ihn eingeschaltet.
4. Tippe auf **Hinzufügen**. Das Satzbuch-Icon erscheint auf dem Home-Bildschirm.
5. Öffne die App über das Icon und **melde dich dort einmal neu an**.
   Die Home-Bildschirm-App hat einen **eigenen Speicher**, getrennt von Safari. Eine Anmeldung in Safari gilt dort also nicht.

Danach bleibst du angemeldet. Trainings kannst du auch im Funkloch eintragen: Die Sätze werden im iPhone gespeichert und automatisch hochgeladen, sobald wieder Netz da ist. In der Kopfzeile steht dann kurz „Offline“.

**Freunde einladen:** Schick ihnen einfach den Link. Sie tippen auf *Jetzt registrieren*, geben Namen, E-Mail und Passwort ein und legen die App genauso auf den Home-Bildschirm. Jeder sieht nur seine eigenen Daten.

## 8. Mitteilung am Ende der Satzpause (einmalig einrichten)

Damit das iPhone auch **gesperrt** „Pause vorbei“ meldet, schickt eine kleine Server-Funktion bei Supabase (Edge Function `rest-push`) die Mitteilung. Einrichten musst du das nur einmal.

1. **Bei Supabase im Terminal anmelden** (öffnet den Browser, dort bestätigen):

   ```bash
   npx supabase login
   ```

2. **Schlüssel erzeugen** (nur bei einer neuen Installation – im Satzbuch-Repo ist das schon passiert). Die Datei `supabase/functions/.env` ist geheim und wird nicht committet. Den angezeigten `VAPID_PUBLIC_KEY` in [`src/lib/push.ts`](src/lib/push.ts) eintragen.

   ```bash
   npm run vapid -- "https://<dein-github-name>.github.io/training-tracker/" > supabase/functions/.env
   ```

3. **Funktion veröffentlichen und Schlüssel hinterlegen.** Die Projekt-ID steht in deiner Supabase-Adresse (`https://<projekt-id>.supabase.co`):

   ```bash
   npx supabase functions deploy rest-push --project-ref <projekt-id> --no-verify-jwt
   ```

   ```bash
   npx supabase secrets set --env-file supabase/functions/.env --project-ref <projekt-id>
   ```

4. **Adresse der Funktion in der Datenbank eintragen** – im SQL Editor ausführen (Projekt-ID ersetzen):

   ```sql
   insert into private.settings (key, value)
   values ('rest_push_url', 'https://<projekt-id>.supabase.co/functions/v1/rest-push')
   on conflict (key) do update set value = excluded.value;
   ```

5. **Auf dem iPhone einschalten** (jeder Nutzer selbst): App vom Home-Bildschirm öffnen → **Profil → Mitteilung bei Pausenende** → **Erlauben**. Mit **Test-Mitteilung senden** prüfen: danach das iPhone sperren – nach 5–10 Sekunden kommt die Mitteilung.

> Voraussetzungen: iOS 16.4 oder neuer und die App vom **Home-Bildschirm** (im normalen Safari-Tab gibt es auf dem iPhone keine Mitteilungen). Ohne Netz kommt keine Mitteilung – die App zeigt das Pausenende dann selbst an, sobald du sie öffnest.

## 9. Wichtig: Supabase pausiert inaktive Gratis-Projekte

Gratis-Projekte werden nach etwa **einer Woche ohne Aktivität** pausiert. Solange ihr regelmäßig trainiert und die App nutzt, passiert das nicht.

**Falls es doch passiert:**
- Du bekommst vorher und beim Pausieren eine E-Mail von Supabase.
- Die App zeigt dann „Keine Verbindung“. Neu eingetragene Sätze bleiben im iPhone gespeichert.
- **Wieder starten:** Im [Supabase-Dashboard](https://supabase.com/dashboard) das Projekt öffnen und auf **Restore project** klicken. Nach ein paar Minuten läuft alles wieder, und die Daten sind noch da.

## 10. Backups

Der Gratis-Plan von Supabase macht **keine Backups**, auf die du zugreifen kannst. Exportiere deshalb ab und zu deine Daten:

**Profil → Als CSV exportieren** → auf dem iPhone über das Teilen-Menü **„In Dateien sichern“**.

Die Datei öffnet sich direkt in Excel oder Numbers (Semikolon-getrennt, deutsches Zahlenformat).

## 11. Updates einspielen

- **Neue App-Version:** Jeder Push auf `main` veröffentlicht sie automatisch. Die Geräte holen sie beim nächsten Öffnen der App (bzw. beim Zurückwechseln in die App) und starten kurz neu.
- **Änderungen an der Datenbank** kommen *nicht* automatisch: Sie liegen als SQL-Datei in [`supabase/updates/`](supabase/updates/) und werden im SQL Editor ausgeführt – **bevor** die neue App-Version hochgeladen wird. Die Update-Dateien fügen nur hinzu und löschen keine Daten.

| Update | Inhalt |
|---|---|
| [`2026-12-02-pause-koerpergewicht-push.sql`](supabase/updates/2026-12-02-pause-koerpergewicht-push.sql) | Pausenzeit und Körpergewicht im Profil, ausgeblendete Übungen, Push-Mitteilungen (danach Schritt 8) |
| [`2026-12-03-laufen.sql`](supabase/updates/2026-12-03-laufen.sql) | Läufe eintragen (Tabelle `runs` mit RLS) |
| [`2026-12-04-feed.sql`](supabase/updates/2026-12-04-feed.sql) | Feed: Freunde, Beiträge, Likes, Kommentare, Feed-Mitteilungen (danach Edge Function `rest-push` neu veröffentlichen, Schritt 8.3) |

Bei einer **neuen** Installation reicht `schema.sql` – dort ist alles enthalten.

---

## Für Entwickler: lokal arbeiten

Voraussetzungen: Node.js (installiert), Docker Desktop.

```bash
npm install
```

```bash
npx supabase start
```

Schema in die lokale Datenbank einspielen:

```bash
docker exec -i supabase_db_training_tracker psql -U postgres -d postgres < supabase/schema.sql
```

Optional Demo-Daten mit Krafttraining und Läufen (Login steht im Skript; `--laeufe` legt nur die Läufe neu an):

```bash
node scripts/seed-dev.mjs
```

App starten (http://localhost:5173):

```bash
npm run dev
```

Prüfungen:

```bash
npm test
```

```bash
npm run test:rls
```

`npm run test:rls` meldet zwei Testnutzer an und versucht als Nutzer B auf jedem Weg, an die Daten von Nutzer A zu kommen (107 Prüfungen). Das Skript läuft absichtlich nur gegen die lokale Datenbank.

Push-Mitteilungen lokal testen – erst die Funktion starten (läuft weiter, eigenes Terminal):

```bash
npx supabase functions serve rest-push --env-file supabase/functions/.env --no-verify-jwt
```

```bash
npm run test:push
```

Der Test spielt die ganze Kette durch (Pause → Cron-Job → Edge Function → verschlüsselte Nachricht) und entschlüsselt die Nachricht wie ein iPhone. Statt Apple empfängt ein kleiner Testserver auf dem Mac.

Lokale Test-Mails (z. B. Passwort-Codes) landen in Mailpit: http://127.0.0.1:54324

## Häufige Probleme

| Problem | Lösung |
|---|---|
| App zeigt „Verbindung fehlt“ | Secrets fehlen oder sind falsch geschrieben (Schritt 6b). Danach den Workflow neu starten. |
| Workflow bricht bei „Secrets prüfen“ ab | Wie oben: beide Secrets anlegen, dann **Re-run jobs**. |
| Seite zeigt 404 | Pages-Quelle auf **GitHub Actions** stellen (6c) und den Workflow einmal laufen lassen. |
| Registrierung meldet „E-Mail bestätigen“ | E-Mail-Bestätigung abschalten (3a). |
| „Passwort vergessen“: Mail kommt nicht an | Ohne eigenen Mail-Dienst gehen Mails nur an dein Supabase-Team → Schritt 4. |
| Neue Version erscheint nicht | App am iPhone ganz schließen (nach oben wischen) und neu öffnen, ggf. zweimal. |
| „Mitteilung bei Pausenende“ lässt sich nicht einschalten | App vom Home-Bildschirm öffnen (nicht Safari) und iOS 16.4 oder neuer. Steht dort „blockiert“: iPhone-Einstellungen → Mitteilungen → Satzbuch → erlauben. |
| Test-Mitteilung kommt nicht | iPhone sperren (in der offenen App zeigt iOS sie evtl. nicht). Sonst Schritt 8 prüfen: Funktion veröffentlicht, Secrets gesetzt, Adresse eingetragen. Supabase → **Edge Functions → rest-push → Logs** zeigt Fehler. |
