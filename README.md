# Hain – Gewohnheiten, die wachsen

Habit-Tracker als Progressive Web App. Jede Gewohnheit hat einen eigenen, prozedural
erzeugten Baum, der mit jedem erledigten Tag wächst und bei verpassten Tagen welkt.
Alles bleibt lokal im Browser (IndexedDB) – kein Konto, kein Server.

## Befehle

| Befehl | Zweck |
|---|---|
| `npm install` | Abhängigkeiten installieren (einmalig) |
| `npm run dev` | Entwicklungsserver auf http://localhost:5173 |
| `npm run dev:lan` | dto., aber auch im WLAN erreichbar (Handy-Test) |
| `npm test` | Tests der Fachlogik (Serien, Gesundheitswert, Backup) |
| `npm run build` | Produktions-Build nach `dist/` (inkl. Typprüfung) |
| `npm run preview` | den Build lokal ausliefern (mit Service Worker) |
| `npm run icons` | PNG-Icons aus `public/icon.svg` neu erzeugen |
| `npm run e2e` | alle 15 Oberflächen-Tests in headless Edge (Entwicklungsserver muss laufen) |
| `npm run e2e:iphone` | iPhone-Test mit WebKit (Safaris Engine) gegen `npm run preview` |

**Oberflächen-Tests (`e2e/`):** Jede Reihe startet Edge mit frischem Profil – eigene Daten
bleiben unberührt –, klickt sich durch die App und meldet „ALLES OK“ oder die fehlgeschlagenen
Prüfungen; Bildschirmfotos landen in `e2e/bilder/`. Einzeln: `node e2e/mood-e2e.mjs`.
Anpassbar per `BASE=…` (Adresse) und `EDGE=…` (Pfad zu msedge.exe). Unter Windows aus der
PowerShell starten. `e2e:iphone` braucht einmalig `npx playwright install webkit` und prüft
mit `APP=https://raphaellmao.github.io/hain/` auch die Live-Seite. Werkzeuge ohne Prüfung:
`lab-shots.mjs` (alle Pflanzenstufen), `shadow-shots.mjs`, `feier-varianten.mjs`.

Nur in der Entwicklung:

- `http://localhost:5173/?demo` legt Demo-Habits mit Vorgeschichte an (nur wenn die
  Datenbank leer ist), alternativ in der Konsole `await hainDemo()`.
- `http://localhost:5173/baumlabor.html` zeigt alle Baumstufen nebeneinander.

## Auf dem Handy testen (gleiches WLAN)

1. `npm run dev:lan` – Vite zeigt unter „Network“ eine Adresse wie `http://192.168.x.y:5173`.
2. Diese Adresse am Handy im Browser öffnen. Windows fragt beim ersten Mal nach der
   Firewall – für private Netzwerke erlauben.

Einschränkung: Über `http://` (ohne s) gibt es keinen Service Worker. Die Oberfläche
lässt sich so testen, Offline-Betrieb und echte Installation aber erst mit HTTPS –
also nach dem Deployment.

## Deployment

### Vercel (am einfachsten)

1. Projekt auf GitHub hochladen (siehe unten) und bei vercel.com mit GitHub anmelden.
2. „Add New → Project“, Repo wählen. Vercel erkennt Vite automatisch
   (Build: `npm run build`, Output: `dist`). Deploy.
3. Jeder Push auf `main` veröffentlicht automatisch neu.

Ohne GitHub geht es auch per CLI: `npx vercel` im Projektordner.

### GitHub Pages

1. Repo auf GitHub anlegen und pushen.
2. Im Repo: Settings → Pages → Source: **GitHub Actions**.
3. Der Workflow `.github/workflows/deploy.yml` baut bei jedem Push auf `main`
   und veröffentlicht unter `https://<name>.github.io/<repo>/`.

### Code zu GitHub bringen

```bash
git add -A
git commit -m "Hain: erste Version"
git branch -M main
git remote add origin https://github.com/<name>/<repo>.git
git push -u origin main
```

### Auf dem Handy installieren

- **iPhone:** Seite in Safari öffnen → Teilen → „Zum Home-Bildschirm“.
  Wichtig: Die installierte App hat einen *eigenen* Speicher. Daten, die du vorher
  in Safari angelegt hast, per Export/Import mitnehmen.
- **Android:** In Chrome erscheint „App installieren“ (auch in den Einstellungen der App).

## Aufbau

