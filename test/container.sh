#!/bin/sh
# Prüft ein gebautes Image: startet, speichert auf der Platte, übersteht einen neuen Container, läuft ohne Root.
# Aufruf: sh test/container.sh <image>
set -eu
IMAGE="$1"; NAME="drumdran-test-$$"; DIR="$(mktemp -d)"
trap 'docker rm -f "$NAME" >/dev/null 2>&1 || true; docker run --rm --entrypoint rm -v "$DIR:/d" "$IMAGE" -rf /d/mappe.json /d/mappe.vorher.json >/dev/null 2>&1 || true; rmdir "$DIR" 2>/dev/null || true' EXIT
up() {
  docker run -d --name "$NAME" -p 127.0.0.1::8080 -v "$DIR:/data" "$IMAGE" >/dev/null
  for _ in $(seq 60); do
    [ "$(docker inspect -f '{{.State.Health.Status}}' "$NAME")" = healthy ] && break
    sleep 1
  done
  [ "$(docker inspect -f '{{.State.Health.Status}}' "$NAME")" = healthy ] || { docker logs "$NAME"; echo "FEHLER: Container wird nicht gesund"; exit 1; }
  URL="http://$(docker port "$NAME" 8080 | head -1)"
}
up
curl -fsS "$URL/" | grep -q '<title>Drum und Dran</title>'
curl -fsS -X PUT -H 'Content-Type: application/json' -d '{"title":"Containertest","cats":{},"pos":99,"rows":[{"n":"1 2 3","t":""}]}' "$URL/api/songs/ct" >/dev/null
[ "$(docker exec "$NAME" sh -c 'stat -c %U /proc/1')" = node ] || { echo "FEHLER: läuft als Root"; exit 1; }
docker rm -f "$NAME" >/dev/null
up
curl -fsS "$URL/api/mappe" | grep -q Containertest
echo "ok: startet, speichert, übersteht einen neuen Container, läuft ohne Root"
