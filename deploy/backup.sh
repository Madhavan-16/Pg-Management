#!/bin/sh
# Back up the PostgreSQL database and the encrypted document store of a docker compose deployment.
#   ./deploy/backup.sh [backup-dir]      (run from the project root; default dir: ./backups)
# Restore:
#   gunzip -c db-<stamp>.sql.gz | docker compose exec -T db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"
#   docker compose run --rm -T --entrypoint tar backend -xzf - -C /app < documents-<stamp>.tar.gz
#
# The documents are only readable with DOCUMENT_ENCRYPTION_KEYS. Keep a copy of the keys somewhere safe
# and separate from these backups (a password manager or secrets vault): without them the files are lost,
# and with them anyone holding the backup can read the ID proofs.
set -eu

BACKUP_DIR="${1:-./backups}"
STAMP="$(date +%Y%m%d-%H%M%S)"
COMPOSE="docker compose"
[ -f docker-compose.prod.yml ] && [ "${USE_PROD_OVERLAY:-true}" = "true" ] && COMPOSE="docker compose -f docker-compose.yml -f docker-compose.prod.yml"

if [ -f .env ]; then
    set -a
    . ./.env
    set +a
fi
POSTGRES_USER="${POSTGRES_USER:-pgms}"
POSTGRES_DB="${POSTGRES_DB:-pgms}"

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

echo "Dumping database ${POSTGRES_DB}..."
$COMPOSE exec -T db pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner | gzip > "$BACKUP_DIR/db-$STAMP.sql.gz"

echo "Archiving document storage..."
$COMPOSE exec -T backend tar -czf - -C /app storage > "$BACKUP_DIR/documents-$STAMP.tar.gz"

chmod 600 "$BACKUP_DIR/db-$STAMP.sql.gz" "$BACKUP_DIR/documents-$STAMP.tar.gz"

# Keep the most recent 14 backups of each kind.
for kind in db documents; do
    ls -1t "$BACKUP_DIR"/"$kind"-*.gz 2>/dev/null | tail -n +15 | xargs -r rm -f
done

echo "Backup written to $BACKUP_DIR (db-$STAMP.sql.gz, documents-$STAMP.tar.gz)"