```
src/
  domain/      reine Fachlogik ohne React/Datenbank – hier wird gerechnet
    mood.ts      Stimmung: Schnitt, Verteilung, Zusammenhang mit Gewohnheiten
    bigGoals.ts  große Ziele: Fortschritt, Plan lesen/schreiben, Anfrage an Claude
    periodGoals.ts Wochen- und Monatsziele: Zeiträume, Bilanz
    gym.ts       Training: Vergleich mit dem letzten Mal, Rekorde, 1RM-Schätzung
    templates.ts Vorlagen für neue Gewohnheiten
    routine.ts   Plan je Gewohnheit, Routinen (Gewohnheiten stapeln)
    perfect.ts   perfekte Tage und ihre Serie
    missed.ts    „Nie zweimal aussetzen“: verpasste Tage vor heute
    dates.ts     Datumsrechnung auf 'JJJJ-MM-TT'-Texten (keine Zeitzonenfehler)
    schedule.ts  fällig an welchem Tag? (Häufigkeit mit Versionsliste)
    streaks.ts   aktuelle und längste Serie
    health.ts    Gesundheitswert H, Stufen, Wachstum g
    species.ts   Pflanzenarten mit ihren Stufennamen
    stats.ts     Tageszustände, 30-Tage-Quote
  db/          Dexie (IndexedDB): Schema, Schreibfunktionen, Live-Hooks, Backup
  tree/        Pflanzen: Zufallsgenerator, Formen, Farben, SVG-Komponente
    species/     ein Erzeuger je Art (recursive.ts = gemeinsamer Baumkern)
    grove.ts     Begleitpflanzen des Hains ab H = 100
  garden/      Gartenszene: Licht und Farben, Himmel, Wiese, Tiere
  screens/     Heute, To-dos, Ziele, Training, Garten, Erfolge, Detail, Formular, Einstellungen
  components/  wiederverwendbare Bausteine (Zeile, Heatmap, Kalender …)
    BottomSheet.tsx  Blatt von unten: Griff, Esc, Zurück-Geste, bleibt über der Tastatur
  app/         Router (Hash-URLs) und Aktionen mit Feedback
  lib/         Haptik, Hinweise, Dialoge, Installation
```

### Grundregeln

- **Gespeichert werden nur Fakten:** Habits und „an Tag X erledigt“. Serien,
  Gesundheitswert und Statistik werden immer neu berechnet – dadurch stimmen sie
  auch nach nachträglichen Korrekturen sofort.
- **Gesundheitswert H:** erledigt +1 (max. 365) · 1. verpasster fälliger Tag −1 und
  welk · ab dem 2. in Folge halbiert · H < 1 nach einem großen Baum = kahl.
  Stufen bei H = 1 / 3 / 7 / 14 / 30 / 60 (Pflanze) und 100 / 200 / 365 (Hain).
- **Neue Art hinzufügen:** Erzeuger in `tree/species/` schreiben (gibt ein
  `PlantModel` zurück), in `tree/species/index.ts` und `domain/species.ts` eintragen.
  `src/tree/species.test.ts` prüft automatisch, dass jede Art Stufe für Stufe wächst.
- **Schema-Änderungen** in `db/schema.ts` immer als neue `version(n)` anhängen.

## Pflanzen und Hain

Zwanzig Arten. Natürlich: Laubbaum, Kirschbaum, Apfelbaum, Birke, Trauerweide, Tanne,
Kaktus, Sonnenblume, Olivenbaum, Ahorn, Palme – jede mit eigenem Wuchs, eigenen Blättern
und eigenen Blüten bzw. Früchten, Zapfen, Kätzchen oder Flügelsamen in der Habit-Farbe.

Futuristisch, erfunden (`tree/species/futur.ts`, `futur2.ts`) – sie leuchten in einem Ton nahe der
Habit-Farbe, welk verlieren sie „Energie“, im Garten bleiben sie nachts hell und haben
einen Schein; ihre Leuchtpunkte pulsieren sanft:

- **Kristallbaum:** kantige Glieder in festen Winkeln mit Leuchtader, Prismen-Splitter,
  zur Blüte leuchtende Kristallbüschel
- **Lumenpilz:** ein Turm aus Schirmen, einer nach dem anderen; Leuchtfäden, glühende
  Punkte, schwebende Sporen
- **Orbitalblume:** Energiekern, um den sich Ringe selbst zeichnen; Monde darauf, zuletzt
  öffnen sich Klingen
- **Neonfarn:** eingerollte Triebe am Boden, die sich Wedel für Wedel entrollen; leuchtende
  Sporen und Wedelspitzen
- **Luftqualle:** schwebt an einem Leuchtfaden, der Schirm baut sich in durchscheinenden
  Schichten auf, Tentakel wachsen, ihre Enden glühen
- **Helixranke:** Doppelhelix um einen Stab, leuchtende Knoten an den Kreuzungen, Stern oben
- **Solarbaum:** Arme im rechten Winkel wie eine Platine, sechseckige Solarzellen, Energiepunkte
- **Glutkoralle:** dunkle Basaltkoralle mit glühenden Lavaadern und Polypen in der Habit-Farbe
- **Mondlilie:** gebogener Stiel mit hängenden Monden – von der Sichel bis zum Vollmond –,
  dazu Sterne

Gewählt wird die Art im Formular (zwei Reihen: natürlich und futuristisch); Habits von vor
der Einführung bleiben Laubbäume und sehen unverändert aus (ein Test sichert das ab).
Alle Stufen aller Arten zeigt `baumlabor.html` (nur Entwicklung).

Bis H = 100 wächst die Pflanze selbst bis zur vollen Blüte. Danach entsteht um sie
herum ein Hain: bei H = 100, 150, 200, 270 und 340 kommt je eine Begleitpflanze
dazu, die als Keimling beginnt und mitwächst. Verpasste Tage lassen zuerst die
jüngsten wieder verschwinden.

## Farben

23 Farben (`domain/colors.ts`): Koralle, Apricot, Gold, Rosa, Weinrot, Flieder, Blau, Türkis,
Rot, Orange, Pfirsich, Zitrone, Limette, Smaragd, Mint, Himmelblau, Indigo, Violett, Magenta,
Silber – und drei mehrfarbige: **Regenbogen, Feuer, Polarlicht**. Bei diesen zieht jede Blüte,
Frucht und jeder Leuchtpunkt ihren Farbton aus ihrer Schattierung (`hues` in der Farbdefinition,
`hueOf` in `tree/palette.ts`); Haken, Ringe und Schilder nehmen die stellvertretende Farbe.

