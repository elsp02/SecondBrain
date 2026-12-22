# SecondBrain

Persönliche Notizen-PWA (Vanilla JS + Supabase + Vercel) mit Erfassung per Siri über Apple-Kurzbefehle.

## Aufbau

| Pfad | Zweck |
|---|---|
| `index.html`, `css/`, `js/` | Frontend, ohne Build-Schritt (supabase-js kommt per CDN) |
| `js/config.js` | Supabase-URL und anon/publishable key (öffentlich, geschützt durch RLS) |
| `api/capture.js` | Vercel Function: `POST /api/capture` für Siri |
| `api/_lib/` | testbare Logik der Function (keine Route) |
| `supabase/migrations/` | SQL-Schema inkl. RLS |
| `tests/` | `npm test` |

## Setup

1. **Supabase**: neues Projekt anlegen (Region Frankfurt).
   - SQL Editor: Inhalt von `supabase/migrations/001_init.sql` ausführen.
   - Authentication → Users → *Add user*: eigenen Account mit Passwort anlegen (Auto Confirm).
   - Authentication → Sign In / Providers: **„Allow new users to sign up“ deaktivieren**.
   - Project Settings → API: URL und anon/publishable key in `js/config.js` eintragen.
2. **Vercel**: Projekt aus dem GitHub-Repo importieren (Framework Preset: *Other*, kein Build Command).
   Unter Settings → Environment Variables eintragen:
   - `SUPABASE_URL` = Projekt-URL
   - `SUPABASE_SERVICE_ROLE_KEY` = service_role bzw. secret key (**geheim, nie ins Repo**)
3. App öffnen, anmelden, unter „API-Tokens“ einen Token erzeugen.

## API

```
POST /api/capture[?format=text]
Authorization: Bearer <token>
Content-Type: application/json

{ "content": "Mein Gedanke" }
```
Antworten: `201` gespeichert · `400` leer · `401` Token fehlt/ungültig · `413` > 20.000 Zeichen.
Mit `?format=text` kommt nur die Nachricht als Klartext zurück (z. B. „Notiz gespeichert.“).

Test per curl:
```bash
curl -X POST "https://<app>.vercel.app/api/capture?format=text" \
  -H "Authorization: Bearer <token>" -H "Content-Type: application/json" \
  -d '{"content":"Testnotiz per curl"}'
```

## Siri-Kurzbefehl einrichten

In der Kurzbefehle-App → **+**:

1. **Text diktieren**: Sprache *Deutsch*, „Zuhören beenden“: *Nach Pause*.
2. **Inhalte von URL abrufen**
   - URL: `https://<app>.vercel.app/api/capture?format=text`
   - Methode: **POST**
   - Header: `Authorization` = `Bearer <token>`
   - Hauptteil anfordern: **JSON**, Feld `content` (Text) = Variable *Diktierter Text*
3. **Text sprechen**: Eingabe = *Inhalte der URL*
4. Den Kurzbefehl umbenennen, z. B. **„Gedanke notieren“**. Das ist der Siri-Befehl.
   „Neue Notiz“ nicht verwenden, weil Siri dabei Apple Notizen öffnet.

Dann: „Hey Siri, Gedanke notieren“ → sprechen → „Notiz gespeichert.“

## Lokal entwickeln

```bash
npm install
npm test
npx vercel dev   # Frontend + /api lokal (braucht Vercel-Login und .env.local)
```
