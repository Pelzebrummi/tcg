#!/usr/bin/env bash
# Runs a finished image the way a server does and stops at the first thing that is wrong.
#
#   bash docker/smoke.sh <image> [<published image>]
#
# With the published image it also tries the update: a folder written by that image has to work with the new one.
set -euo pipefail

image=$1
published=${2:-}

container=kartei-smoke
volume=kartei-smoke
url=http://127.0.0.1:4280
work=$(mktemp -d)

step() { echo "--- $*"; }

fail() {
  echo "FAILED: $*" >&2
  exit 1
}

cleanup() {
  local status=$?
  if [ "$status" != 0 ]; then docker logs "$container" 2>&1 | tail -n 100 || true; fi
  forget
  rm -rf "$work"
}

forget() {
  docker rm --force "$container" >/dev/null 2>&1 || true
  docker volume rm --force "$volume" >/dev/null 2>&1 || true
}

# No name can be resolved inside, so a test never fetches the catalogue, prices or pictures from their sources.
start() { # image, more options of docker run
  docker run --detach --name "$container" --dns 127.0.0.1 --publish 127.0.0.1:4280:4280 \
    --volume "$volume:/config" "${@:2}" "$1" >/dev/null
}

healthy() {
  for _ in $(seq 60); do
    case $(docker inspect --format '{{.State.Status}} {{.State.Health.Status}}' "$container") in
      'running healthy') return ;;
      running*) sleep 1 ;;
      *) fail 'the container has ended' ;;
    esac
  done
  fail 'the container is not healthy after 60 seconds'
}

# After 8 seconds the app gives up with code 1, after 10 Docker ends it with code 137.
stop() {
  local began=$SECONDS code
  docker stop "$container" >/dev/null
  code=$(docker inspect --format '{{.State.ExitCode}}' "$container")
  [ "$code" = 0 ] && [ $((SECONDS - began)) -le 8 ] ||
    fail "the app ended with code $code, $((SECONDS - began)) seconds after SIGTERM"
}

api() { # method, path, JSON
  curl --silent --show-error --fail-with-body --max-time 20 --request "$1" --header 'sec-fetch-site: same-origin' \
    --cookie "$work/cookies" --cookie-jar "$work/cookies" ${3:+--json "$3"} "$url/api/$2"
}

login='{"name":"Test","password":"nur-ein-test"}'

add() { # name of the card
  api POST entries "{\"requestId\":\"smoke-test-$1\",\"manual\":{\"game\":\"pokemon\",\"name\":\"$1\",\"setName\":\"Test\",\"number\":null,\"rarity\":null}}" >/dev/null
}

fill() {
  api POST setup "$login" >/dev/null
  add Testkarte
}

still_filled() {
  rm -f "$work/cookies"
  api POST login "$login" >/dev/null
  [ "$(api GET collection | jq --raw-output '.rows[].name')" = Testkarte ] || fail 'the card is gone'
}

runs_as() { # user, group
  local ids foreign
  ids=$(docker exec "$container" cat /proc/1/status | awk '/^[UG]id:/ { $1 = ""; print }' | xargs)
  [ "$ids" = "$1 $1 $1 $1 $2 $2 $2 $2" ] || fail "the app runs as $ids"
  foreign=$(docker exec "$container" find /config ! -user "$1" -o ! -group "$2")
  [ -z "$foreign" ] || fail "these files belong to somebody else: $foreign"
}

# Pastes the commands of the guide. They run in the image, because the folder of a volume is not open to everybody.
restore() {
  stop
  docker run --rm --volume "$volume:/mnt/user/appdata/kartei" --entrypoint bash "$image" -c "docker() { :; }; $commands"
  docker start "$container" >/dev/null
  healthy
}

is_published() {
  if docker pull --quiet "$published" >/dev/null 2>"$work/pull"; then return 0; fi
  # Only a missing image skips the test, not a registry that does not answer.
  grep --quiet --ignore-case 'manifest unknown\|not found\|denied\|403 Forbidden' "$work/pull" ||
    fail "$(cat "$work/pull")"
  return 1
}

forget
trap cleanup EXIT

step 'An empty folder'
start "$image"
healthy
version=$(api GET health | jq --raw-output .version)
curl --silent --show-error --fail --output "$work/page" "$url/"
grep --quiet '<title>Kartei</title>' "$work/page" || fail 'the page is missing'
docker exec "$container" grep --recursive --quiet --fixed-strings "$version" dist/assets ||
  fail "the web app was not built as version $version, the server would ask it to update for ever"