## Schatten-Ich (statt Pflanze)

Pro Gewohnheit wählbar: eine dunkle Version von dir, die an jedem Tag stärker wird,
an dem du schwach bist. Ihr steht euch auf demselben Boden gegenüber; die Grenze
zwischen deinem Land und seinem verschiebt sich mit dem Kräfteverhältnis.

- Schattenstärke S: verpasster fälliger Tag +18 % des Abstands zu 100, erledigter Tag −15 %
- dein Licht L = 100 · (1 − e^(−H/25)), Territorium T = (L + 10) / (L + S + 20)
- Lagen: Er herrscht (< 15 %) · Er rückt vor · Patt (40–60 %) · Du drängst ihn zurück · Dein Land (≥ 85 %)
- abgestimmt auf den Baum: von voller Stärke 7 verpasste Tage → „Er herrscht“

Logik in `domain/shadow.ts` (mit Tests), Darstellung in `shadow/ShadowDuel.tsx`.
Im Baumlabor zeigt `baumlabor.html?schatten` alle Lagen.

Seit 11/2026 detailreicher, weiterhin ohne SVG-Filter (bleibt auf dem Handy flüssig):
Licht-Ich mit Umhang, Licht- und Schattenseite, Gürtel, Schwertarm, Leuchtkern, spartanischem
Helmkamm, Schild mit Nieten und Lichtstrahlen; Schatten mit zerfetztem, in Rauch auslaufendem
Umhang, spitzer Kapuze, violettem Kantenlicht, Knochenhand an der Sense, geschliffener Klinge
und – ab „Dunkler Zwilling“ – einer Dornenkrone. Boden mit Verläufen, Gras auf deinem Land,
Dornen auf seinem und einer Lichtsäule an der Frontlinie.

Das Schatten-Ich reagiert (über das transform-Attribut, damit die Drehpunkte stimmen): rückt er
vor, holt er mit der Sense aus und du hebst den Schild; drängst du ihn zurück, stößt dein
Schwert vor; bei „Dein Land“ hältst du es in Siegerpose hoch. Beim Öffnen spielt die Reaktion auf
alles, was seit dem letzten Ansehen passiert ist.

## Ausnahmetage („heute nicht möglich“)

Über „⋯“ in einer Zeile (oder lange drücken) bzw. „Heute nicht möglich …“ in der
Detailansicht lässt sich ein Tag mit Grund aussetzen: Krank, Dienst, Unterwegs,
Familie, Ruhetag oder anderer Grund, optional mit Notiz. Im Kalender der
Detailansicht geht das per langem Druck auch für vergangene Tage.

Ein ausgesetzter Tag zählt wie ein nicht fälliger Tag: kein Welken, die Serie
läuft weiter, der Schatten wird nicht stärker, die Erfolgsquote zählt ihn nicht.
Wird er doch erledigt, gilt „erledigt“. Gespeichert als Abhak-Eintrag mit
`excused: true`, `reason` und optional `reasonNote` (Logik: `domain/excuse.ts`).
Das Blatt zeigt, wie viele Ausnahmen es in den letzten 30 Tagen gab.

## Reihenfolge und Archiv

Einstellungen → „Gewohnheiten“ (`#/gewohnheiten`): Reihenfolge per Ziehen am Griff (oder mit
den Pfeiltasten), so stehen sie auf „Heute“ und im Garten. Pausieren statt löschen: beim
Bearbeiten „Ins Archiv legen“. Archivierte verschwinden aus „Heute“, Garten und Rückblick,
Erfolge bleiben. Technisch bekommt der Zeitplan ab dem Archiv-Tag eine Version „an keinem
Tag fällig“, die alten Tage merkt sich `archived.days`. Dadurch welkt in der Pause nichts,
und nach dem Zurückholen gelten wieder die alten Tage. Backup-Format 8.

## Abwesenheit (Urlaub, Lehrgang, Übung)

Einmal von–bis eintragen statt Tag für Tag (Einstellungen → „Abwesenheit“, oder im Blatt
„Heute nicht möglich?“ über „Länger weg?“). Gilt für alle Gewohnheiten, auch später angelegte,
oder für ausgewählte; Gründe zusätzlich Urlaub und Lehrgang. Jeder Tag darin zählt wie eine
Ausnahme: nichts welkt, die Serie läuft weiter, der Schatten wird nicht stärker. Rückwirkend
eingetragen holt sich ein welkender Baum davon wieder. Abhaken geht trotzdem, ein einzeln
gesetzter Grund hat Vorrang. Solange sie läuft, steht auf „Heute“ ein Hinweis mit „Früher
zurück“. Für „Ausnahmen in den letzten 30 Tagen“ zählen Abwesenheiten nicht mit.

Gespeichert als eigener Zeitraum (Tabelle `absences`, `version(5)`), `useExcuseMap` mischt die
Tage zu den Ausnahmen. Logik in `domain/absence.ts`, Backup-Format 7.

## Erfolge, Monatsquote, lebendiger Garten

- **Erfolge** (Tab „Erfolge“): 49 Abzeichen in sieben Kategorien und vier
  Seltenheiten (Bronze, Silber, Gold, Legendär), dazu Geheimerfolge, die sich
  erst beim Erreichen zeigen. Berechnet aus der Historie (`domain/achievements.ts`),
  Uhrzeit-Erfolge aus dem Zeitstempel der Haken; neu freigeschaltete melden sich
  per Hinweis.
