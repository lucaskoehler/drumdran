# Hinweise für die Arbeit an Drum und Dran

- Sprache der Oberfläche, Meldungen, Kommentare und Commits: Deutsch.
- Vor jedem Commit `npm test` und `npm run test:ui` laufen lassen. Alle Tests müssen grün sein.
- Änderungen kommen als Pull Request. Lucas merged und vergibt den Versions-Tag selbst.
- Das Repository ist öffentlich: keine privaten Daten, Adressen oder Zugänge hineinschreiben. Liedtexte und Melodien nur, wenn sie gemeinfrei oder selbst geschrieben sind.
- Die App muss schlicht bleiben. Zu viele Funktionen oder Einstellungen sind für die Nutzerin eine Hürde.

## Aufbau

- `web/core.js`: Schreibweise der Töne, Umwandeln von Text, Layout der A4-Blätter in mm. Ohne Zugriff auf die Seite, läuft auch in Node. Vorschau und PDF zeichnen dieselben Anweisungen (`ops`), deshalb nie nur eines von beiden ändern.
- `web/app.js`: Bedienung. `web/api.js`: Verbindung zum Server und Speichern von PDF. `web/theme.js`: Dunkelmodus vor dem ersten Zeichnen.
- Fenster mit Feldern über `openQuiet` öffnen, sonst springt am iPhone die Tastatur auf. Das Bearbeiten beginnt immer im Reiter „Text“.
- `server/`: Node ohne Abhängigkeiten. Gespeichert wird nur über `Store.change` (nacheinander, erst Platte, dann Speicher). `start.json` sind die Lieder für den allerersten Start.
- Töne werden als `5,` (tief), `1` (Mitte), `1'` (hoch), `|` (Gruppe) und `-` (klingen lassen) gespeichert. Im Textfeld stehen dafür die Zeichen U+0323 und U+0307.
- Silben (`splitWord`, `syllables` in `web/core.js`): automatisch nach Sprechsilben, Deutsch oder Englisch je Lied (`language`). Zugeordnet wird nur, wenn die Anzahl genau zu den Zahlen passt, sonst steht der Text am Stück darunter. Von Hand: `Al-le` trennt, `wer_` hält eine Silbe über die nächste Zahl. Der gespeicherte Text bleibt unverändert.
- Festes Raster (`layoutSong`): Im ganzen Lied haben alle Zahlen denselben Abstand und stehen untereinander, Silben mittig darunter. Abstände nie von der Wortlänge abhängig machen, das wirkt unruhig (Rückmeldung von Lucas).
- Die Trommel hat 15 Zungen: tief 3 bis 7, Mitte 1 bis 7, hoch 1 bis 3 (E3 bis E5). Das Tastenfeld bietet nur diese an, andere Töne in vorhandenen Liedern bleiben gültig.
- Aussehen: `TONGUES` in `web/app.js` zeichnet die Trommel mit der echten Lage der Zungen. Die Farbfelder nie neu erzeugen, solange das Fenster offen ist, sonst schließt sich die Farbauswahl.
- Kindermodus (`kids` an Lied oder Kategorie): Zahlen stehen in Kreisen in der Farbe der Aufkleber (`KIDS`, `sticker` in `web/core.js`, dieselben Werte als `.k1` bis `.k7` in `web/styles.css`). Aufkleber haben nur 1 bis 7 und das hohe 1, andere Töne sind grau. Die eigenen Zahlenfarben gelten dann nicht.
- Der Text für Chatbots steht in `web/index.html` (`#prompt`). Ändert sich die Schreibweise der Töne oder Silben, muss er mit angepasst werden.
- Kein Abspielen von Liedern: Die Zahlen enthalten keinen Rhythmus (Entscheidung vom 25.12.2026).
- `web/fonts/lied-*.ttf` sind Nunito mit zusätzlichen Ziffern samt Punkt (Ligatur mit U+0307 und U+0323). Nicht durch das normale Nunito ersetzen, sonst verrutschen die Punkte im Textfeld.
- Ein Lied kann in mehreren Kategorien stehen: `cats` am Lied ist `{ Kennung: Platz }`, jede Kategorie sortiert nach ihrem eigenen Platz. Das alte Feld `cat` wird nur noch gelesen.
- Reihenfolge: In der Liste per Griff ziehen (`setOrder`, `lift`, `place`, `drop` in `web/app.js`), Lieder innerhalb ihrer Kategorie, Kategorien als Ganzes. Während des Ziehens nie neu zeichnen, sonst reißt die Bewegung ab. Der Server nummeriert neu (`PUT /api/order`), „Sonstige“ steht immer zuletzt.
- Neue Lieder kommen ans Ende ihrer Kategorie, damit schon gedruckte Blätter gültig bleiben. Jede Kategorie beginnt auf einem neuen Blatt und hat ein Deckblatt nur mit ihrem Namen, im Kindermodus der Kategorie zusätzlich mit der Farbleiste (Farbe, Zahl, Note). Lieder ohne Kategorie heißen „Sonstige“ (`REST`) und haben ebenfalls ein Deckblatt.
- Farben stehen als Variablen oben in `web/styles.css`: Beere (`--acc`) für Hauptaktionen, Apricot (`--tint`) für Kategorien. Schriftgrößen der Oberfläche: 26, 18, 16, 14.
- Der Server hängt in der Startseite an jede Datei eine Kennung (`buildIndex` in `server/index.js`). Sonst mischt ein Zwischenspeicher nach einem Update neue Seite und alten Code (so passiert bei v0.3.0). Neue Dateien in `web/index.html` immer mit `src` oder `href` einbinden.
- Strenge CSP: keine eingebetteten Skripte, nichts von fremden Servern. jsPDF liegt in `web/vendor` (`npm run build:vendor` nach einem Update).
