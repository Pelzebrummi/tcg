#!/bin/sh
# Starts as root, gives the data folder to the user the app runs as, and hands over to the app under that user.
set -eu

umask "${UMASK:-022}"

if [ "$(id -u)" = 0 ]; then
  user=${PUID:-99}
  group=${PGID:-100}
  mkdir -p /config
  # A restored backup or a changed PUID leaves files of somebody else. The picture cache may hold more than 100,000
  # files, so only its folders are looked at. The folder of Unraid's Tailscale switch belongs to root.
  find /config -path /config/.tailscale_state -prune -o \
    \( -type d -o ! -path '/config/cache/images/*' \) \( ! -user "$user" -o ! -group "$group" \) \
    -exec chown -h "$user:$group" {} + ||
    echo 'In /config gehören manche Dateien einem anderen Benutzer, und das ließ sich nicht ändern.' >&2
  exec setpriv --reuid="$user" --regid="$group" --clear-groups "$@"
fi

exec "$@"