- **Erfolgsquote je Monat**: in jeder Detailansicht und über alle Gewohnheiten
  im Tab „Erfolge“ (`monthlyRates` in `domain/stats.ts`).
- **Drohungen des Schattens**: Sprechblase in der Detailansicht, wechselt täglich
  und reagiert auf Lage, Abhaken und Ausnahmen (`domain/taunts.ts`).
- **Lebendiger Garten**: siehe unten.

## Wochenrückblick

Am Sonntag und Montag wartet auf „Heute“ eine Karte, bis der Rückblick einmal geöffnet
wurde (Sonntag: die laufende Woche, Montag: die vergangene). Dauerhaft erreichbar über
den Tab „Erfolge“, ältere Wochen über die Pfeile. Er zeigt Quote mit Vergleich zur
Vorwoche, die Tage als Balken, längste laufende Serie, erledigte To-dos, was eine Stufe
aufgestiegen ist und jede Gewohnheit Tag für Tag. Offenes lässt sich gesammelt in die
neue Woche legen. Berechnet in `domain/review.ts`, gespeichert wird nichts außer der
Merkhilfe, welcher Rückblick schon gesehen wurde.

## Lebendiger Garten

Eine Landschaft in Schichten, in der man nichts tun muss: Berge, Hügel, Wälder und ein
See, davor eine Wiese mit Gras und Blumen, die zur Jahreszeit passen. Alles folgt der
echten Tageszeit, Jahreszeit und Mondphase; das Wetter wird pro Tag fest gewürfelt
(meist klar, manchmal wolkig, selten Regen mit Regenbogen).

- **Licht:** `garden/palette.ts` färbt Landschaft und Tiere mit dem Licht der Tageszeit
  ein, die Pflanzen bekommen dazu einen passenden CSS-Filter.
- **Leben:** Vogelzüge, Enten, grasende Rehe, Hase, Bienen, Schmetterlinge, Fledermäuse,
  Igel, Eule, Glühwürmchen, Sternschnuppen, fallendes Laub, Schnee und Regen. Pflanzen, denen
  es gut geht, verlieren ab und zu eine Blüte, welkende ein trockenes Blatt.
- **Leistung:** Unbewegtes liegt in eigenen SVGs und die Wiese ist ein Kachelbild, beides
  zeichnet der Browser nur einmal. Bewegtes sind eigene Elemente mit CSS-Animation auf
  `transform`/`opacity`, die auf dem Grafikchip laufen. Bei „Bewegung reduzieren“ bleibt das
  Bild stehen und die Tiere fehlen.

In der Entwicklung zum Ausprobieren: `?zeit=nacht&saison=winter&wetter=regen&mond=0.5`.

## To-dos für Tag und Woche

Eigener Reiter, von „Heute“ aus auch per Wischen nach links erreichbar: Zwischen allen
Hauptansichten lässt sich waagerecht wischen (`components/SwipePager.tsx`). Die Seite
folgt dem Finger, es ist aber immer nur eine Ansicht gerendert. Senkrechtes Wischen
scrollt wie gewohnt, der Bildschirmrand bleibt der Zurück-Geste des Systems überlassen.

Ein To-do gilt für einen Tag oder für eine Woche und steht in einem der Abschnitte
Überfällig, Heute, Diese Woche, Später oder Erledigt (`domain/todos.ts`). Offenes
wandert nicht von selbst weiter, sondern bleibt als überfällig sichtbar, bis es
erledigt oder neu gelegt ist. Wochenaufgaben werden am Sonntag dringend. Was dringend
ist, zeigt auch die Karte auf „Heute“, der Zähler an der Leiste und (falls das Gerät
es kann) die Zahl am App-Symbol. Gespeichert in der Tabelle `todos`, im Backup enthalten.

**Wiederkehrend:** Täglich, wöchentlich, alle 2 Wochen, monatlich oder jährlich; Wochenaufgaben
wöchentlich oder alle 2 Wochen (`domain/repeat.ts`). Eine Reihe hat immer genau einen offenen
Termin. Beim Abhaken entsteht der nächste, bleibt er liegen, steht er als überfällig da, statt
dass sich Termine stapeln. Monatstage hängen am ersten Termin: Der 31. wird im Februar zum 28.
und danach wieder zum 31. Weggeklickte Erinnerungen kommen beim nächsten Termin wieder, ein
„1 Std.“ aus dem Banner gilt nur einmal. In der Kalenderdatei steht nur der jeweils aktuelle Termin.

**Erinnerungen und ihre Grenze:** Ohne Server kann eine Web-App nichts auslösen, solange
sie geschlossen ist; geplante Benachrichtigungen gibt es im Web nicht.

| App-Zustand | Was passiert |
|---|---|
| offen | Banner zur Uhrzeit (Erledigt, 1 Std., Morgen, OK), wird nach 12 s oder per Wischen zur kleinen Glocke, `components/ReminderHost.tsx` |
| läuft noch im Hintergrund | zusätzlich Benachrichtigung, falls erlaubt (Klick-Verhalten in `public/sw-extra.js`) |
| geschlossen | nichts; Verpasstes kommt beim nächsten Öffnen |
| geschlossen, Kalender genutzt | der Kalender des Handys erinnert (`domain/ics.ts`, `lib/calendar.ts`) |

