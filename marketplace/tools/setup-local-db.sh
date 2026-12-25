#!/usr/bin/env bash
# Local development only: creates the Postgres role and databases the tests expect (cm / cm).
# Safe to run twice. Never use these credentials anywhere else.
set -euo pipefail
service postgresql start >/dev/null 2>&1 || true
sleep 2
run() { if [ "$(id -u)" = 0 ]; then su postgres -c "psql -v ON_ERROR_STOP=1 -tAc \"$1\""; else psql -v ON_ERROR_STOP=1 -tAc "$1"; fi; }
[ "$(run "select 1 from pg_roles where rolname='cm'")" = 1 ] || run "create role cm login superuser password 'cm'"
for d in creator_marketplace creator_marketplace_test; do
  [ "$(run "select 1 from pg_database where datname='$d'")" = 1 ] || run "create database $d owner cm"
done
echo "Local databases ready."
