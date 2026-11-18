#!/bin/sh
set -e
# Apply pending migrations (idempotent), then start the API.
if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  echo "[mella] applying database migrations…"
  npx prisma migrate deploy
fi
exec "$@"