Ein To-do kann beliebig viele Erinnerungen haben, auch an verschiedenen Tagen. Im Blatt
gelten die Uhrzeiten für den gewählten Tag, antippen setzt oder entfernt sie. Wandert das
To-do auf einen anderen Tag, wandern die Erinnerungen mit. Sind mehrere verpasst, kommt
pro To-do nur ein Banner, „OK“ räumt alle fälligen ab und lässt die späteren stehen.
Gespeichert werden nur offene Erinnerungen (Feld `reminders`, `version(4)` übernimmt die
frühere Einzel-Erinnerung; Backup-Format 4, ältere Backups bleiben lesbar).

In der Kalenderdatei wird jede künftige Erinnerung ein eigener Termin mit Alarm zur
Uhrzeit, ob der Kalender den Alarm übernimmt, hängt von der Kalender-App ab. Für echte
Push-Nachrichten siehe „Erweiterungen“.

**iPhone:** Im Teilen-Menü fehlt der Kalender, und eine in „Dateien“ gespeicherte Datei
trägt iOS nicht von selbst ein. Hain ruft deshalb im selben Fenster `…/kalender/*.ics`
auf, dort antwortet der Service Worker (`public/sw-extra.js`) mit `text/calendar` aus
einem Cache. Antwortet er nicht, bleibt der Weg über die Datei.

## Tagesziele: Menge oder Dauer

Statt nur abzuhaken kann eine Gewohnheit ein Tagesziel haben (Formular, „Ziel pro Tag“):

- **Menge**, z. B. 8 Gläser oder 2 Liter. Ein Tipp auf die Zeile in „Heute“ zählt den
  eingestellten Schritt dazu (auch 0,25), der Ring füllt sich.
- **Dauer**, z. B. 30 Minuten. Ein Tipp startet bzw. stoppt einen Timer. Gespeichert wird nur
  der Startzeitpunkt (Meta `timer.<id>`), er läuft also auch bei geschlossener App weiter.
  Die Minuten zählen für den Tag, an dem er gestartet wurde; mehr als 12 h gelten als
  vergessen und werden mit Hinweis auf 12 h begrenzt.

Genau eintragen, abziehen oder für vergangene Tage nachtragen: „⋯“ bzw. lange drücken, oder in
der Detailansicht (dort auch Durchschnitt, Gesamt und bester Tag). Gespeichert wird pro Tag die
Menge (`Checkin.amount`); erreicht heißt `done: true`, damit rechnen Baum, Serien und Schatten
unverändert. Ein geändertes Ziel gilt ab dann, erledigte Tage bleiben erledigt. Ein Haken ohne
Menge (Kalender, frühere Tage) zählt als erreichtes Ziel. Logik in `domain/goal.ts`,
Backup-Format 6.

## Notizen pro Tag

Unter „Heute“ gibt es ein Notizfeld zum ausgewählten Tag (über die Wochenleiste
auch für vergangene Tage). Gespeichert wird automatisch in der Tabelle `dayEntries`
(`version(2)` in `db/schema.ts`), eine Notiz pro Kalendertag, unabhängig von Habits.
Notizen sind im Backup enthalten (Backup-Format 2; ältere Backups lassen sich weiter
einspielen).

## Stimmung pro Tag

Unter „Heute“ über der Notiz: fünf Gesichter (😞 🙁 😐 🙂 😄), ein Tipp speichert,
nochmal tippen nimmt es zurück – auch für vergangene Tage über die Wochenleiste.
Gespeichert als `mood` (1–5) im `DayEntry` des Tages, zusammen mit der Notiz; keine
neue Schema-Version nötig, weil das Feld nicht indiziert ist. Backup-Format 9
(Einträge mit nur Stimmung, ohne Notiz, bleiben erhalten).

Auswertung in `domain/mood.ts`:

- **Erfolge → „Stimmung · letzte 30 Tage“:** Schnitt und Verteilung über die Gesichter.
- **„Was deinen Tagen guttut“:** je Gewohnheit der Schnitt an erledigten Tagen gegen
  den an fälligen, nicht ausgesetzten, verpassten Tagen (heute zählt noch nicht).
  Erst ab je 4 bewerteten Tagen auf beiden Seiten und einem Unterschied ab 0,3; die
  drei größten werden gezeigt. Ausdrücklich als Zusammenhang, nicht als Ursache.
- **Wochenrückblick:** Stimmungs-Schnitt der Woche unter der Quote.

## Plan und Routinen (aus „Die 1%-Methode“)

- **Plan je Gewohnheit** („Wann und wo?“ im Formular): z. B. „Nach dem Dienst“ oder
  „Um 6:30 Uhr im Flur“. Steht klein unter dem Namen, solange sie offen ist. Feld
  `Habit.plan` (max. 80 Zeichen).
- **Routinen** = Gewohnheiten stapeln: Einstellungen → Reihenfolge, Routinen & Archiv →
  Neue Routine. Name, Symbol, optionaler Anker („Nach dem Aufstehen“) und die Kette in
  fester Reihenfolge. Auf „Heute“ stehen die fälligen Glieder als Karte an der Stelle
  der ersten; die nächste offene ist hervorgehoben, abhaken geht trotzdem in jeder
  Reihenfolge. Komplett → Karte leuchtet auf, Hinweis „… geschafft“. Eine Gewohnheit
  steckt in höchstens einer Routine. Tabelle `routines` (`version(6)`), Logik in
  `domain/routine.ts`, Backup-Format 10.

## Jahreszeiten an den Pflanzen

