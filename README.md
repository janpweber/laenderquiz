# Länderquiz

Erkennst du die Länder an ihrem Umriss? Ein kleines Quiz fürs Handy.

## Entwicklung

```bash
npm install
npm run dev        # lokaler Server
npm test           # Tests
npm run build      # Produktions-Build nach dist/
npm run build:data # Umrisse aus data/countries.json neu erzeugen
```

Jeder Push auf `main` wird getestet und automatisch auf GitHub Pages veröffentlicht.

## Tests

- `npm test`: Unit-Tests (Rundenlogik, Daten, Rekord, Bestenliste)
- `npm run test:e2e`: Browser-Test am Handy-Viewport gegen den Build (`npm run build` vorher). Supabase wird im Test nachgebaut. Läuft auch in GitHub Actions.

Vorschaubild für WhatsApp und Icons neu erzeugen: `npm run build:og` (schreibt nach `public/`).

## Bestenliste (Supabase)

Die Bestenliste liegt in Supabase und wird direkt über die REST-Schnittstelle angesprochen.

1. Im Supabase-Dashboard **SQL Editor → New query** öffnen.
2. Den Inhalt von [`supabase/schema.sql`](supabase/schema.sql) einfügen und **Run** klicken. Das Skript lässt sich gefahrlos mehrfach ausführen.
3. Fertig. Einträge löschen geht im **Table Editor** (Tabelle `bestenliste`, Zeile markieren, Delete).

Was die Datenbank selbst absichert, auch bei direkten API-Aufrufen:
- Name getrimmt, 1 bis 20 Zeichen, Wortfilter (Sperrliste wie in `src/name.ts`)
- Modus Welt (10 Fragen) oder ein Kontinent (5 Fragen); höchstens so viele richtige wie Fragen, Gesamtzeit zwischen 0,3 s je Frage und 30 Minuten
- Öffentlich nur Lesen und Eintragen, kein Ändern oder Löschen

Im Frontend steht nur der **Publishable Key** (`src/leaderboard.ts`), der öffentlich sein darf. Der Secret- bzw. Service-Role-Key gehört nie ins Repository. Für ein anderes Projekt lassen sich URL und Key zur Build-Zeit über `VITE_SUPABASE_URL` und `VITE_SUPABASE_KEY` setzen.

## Daten

