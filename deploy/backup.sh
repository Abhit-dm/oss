#!/usr/bin/env bash
# Nightly database dump for OSS. Run for every site by /etc/cron.d/site-backups (02:30 UTC).
# Keeps 14 days of dumps.
set -Eeuo pipefail
SITE=/var/www/oss.abhitcare.cloud
umask 077
runuser -u postgres -- pg_dump -Fc oss_live > "$SITE/backups/db-$(date +%Y%m%d-%H%M).dump"
find "$SITE/backups" \( -name 'db-*.dump' -o -name 'pre-deploy-*.dump' \) -mtime +14 -delete