Die natürlichen Arten folgen der echten Jahreszeit (`seasonalLook` in `domain/species.ts`,
`seasonal` in `tree/palette.ts`): Laubbäume (Laubbaum, Kirsche, Apfel, Birke, Weide, Ahorn)
färben sich im Herbst rot bis golden; im Winter liegt Schnee auf Stamm und starken Ästen, das
Laub ist bereift, Tannen tragen Schneehauben; im Frühling frisches Hellgrün. Immergrüne bekommen
nur Schnee und Reif, erfundene Arten bleiben unverändert. Bewusst ohne kahle Winterbäume – kahl
heißt in Hain „eingegangen“. Welke Pflanzen bleiben in jeder Jahreszeit eindeutig welk.
Ausprobieren: `?saison=herbst` (nur Entwicklung).

## Erfolge als Bild teilen

Freigeschaltete Erfolge antippen: `lib/achievementImage.ts` malt eine Medaille in der Farbe der
Seltenheit mit Strahlenkranz, Titel und Beschreibung (1080 × 1350, direkt auf die Leinwand –
Safari-sicher). Geteilt und gesichert wie das Gartenbild (gemeinsames `ImageSheet` in
`components/ShareHost.tsx`).

## Seltene Mutationen und Herbarium

Etwa jede 16. Pflanze trägt eine seltene Laubfarbe – Goldlaub, Silberlaub, Nachtlaub,
Feuerlaub oder Regenbogenlaub. Welche, steht allein im Seed (`domain/mutation.ts`), gespeichert
wird nichts. Zu sehen als ✨ im Garten, auf der Detailseite und schon in der Formular-Vorschau
(„Andere Form“ würfelt neu). Dazu ein geheimer Erfolg.

**Herbarium** (Erfolge → Herbarium): Sammelalbum aller 20 Arten und 5 Mutationen. Eine Art
zählt, sobald eine Pflanze von ihr einmal geblüht hat (H ≥ 60, auch wenn sie später welkt oder
im Archiv liegt), eine Mutation ab dem Busch. Unentdecktes als dunkler Umriss. Erfolge für 5, 10
und alle Arten. Logik in `domain/herbarium.ts`.

## Gartendeko

Erfolge schalten Deko frei, die von selbst im Garten erscheint (`garden/Decor.tsx`), nach den
Pflanzen: Gartenbank (Perfekte Woche), Vogelhaus (100 Haken), Rosenbogen (Sieben auf einen
Streich), Laterne – leuchtet abends und nachts – (Ein Monat dran), Seerosenteich (Erster Hain),
Steinkreis mit glühenden Runen (Schatten besiegt), Brunnen (Perfekter Monat), Kristall-Obelisk
(Futurist). Antippen zeigt, wofür es sie gab.

## Darstellung: Kompakt, Normal, Groß

Einstellungen → Darstellung oder direkt auf der To-do-Seite (A− / A+). Ändert die Zeilen
auf „Heute“ und „To-dos“ (Bildgröße, Abstände, Schrift), den Garten (4 / 3 / 2 Spalten) und
die Erfolge (Kompakt: 3 Spalten). Kompakt zeigt deutlich mehr auf
einmal (im Test 10 statt 6 Gewohnheiten auf einem iPhone-Bildschirm). Gespeichert in den
Einstellungen (`Settings.density`), auch im Backup. Umgesetzt mit `data-density` am
Wurzelelement und CSS in `index.css`.

## Nie zweimal aussetzen

Wurde eine Gewohnheit am letzten fälligen Tag verpasst, steht heute in ihrer Zeile
„⚠️ Gestern hast du’s schon verpasst“ (bei anderen Wochentagen „Am Montag …“, ab zwei
Fehltagen „Schon 3× in Folge verpasst“) – passend zur Regel, dass ab dem zweiten Fehltag
in Folge der Baum halbiert wird. Ausgesetzte und nicht fällige Tage zählen nicht als
verpasst. Nur für heute und nur, solange die Gewohnheit offen ist. Logik in
`domain/missed.ts`.

## Belohnung für einen perfekten Tag

Sobald das Letzte für heute abgehakt ist (egal wo), zeigt `components/Celebration.tsx`
einen Effekt passend zu Tages- und Jahreszeit – Blütenregen, Laub, Schnee oder aufsteigende
Glühwürmchen – und eine Karte, auf der der Baum des Tages wächst, mit der Serie perfekter
Tage (`domain/perfect.ts`; Ausgesetztes zählt nicht, Tage ohne Fälliges unterbrechen nichts).
Die große Feier einmal am Tag, danach nur der kurze Effekt. Beim Laden und nach Mitternacht
wird nur gemerkt, nicht gefeiert. Bis zum Tageswechsel feiert der Garten mit: tagsüber
Regenbogen und Funkeln, abends und nachts goldene Glühwürmchen. Bei „Bewegung reduzieren“
bleibt nur die Karte.

## Vorlagen

16 fertige Gewohnheiten in `domain/templates.ts` (Wasser trinken 8 Gläser, Lesen 20 min,
Laufen Mo/Mi/Fr, Liegestütze 50 Wdh., Kein Social Media als Schatten-Ich …). Auf dem
leeren „Heute“ stehen die ersten sechs, im Formular „Neue Gewohnheit“ alle als
wischbare Leiste. Ein Tipp füllt Name, Symbol, Farbe, Tage, Ziel und Bild aus;
Pflanzenart und Startdatum bleiben frei. Direkt aufrufbar als `#/neu/<id>`, z. B.
`#/neu/wasser`. Gespeichert wird keine Verbindung zur Vorlage – es ist danach eine
ganz normale Gewohnheit.

