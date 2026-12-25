#!/bin/sh
# Startet als root nur, um den Datenordner dem Benutzer "node" zu geben, dann ohne Root-Rechte weiter.
# PUID/PGID setzen, wenn die Dateien im data-Ordner einem bestimmten Benutzer auf dem Host gehören sollen.
set -e
DATA_DIR="${DATA_DIR:-/data}"
if [ "$(id -u)" = "0" ]; then
  PUID="${PUID:-$(id -u node)}"
  PGID="${PGID:-$(id -g node)}"
  mkdir -p "$DATA_DIR"
  if [ "$(stat -c %u "$DATA_DIR")" != "$PUID" ] || [ "$(stat -c %g "$DATA_DIR")" != "$PGID" ]; then
    chown -R "$PUID:$PGID" "$DATA_DIR"
  fi
  exec su-exec "$PUID:$PGID" "$@"
fi
exec "$@"
