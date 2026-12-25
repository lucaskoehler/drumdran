# Drum und Dran

Liedermappe für die Zungentrommel (C-Dur, 15 Töne): Lieder als Zahlen eingeben, nach Kategorien ordnen, als einheitliche A4-Blätter ansehen und drucken. Fürs iPhone gebaut, läuft auf dem eigenen Server und braucht kein Konto.

## Abspielen

Jedes Lied lässt sich in der Liste und beim Bearbeiten anhören. Die Zahlen enthalten keine Notenlängen, deshalb gilt: Jede Zahl ist ein Schlag, `–` hält den Ton einen Schlag länger, `|` zählt nicht, und nach jeder Zeile folgt eine kurze Atempause.

### Klang der eigenen Trommel

Ohne weitere Dateien erzeugt die App einen Klang, der einer Zungentrommel ähnelt. Mit eigenen Aufnahmen klingt die Vorschau wie das echte Instrument: jede Zunge einzeln anschlagen, ausklingen lassen und als Datei in `data/klaenge` ablegen. Die Dateien heißen wie der Ton, als `m4a`, `mp3`, `wav` oder `ogg`:

| Zahl | tief 3 4 5 6 7 | Mitte 1 2 3 4 5 6 7 | hoch 1 2 3 |
| --- | --- | --- | --- |
| Datei | `e3 f3 g3 a3 h3` | `c4 d4 e4 f4 g4 a4 h4` | `c5 d5 e5` |

Es müssen nicht alle sein. Fehlende Töne werden aus der nächstgelegenen Aufnahme umgestimmt. Danach die App neu laden. Fremde Aufnahmen gehören nicht ins Repository.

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
  klaenge/             eigene Aufnahmen der Trommel (optional)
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