## Navigation

Sechs Reiter: **Heute · To-dos · Ziele · Training · Garten · Erfolge** (auch per Wischen).
Die Einstellungen sitzen hinter dem Zahnrad oben rechts auf „Heute“ und „Erfolge“.

## Ziele: Woche, Monat, Jahr, langfristig

Reiter „Ziele“ (`#/ziele`):

- **Wochen-, Monats- und Jahresziele** – frei formuliert, wahlweise mit Zahl („Gym 3 Mal“,
  „Laufen 60 km“). Mit +/− hochzählen oder abhaken. Am Ende des Zeitraums zeigt die
  Seite die Bilanz des Vorzeitraums (Woche, Monat, Jahr); „Offenes übernehmen“ trägt Unerledigtes
  in den neuen Zeitraum. Gespeichert wird je Ziel der Zeitraum (Montag, Monatserster bzw. 1. Januar).
  Vorausplanen (`canPlanAhead`): am Wochenende die nächste Woche, in der letzten Monatswoche den
  nächsten Monat, im Dezember das nächste Jahr – die Ziele werden zum Beginn von selbst aktuell.
- **Große Ziele** – Ziel, Warum, Bis wann, Ausgangslage, Zeit pro Woche. Danach
  entsteht mit Claude ein Plan aus Etappen und kleinen Aufträgen:
  1. Hain baut die Anfrage (`buildPlanPrompt` in `domain/bigGoals.ts`) und gibt sie über
     das Teilen-Menü an die Claude-App weiter (sonst: kopieren, claude.ai öffnen).
  2. Claude stellt Rückfragen und antwortet am Ende mit einem Block im Format `HAIN-PLAN`
     (`## Etappe | bis JJJJ-MM-TT`, darunter `- Auftrag`, erledigte als `- [x]`).
  3. Antwort zurück in Hain einfügen → Vorschau → „Plan übernehmen“.
  Der Leser (`parsePlan`) ist tolerant (Nummerierung, Fettdruck, Codeblöcke).
  „Plan mit Claude überarbeiten“ schickt den aktuellen Stand samt Erledigtem mit;
  gleichlautende Aufträge behalten ihren Haken. Kein API-Schlüssel, keine Kosten.
- Ein Auftrag lässt sich mit „Diese Woche erledigen“ als Wochen-To-do einplanen;
  Haken in den To-dos und im Ziel bleiben gleich (`Todo.goalRef`).

## Training

Reiter „Training“ (`#/training`): Übung wählen (Vorschläge oder eigene), jeden Satz mit
Gewicht und Wiederholungen eintragen. Die Karte zeigt, was du **letztes Mal** gemacht
hast, schlägt den passenden Satz vor und vergleicht Satz für Satz (▲ +2,5 kg / ▼ −1 Wdh).
Darunter Volumen und geschätztes Maximum (1RM nach Epley) gegenüber dem letzten
Training; 🏆 markiert einen neuen Bestwert. Übungen mit Körpergewicht (Klimmzüge, Dips)
zählen Zusatzgewicht. Pro Übung (`#/uebung/:id`): Bestwerte, Verlaufskurve, alle
Trainings. Vergangene Tage lassen sich nachtragen.

**Workouts** (z. B. „💪 Arme“ mit vier Übungen, „🛡️ Brust“): anlegen aus Vorlage oder frei,
Übungen sortieren, eigene dazutippen. „Starten“ holt alle Übungen des Workouts unter seiner
Überschrift ins Training; jeder Satz merkt sich sein Workout (`WorkoutSet.workoutId`), daher
bleibt die Einteilung auch in „Letzte Trainings“ erhalten. Gruppierung in `domain/workouts.ts`
(`dayGroups`). Workout löschen lässt Übungen und Sätze stehen. Begonnene, noch leere Übungen
merkt sich `lib/trainingPending.ts` im localStorage (übersteht, dass iOS die App beendet);
fehlt trotzdem etwas, holt „Fehlende Übungen“ den Rest des Workouts. Jede Übung kann eine
**Notiz** haben (Sitzeinstellung, Griff), die auf der Trainingskarte steht.

**Pausen-Timer** (`lib/restTimer.ts`, `components/RestTimer.tsx`): Nach jedem Satz (nur heute,
nicht beim Nachtragen) läuft über der Leiste die Pause herunter – Standard 90 s, mit −15/+15
angepasst merkt sich jede Übung ihre Pause (`Exercise.restSeconds`). Das Ende steht als
Zeitstempel im localStorage, der Timer übersteht also Sperrbildschirm und Neustart. Am Ende
zwei kurze Töne per Web Audio (`lib/beep.ts`; der AudioContext wird beim Antippen von
„Satz eintragen“ freigeschaltet, wie Safari es verlangt). Abschaltbar in den Einstellungen.

**Ziele zählen Training** (`PeriodGoal.auto = 'training'`): Ein Ziel mit Zahl kann die
Trainingstage im Zeitraum selbst zählen; bei Titeln wie „Gym“ oder „Training“ ist das
vorgeschlagen. Der Stand wird nie gespeichert, sondern beim Lesen aus den Sätzen berechnet
(`withAutoAmounts`).

