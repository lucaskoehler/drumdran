# Drum und Dran

Liedermappe für die Zungentrommel (C-Dur, 15 Töne): Lieder als Zahlen eingeben, nach Kategorien ordnen, als einheitliche A4-Blätter ansehen und drucken. Fürs iPhone gebaut, läuft auf dem eigenen Server und braucht kein Konto.

## Liedtext und Silben

Der Liedtext steht unter den Zahlen, jede Silbe unter ihrem Ton. Die App trennt deutsche und englische Texte selbst. Passen Silben und Zahlen nicht zusammen, bleibt die Zeile am Stück, und beim Bearbeiten erscheint ein Hinweis. Dann hilft man von Hand nach: `dia-mond` trennt ein Wort, `wer_` hält eine Silbe über die nächste Zahl.

## Kategorien

Ein Lied kann in mehreren Kategorien stehen. Auf den Blättern erscheint es dann in jeder davon, neu hinzugefügt immer am Ende. Geändert wird es nur einmal.

Die Reihenfolge der Lieder und Kategorien ändert man in der Liste: am Griff links ziehen. Sie gilt auch für die Blätter.

## Neue Lieder mit KI

Das Info-Symbol oben rechts enthält einen fertigen Text für Chatbots. Kopieren, das gewünschte Lied ergänzen und die Antwort unter **Neues Lied** einfügen.

## Kindermodus

Für Trommeln mit farbigen Aufklebern: Die Zahlen stehen in Kreisen in der Farbe ihrer Zunge. Einschalten lässt er sich für ein Lied oder für eine ganze Kategorie. Farben haben 1 bis 7 und das hohe 1, Töne ohne Aufkleber sind grau. Bei einer Kategorie im Kindermodus zeigt das Deckblatt alle Farben mit Zahl und Note.

## Installation mit Portainer

1. Weil das Image auf GitHub zuerst privat ist, braucht Portainer Zugriff auf `ghcr.io`. Ist dort unter **Registries** schon ein Token mit dem Recht `read:packages` hinterlegt, reicht das.

2. In Portainer **Stacks → Add stack**, Name `drumdran`, **Web editor**, den Inhalt der [`compose.yaml`](compose.yaml) einfügen und **Deploy the stack**. Die Daten landen in `/opt/stacks/drumdran/data`, den Ordner legt Docker selbst an.

3. Danach läuft die App unter `http://<server>:8097`. Beim ersten Start sind ein paar Lieder schon drin.

### Hinter Nginx Proxy Manager

Neuen Proxy Host anlegen, zum Beispiel `drumdran.home.<deine-domain>`, Ziel `http://<server-ip>:8097`, Wildcard-Zertifikat auswählen und **Force SSL** einschalten. Mit HTTPS öffnet „Drucken“ am iPhone direkt das Teilen-Menü. Über **Teilen → Zum Home-Bildschirm** liegt die App wie jede andere auf dem iPhone.

Die App hat keine Anmeldung. Stell sie nicht ins offene Internet, sondern erreiche sie von unterwegs über das VPN.

### Uptime Kuma

HTTP-Monitor auf `https://drumdran.home.<deine-domain>/health`. Die Antwort enthält `"status":"ok"`, die Version und die Anzahl der Lieder.

## Updates

Jeder Push auf `main` testet die App und baut danach `ghcr.io/lucaskoehler/drumdran:latest` für x86 und ARM. In Portainer den Stack öffnen, **Editor → Update the stack** und dabei **Re-pull image and redeploy** einschalten. Ein Git-Tag wie `v0.1.0` erzeugt zusätzlich das Image `:0.1.0`, dazu gibt es jede Version mit kurzem Commit-Hash (`sha-1a2b3c4`).

## Daten und Backup

```
data/
  mappe.json           Lieder, Kategorien und Aussehen
  mappe.vorher.json    der Stand vor der letzten Änderung
```

Den Ordner einfach mitsichern. Ist `mappe.json` einmal beschädigt, nimmt der Server den vorigen Stand und hebt die defekte Datei auf. Sollen die Dateien einem bestimmten Benutzer auf dem Host gehören, in der `compose.yaml` zusätzlich `PUID` und `PGID` setzen.

## Entwicklung

```sh
npm ci
npm run dev                       # http://localhost:8080, Daten in ./data
npm test                          # Kern und Server
npx playwright install chromium   # einmalig
npm run test:ui                   # Oberfläche im Browser
docker build -t drumdran:test . && sh test/container.sh drumdran:test
```

Schrift: Nunito (SIL Open Font License), ergänzt um Ziffern mit Punkt oben und unten. PDF: jsPDF (MIT). Symbole: Lucide (ISC).