echo "Version $version"

step 'The app runs as 99:100'
runs_as 99 100
groups=$(docker exec "$container" cat /proc/1/status | sed --quiet 's/^Groups:[[:space:]]*//p')
[ -z "$groups" ] || fail "the app is still in the groups $groups"

step 'Native packages and the programs of the child processes load'
docker exec "$container" node --input-type=module --eval '
  import Database from "better-sqlite3";
  import { listSupportedBackends } from "onnxruntime-node";
  import sharp from "sharp";
  import "./src/server/jobs/child.ts";
  import "./src/server/scan/engine/engine.ts";

  const { sqlite } = new Database(":memory:").prepare("SELECT sqlite_version() AS sqlite").get();
  const backends = listSupportedBackends().map(({ name }) => name);
  const picture = await sharp({ create: { width: 8, height: 8, channels: 3, background: "white" } }).webp().toBuffer();
  console.log(`SQLite ${sqlite}, ONNX Runtime with ${backends}, sharp made ${picture.length} bytes`);
'

step 'Stops on SIGTERM and starts again with the same data, also when files belong to root'
fill
docker exec "$container" cp /config/app.db /config/backups/copy-of-root.db
stop
docker start "$container" >/dev/null
healthy
still_filled
runs_as 99 100

step 'A report becomes a PDF'
api POST reports/export '{"title":"Test","format":"pdf","config":{"search":"","filters":[],"groupBy":[],"sort":[],"columns":[]}}' \
  >"$work/report.pdf"
[ "$(head --bytes 5 "$work/report.pdf")" = %PDF- ] || fail 'this is not a PDF'

step 'The commands for restoring a backup, as docs/installation.md gives them'
commands=$(awk '/^#/ { found = /Wiederherstellen/ } /^```/ { inside = !inside; next } found && inside' \
  "$(dirname "$0")/../docs/installation.md")
backup=$(grep --only-matching 'backups/kartei-[^ ]*' <<<"$commands")
restore # There is no backup of that day yet, so nothing may change.
still_filled
docker exec "$container" node --eval \
  "require('better-sqlite3')('/config/app.db').prepare('VACUUM INTO ?').run('/config/$backup')"
add Spaeter
restore
still_filled
docker exec "$container" sh -c 'ls /config/app-alt-*/app.db' || fail 'the previous database is gone'
runs_as 99 100

step 'The command for a forgotten password, as docs/installation.md gives it'
password=$(docker exec "$container" node src/server/cli/password.ts Test | sed --quiet 's/^Neues Passwort für Test: //p')
api POST login "{\"name\":\"Test\",\"password\":\"$password\"}" >/dev/null
runs_as 99 100

step 'A database of a newer version leaves the container running and says why'
stop
docker run --rm --volume "$volume:/config" --entrypoint node "$image" --input-type=module --eval '
  import Database from "better-sqlite3";
  const db = new Database("/config/app.db");
  db.pragma("user_version = 9999");
  db.close();
'
docker start "$container" >/dev/null
for _ in $(seq 60); do
  code=$(curl --silent --output "$work/answer" --write-out '%{http_code}' "$url/api/health" || true)
  if [ "$code" != 000 ]; then break; fi
  sleep 1
done
[ "$code" = 503 ] && [ "$(jq --raw-output .code "$work/answer")" = maintenance ] ||
  fail "the answer is $code instead of 503: $(cat "$work/answer")"
jq --raw-output .message "$work/answer"
[ "$(docker inspect --format '{{.State.Status}} {{.RestartCount}}' "$container")" = 'running 0' ] ||
  fail 'the container has ended'
stop
forget

step 'Another user than root'
docker run --rm --volume "$volume:/config" --entrypoint chown "$image" 1000:1000 /config
start "$image" --user 1000:1000
healthy
runs_as 1000 1000
stop
forget

if [ -n "$published" ] && is_published; then
  step "The folder of $published works with the new image"
  start "$published"
  healthy
  fill
  stop
  docker rm "$container" >/dev/null
  start "$image"
  healthy
  still_filled
  stop
else
  step 'There is no published image yet, so there is no update to try'
fi

step 'All good'
