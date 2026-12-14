#!/usr/bin/env bash
# Applies every migration to an empty Postgres 16 and runs the SQL checks in supabase/tests.
# Connects with the usual PGHOST, PGPORT, PGUSER and PGPASSWORD. Makes (and first drops) a database called birch_test.
#   PGHOST=localhost PGUSER=postgres PGPASSWORD=postgres scripts/db-test.sh
set -euo pipefail
cd "$(dirname "$0")/.."
psql -d postgres -v ON_ERROR_STOP=1 -q -X -c "drop database if exists birch_test" -c "create database birch_test" >/dev/null 2>&1
Q=(psql -d birch_test -v ON_ERROR_STOP=1 -q -X)
"${Q[@]}" -f supabase/tests/supabase-stub.sql >/dev/null 2>&1
seeded=0
for f in supabase/migrations/*.sql; do
  # 0036 renames dishes of the printed menu, so the seed must be in by then.
  if [ $seeded = 0 ] && [[ "$(basename "$f")" > "0036" ]]; then "${Q[@]}" -f supabase/seed.sql >/dev/null; seeded=1; fi
  "${Q[@]}" -f "$f" >/dev/null
done
for t in supabase/tests/*.sql; do
  [ "$(basename "$t")" = supabase-stub.sql ] && continue
  "${Q[@]}" -f "$t" 2>&1 | grep -E "PASSED|FAIL|ERROR" | tee /tmp/birch-db-test.out
  grep -q PASSED /tmp/birch-db-test.out
done
