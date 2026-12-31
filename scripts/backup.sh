#!/bin/sh
# Backs up the database if the last good backup is over 24 hours old, or always with --now.
# Runs in the backup container. Keeps 14 daily and 8 weekly copies.
set -eu
umask 077
cd /backups
mkdir -p daily weekly
if [ "${1:-}" != --now ] && [ -n "$(find daily -name '*.dump' -mmin -1440)" ]; then exit 0; fi

name=motomate-$(date -u +%Y%m%dT%H%M%SZ).dump
trap 'rm -f "daily/$name.part"' EXIT
pg_dump -Fc -f "daily/$name.part"
# An unreadable file never replaces a good one, and nothing old is removed before this passes.
pg_restore --list "daily/$name.part" >/dev/null
mv "daily/$name.part" "daily/$name"
ln -f "daily/$name" "weekly/motomate-$(date -u +%G-W%V).dump"

ls daily/*.dump | sort | head -n -14 | xargs -r rm --
ls weekly/*.dump | sort | head -n -8 | xargs -r rm --
psql -qc "INSERT INTO moto_mate.backup_runs (size_bytes) VALUES ($(stat -c %s "daily/$name"))"
echo "Backed up to daily/$name"