- **Umrisse:** [Natural Earth](https://www.naturalearthdata.com/) (Public Domain), bezogen über das Paket [world-atlas](https://github.com/topojson/world-atlas). 50m-Auflösung, für sehr kleine Länder 10m.
- **Deutsche Namen, Regionen, Flächen:** [world-countries](https://github.com/mledoze/countries) (ODbL 1.0)
- **Winzige Staaten** (unter 1000 km², nur im Modus „Schwer“): Andorra, Antigua und Barbuda, Bahrain, Barbados, Dominica, Grenada, Kiribati, Liechtenstein, Malediven, Malta, Marshallinseln, Mikronesien, Monaco, Nauru, Palau, San Marino, São Tomé und Príncipe, Seychellen, Singapur, St. Kitts und Nevis, St. Lucia, St. Vincent und die Grenadinen, Tonga, Tuvalu

Alle Umrisse auf einen Blick: `uebersicht.html` (auf GitHub Pages unter `/laenderquiz/uebersicht.html`).

## Flaggen

Die Flaggen für den Hinweis stammen aus [flag-icons](https://github.com/lipis/flag-icons) (MIT-Lizenz, siehe `src/flags/LICENSE-flag-icons`), Format 4:3, gespeichert als `src/flags/<ISO3>.svg`. Neu kopieren: `node scripts/copy-flags.mjs <Pfad zu flag-icons/flags/4x3>`.

## Planung

Ziel und Umsetzungsschritte stehen in [docs/prd](docs/prd/laenderquiz.md).

## Hauptstädte

Der Modus „Hauptstädte“ (Start → Lernspiele) zeigt Umriss, Flagge und Namen eines Landes. Man tippt auf der Karte einen von vier Punkten (1 bis 4) und wählt darunter einen von vier Namen (A bis D); je ein Punkt für Lage und Name. Die falschen Punkte sind die größten Städte des Landes (mit Mindestabstand, sonst freie Stellen im Umriss), die falschen Namen bis zu zwei große Städte des Landes und Hauptstädte aus der Nachbarschaft. Winzige Staaten (nur „Schwer“) und Länder, deren Hauptstadt außerhalb des gezeigten Umrisses liegt, haben nur die Namensfrage. Bei mehreren Hauptstädten (z. B. Bolivien) steht pro Frage eine zur Wahl, jede zählt als richtig, und die Auflösung erklärt beide. Kein Zeitlimit, keine Bestenliste; Üben hat einen eigenen Verlauf (`laenderquiz:verlauf-hauptstaedte`).

Daten: `src/capitals.generated.json`, erzeugt mit `npm run build:capitals -- <Pfad zu ne_10m_populated_places.geojson>` aus [Natural Earth Populated Places](https://github.com/nvkelso/natural-earth-vector/tree/master/geojson) (Public Domain). Sonderfälle (mehrere Hauptstädte, Erklärtexte, deutsche Namen, Originalnamen) stehen oben in `scripts/build-capitals.mjs`.

## Region und Nachbarländer

Zwei Lernspiele auf der Landkarte (unter „Lernspiele“). Kein Zeitlimit, keine Bestenliste; eigener Verlauf fürs Üben (`laenderquiz:verlauf-landkarte`).

- **Region:** Kontinent oder Teilregion wählen, dann alle Länder benennen. Zwei Spielarten: „Name wählen“ (die Karte zeigt kurz die Region und fährt zum Land, vier Namen zur Wahl) und „Land antippen“ (der erste Tipp zählt; bei kleinen Ländern hilft ein Ring).
- **Nachbarländer:** Ein Land in der Mitte (Zufall oder selbst gewählt), die Nachbarn kommen ab 12 Uhr im Uhrzeigersinn.
- Falsch beantwortete Länder kommen am Ende nochmal, gewertet wird nur der erste Versuch. Winzige Staaten nur in „Schwer“.

Code: `src/landkarte.ts` (Regeln), `src/region-map.ts` (Karte), `src/landkarte-ui.ts` (Bildschirme). Nachbarn und ihre Reihenfolge stehen in `src/neighbours.generated.json`, erzeugt mit `npm run build:neighbours` aus [world-countries](https://github.com/mledoze/countries) (ODbL 1.0). Es zählen nur Landgrenzen im Kerngebiet. Kosovo, Palästina und Westsahara sind keine Quizländer und bleiben grau.

## Große Städte in Deutschland

Lernspiel unter Start → Lernspiele, Logik in `src/staedte.ts`, Oberfläche in `src/staedte-ui.ts`. Stufen: 20 größte, 40 größte, alle Städte ab 100.000 Einwohnern und Landeshauptstädte.

- **Freies Spiel:** Im Wechsel eine markierte Stadt benennen (vier Namen) und eine genannte Stadt finden (vier Punkte), je ein Punkt. Falsche Antworten kommen teils aus der Umgebung, aber nie so nah, dass man sie auf der Karte nicht unterscheiden kann.
- **Landeshauptstädte:** Lage und Name wie bei den Hauptstädten der Welt, für die 13 Flächenländer.
- **Lernen:** Fünferpäckchen, erst ansehen, dann abfragen. Falsches kommt am Ende nochmal. Der Lernstand liegt in `laenderquiz:lernen-staedte` und zählt nicht für Rekord und Fehlerliste.
- **Üben:** eigene Verläufe `laenderquiz:verlauf-staedte` und `laenderquiz:verlauf-landeshauptstaedte`.

Daten: `src/staedte.generated.json`, erzeugt mit `npm run build:staedte -- <ne_10m_admin_1_states_provinces.geojson> <Ordner des npm-Pakets all-the-cities>`. Grenzen aus [Natural Earth](https://github.com/nvkelso/natural-earth-vector/tree/master/geojson) (Public Domain), Lage der Städte aus [GeoNames](https://www.geonames.org/) (CC BY 4.0). Einwohner: Fortschreibung des Statistischen Bundesamts zum 31.12.2025, übernommen von [localpedia.de](https://localpedia.de/statistik/deutsche-grossstaedte); Schwerin zum 31.12.2024. Die Zahlen stehen oben in `scripts/build-staedte.mjs`.

## Challenges

Über „Challenge erstellen“ legt man Bedingungen fest (Region, Anzahl, Tempo, gleiche Länder, Versuche) und teilt einen Link `…/laenderquiz/?c=<id>`. Gespeichert wird in den Supabase-Tabellen `challenges` und `challenge_ergebnisse`. Dafür muss `supabase/schema.sql` einmal (erneut) im SQL Editor ausgeführt werden; das Skript ist idempotent und lässt die Bestenliste unverändert. Löschen geht im Table Editor, beim Löschen einer Challenge verschwinden ihre Ergebnisse mit.

„Meine Challenges“ auf der Startseite listet alle Challenges, die dieses Gerät erstellt, geöffnet oder gespielt hat, getrennt nach „Offen“ (noch Versuche übrig) und „Gespielt“ (mit Platz und bestem Ergebnis). Gemerkt werden nur die IDs im Browser (`laenderquiz:challenges`); früher gespielte Challenges findet die Liste über die Spieler-Kennung in `challenge_ergebnisse`. Es gibt keine Anmeldung, die Liste gilt also pro Gerät und Browser.

## Sperrwörter

Gesperrte Wörter für Namen und Challenge-Titel stehen in der Supabase-Tabelle `sperrwoerter` (App und Datenbank-Prüfung lesen beide daraus):
- `kern`: kleine Grundliste, geprüft als Teilwort. Dieselben Wörter stehen als Rückfall in `src/name.ts`.
- `ldnoobw-de`, `ldnoobw-en`: offene Liste [LDNOOBW](https://github.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words) (CC BY 4.0), geprüft nur als ganzes Wort.
- Ein Wort freigeben: im Table Editor `aktiv` auf `false` setzen, nicht löschen (sonst kommt es beim nächsten Abgleich zurück).

Die GitHub-Action „Sperrwörter abgleichen“ ergänzt die Liste am 1. jedes Monats (auch manuell startbar unter Actions). Sie braucht die Repository-Secrets `SUPABASE_URL` und `SUPABASE_SERVICE_ROLE_KEY` (Supabase → Project Settings → API Keys → secret/service_role). Dieser Schlüssel darf nur als Secret hinterlegt werden, nie im Code.

## Benachrichtigungen

Die App meldet, wenn bei einer eigenen Challenge jemand neu dabei ist oder sich verbessert, wenn man in einer mitgespielten Challenge überholt wird und wenn der eigene Eintrag in den Top 20 der Bestenliste einen Platz verliert.

- **Glocke** oben rechts auf der Startseite (für alle, ohne Erlaubnis): Die Datenbank schreibt die Neuigkeiten per Trigger in die Tabelle `neuigkeiten`, die App liest sie über `meine_neuigkeiten(spieler)`. Was gelesen ist, merkt sich das Gerät (`laenderquiz:gelesen`). Challenges mit Neuigkeiten sind unter „Meine Challenges“ rot markiert.
- **Push** (nach Erlaubnis, Kachel nach dem Erstellen oder Spielen einer Challenge, Schalter unten in der Glocke): Abos stehen in `push_abos`. Die Edge Function `supabase/functions/benachrichtigen` verschickt offene Neuigkeiten; die erste sofort, danach höchstens eine Nachricht pro Stunde und Gerät mit allem, was dazwischen passiert ist. Auf dem iPhone geht Push nur in der installierten App (Safari → Teilen → Zum Home-Bildschirm), und die installierte App hat dort einen eigenen Speicher.

Einrichten (einmalig):

1. `supabase/schema.sql` im SQL Editor erneut ausführen (idempotent).
2. Den privaten VAPID-Schlüssel (passend zum öffentlichen in `src/push.ts`) im Vault ablegen: `select vault.create_secret('<privater Schlüssel>', 'laenderquiz_vapid_private_key');`
3. Die Edge Function `supabase/functions/benachrichtigen` ohne JWT-Prüfung veröffentlichen, entweder im Dashboard, per Supabase CLI (`supabase functions deploy benachrichtigen --no-verify-jwt`) oder mit der Action **Supabase-Funktion veröffentlichen** (braucht die Secrets `SUPABASE_ACCESS_TOKEN` und `VAPID_PRIVATE_KEY`).
4. `supabase/push-versand.sql` im SQL Editor ausführen: stößt den Versand jede Minute an (pg_cron, pg_net) und löscht Neuigkeiten nach 30 Tagen.

Ohne die Schritte 2 bis 4 funktioniert die Glocke trotzdem, nur Push-Nachrichten kommen nicht an. Kosten: im Gratis-Kontingent von Supabase.