**Progression** (`progressionFor` in `domain/gym.ts`): Hat beim letzten Training jeder Satz
mit dem Arbeitsgewicht die Wiederholungen des ersten erreicht, schlägt die Karte mehr Gewicht
vor (+2,5 kg, unter 20 kg +2 kg; ohne Zusatzgewicht eine Wiederholung mehr), sonst „Gewicht
halten“. Eingetragene Sätze lassen sich antippen und im Blatt ändern oder löschen.

**Körpergewicht** (`#/gewicht`, `domain/bodyWeight.ts`): ein Wert pro Tag (Tabelle `bodyWeights`,
Dexie v9, Backup-Format 13). Trends rechnen mit dem gleitenden 7-Tage-Durchschnitt, weil das
Gewicht von Tag zu Tag schwankt. Optionales Zielgewicht (`Settings.bodyTarget`) mit Fortschritt,
Verlauf der letzten 90 Tage. Schnell-Eintrag über die Karte im Training.

**Wochenplan** (`Workout.days`, 0 = Montag): Laut Plan heute dran geht in `nextWorkout` vor dem
Wechsel nach „am längsten her“; „Heute“ zeigt „Heute dran ›“, der Trainings-Reiter sortiert es nach oben.

**Scheibenrechner** (`platesFor` in `domain/gym.ts`): Scheiben pro Seite auf der 20-kg-Stange
(25 … 1,25 kg), pro Übung ein-/ausklappbar (localStorage `hain.scheiben`).

**Ziele zählen Gewohnheiten** (`PeriodGoal.auto = 'habit'`, `habitId`): abgehakte Tage der Gewohnheit
im Zeitraum, beim Lesen berechnet; heißt das Ziel wie eine Gewohnheit, ist sie vorgeschlagen.

## Tests mit fester Uhr

Was von Wochentag oder Uhrzeit abhängt (To-dos, Tagesziele), läuft über `e2e/uhr.mjs` immer an
einem Mittwochmittag (9.12.2026, 12:00) – im Browser und im Testskript dieselbe Zeit.

## Heute als Zentrale

Unter den To-dos zeigt „Heute“ (`components/TodayHub.tsx`) als Reihe kleiner Kacheln, was bei Training und Zielen dran
ist: das Workout, dessen letztes Training am längsten her ist (mit „Starten“), den Stand der
Wochenziele und den nächsten Auftrag des großen Ziels (direkt abhakbar). Der Wochenrückblick
enthält zusätzlich die Ziele der Woche, erledigte Aufträge und das Training (Tage, Volumen zur
Vorwoche, Workouts, neue Bestwerte).

Datenbank-Version 8 (Tabellen `bigGoals`, `periodGoals`, `exercises`, `workoutSets`, `workouts`),
Backup-Format 12 – ältere Backups bleiben lesbar.

## Teilen

- **Hain weitergeben** (Zahnrad → Einstellungen → Teilen): QR-Code und Link zur App. Der Code
  wird mit [uqr](https://github.com/unjs/uqr) erzeugt, erst beim Öffnen geladen und ist
  immer dunkel auf weiß, damit ihn jede Kamera liest. Daten werden dabei nicht geteilt.
- **Garten als Bild** (Garten → Teilen-Knopf oben rechts, oder Einstellungen):
  `lib/gardenImage.tsx` malt ein PNG in 1080 px Breite – 4:5 bis sechs Pflanzen, darüber
  hochkant 9:16. Himmel und Wiese der aktuellen Jahreszeit bei Tageslicht, die echten
  Pflanzen in Reihen mit Tiefe (Anordnung in `garden/shareLayout.ts`), Namen wahlweise
  aus. Geteilt über das Teilen-Menü des Handys (`navigator.share` mit Datei), sonst
  „Bild sichern“ als Download.

## Sicherheit

- **Kein Backend, keine Konten, keine Schlüssel** – Daten verlassen das Gerät nur, wenn man sie
  selbst teilt (Backup, Anfrage an Claude, Bilder).
- **Content-Security-Policy** per Meta-Tag (nur im Build, `csp()` in `vite.config.ts`): nur eigene
  Skripte und Verbindungen, Bilder auch als data:/blob:. Der Entwicklungsserver bleibt ohne,
  weil er Inline-Skripte zum Neuladen braucht.
- **Backup-Import** (`parseBackup`): höchstens 25 MB und 1 Mio. Einträge, Kennungen nur
  `[A-Za-z0-9_.:-]{1,64}`, doppelte Gewohnheiten werden mit klarer Meldung abgelehnt, Namen
  gekürzt, Farben nur aus der eigenen Liste. Kalenderdatei: Kennungen und Steuerzeichen gefiltert.
- Eingefügte Claude-Antworten werden auf 30 000 Zeichen und Zeilen auf 400 Zeichen begrenzt.

## Erweiterungen (vorbereitet)

- **Sync (z. B. Supabase):** IDs sind UUIDs, jeder Datensatz hat `updatedAt`,
  gelöschte Habits bleiben als Grabstein (`deleted: true`), abgehakte Tage werden
  mit `done: false` statt gelöscht zurückgenommen – damit lässt sich „neuester
  Stand gewinnt“ zusammenführen. Andocken in `db/repo.ts`.
- **Push-Erinnerungen:** brauchen einen Server, der die Nachricht verschickt
  (Web Push mit VAPID-Schlüsseln, z. B. als Supabase-Funktion) und Code im Service
  Worker (dann `injectManifest` statt `generateSW` in `vite.config.ts`). Auf dem
  iPhone nur für die installierte App, ab iOS 16.4.
