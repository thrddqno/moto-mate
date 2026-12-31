#!/bin/sh
# Restores the newest backup into a temporary container and compares it with the live database, which it only reads.
# Usage: scripts/test-restore.sh [backup folder]
set -eu
live=${LIVE_CONTAINER:-motomate_postgres}
dir=${1:-${BACKUP_DIR:-$HOME/moto-mate-backups}}
file=$(ls "$dir"/daily/*.dump 2>/dev/null | sort | tail -n 1)
[ -n "$file" ] || { echo "No backup in $dir/daily" >&2; exit 1; }
copy=motomate-restore-test-$$
work=$(mktemp -d)
trap 'docker rm -f "$copy" >/dev/null 2>&1 || true; rm -r "$work"' EXIT

docker run -d --name "$copy" --network none --tmpfs /var/lib/postgresql/data \
  -e POSTGRES_USER=motomate_admin -e POSTGRES_PASSWORD=unused -e POSTGRES_DB=motomate_dev postgres:16-alpine >/dev/null
# The image starts a temporary server first, which does not listen on TCP.
until docker exec "$copy" pg_isready -q -h 127.0.0.1 -U motomate_admin -d motomate_dev; do sleep 1; done
docker exec -i "$copy" pg_restore --exit-on-error -U motomate_admin -d motomate_dev < "$file"

# Row count and checksum of every table, except the two that change with each sync and backup.
summary() {
  docker exec -i "$1" psql -U motomate_admin -d motomate_dev -qAt -v ON_ERROR_STOP=1 <<'SQL'
SET default_transaction_read_only = on;
SET timezone = 'UTC';
SELECT format('SELECT %L, count(*), md5(coalesce(string_agg(t::text, chr(10) ORDER BY t::text), '''')) FROM %I.%I t', table_name, table_schema, table_name)
FROM information_schema.tables
WHERE table_schema = 'moto_mate' AND table_type = 'BASE TABLE' AND table_name NOT IN ('sync_checkpoints', 'backup_runs')
ORDER BY table_name
\gexec
SQL
}
summary "$copy" > "$work/backup"
summary "$live" > "$work/live"
echo "Restored $file"
cut -d'|' -f1,2 "$work/backup" | tr '|' ' '
if diff "$work/live" "$work/backup" > "$work/diff"; then
  echo "PASS: identical to the live database"
else
  cat "$work/diff"
  echo "DIFFERENT (< live, > backup). Expected only if you changed something after the backup; to rule that out, run" >&2
  echo "  docker exec motomate_backup sh /backup.sh --now" >&2
  exit 1
fi
