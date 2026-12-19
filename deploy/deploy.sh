#!/usr/bin/env bash
# OSS deploy on the VPS (187.77.178.120). Builds GitHub main and puts it live.
# Run by .github/workflows/deploy.yml through an SSH key that can run only this script,
# or by hand as root:  /var/www/oss.abhitcare.cloud/server/deploy.sh
#
# Site folder (same layout as the other sites on this server, see /var/www/SITES.md):
#   app/        build of GitHub main, replaced on every deploy (previous release kept as app.prev/)
#   data/       downloads/ holds the Android APKs; kept across deploys
#   .env        settings and secrets (app/.env links here). Never in git.
#   repo.git/   bare clone of GitHub; releases are built from it
#   server/     nginx.conf, locations.inc, pm2.config.cjs, deploy.sh, backup.sh (copied from app/deploy/)
#   backups/    database dumps: pre-deploy-*.dump before each deploy, db-*.dump nightly
#
# The API runs as the system user "oss" (no login shell) under PM2 on 127.0.0.1:3010.
set -Eeuo pipefail

SITE=/var/www/oss.abhitcare.cloud
LIVE=$SITE/app
NEW=$SITE/app.new
PREV=$SITE/app.prev
REPO=$SITE/repo.git
DOWNLOADS=$SITE/data/downloads
PM2_NAME=oss-api
export PATH=$PATH:/usr/local/bin:/usr/bin

mkdir -p "$SITE/backups" "$DOWNLOADS" "$SITE/server" "$SITE/data/private-business-documents"
chown oss:oss "$SITE/data" "$SITE/data/private-business-documents" 2>/dev/null || true
grep -q '^OSS_PRIVATE_DOCUMENTS_DIR=' "$SITE/.env" || echo "OSS_PRIVATE_DOCUMENTS_DIR=$SITE/data/private-business-documents" >> "$SITE/.env"
exec > >(tee -a /var/log/oss-deploy.log) 2>&1

exec 9>/var/lock/oss-deploy.lock
flock -w 1200 9 || { echo "another deploy is still running"; exit 1; }

[ -d "$REPO" ] || git clone -q --bare https://github.com/Abhit-dm/oss.git "$REPO"
git -C "$REPO" fetch -q origin +refs/heads/main:refs/heads/main
NEXT=$(git -C "$REPO" rev-parse main)
CUR=$(cat "$LIVE/.deployed-commit" 2>/dev/null || echo none)
echo "$(date -Is) deploy: ${CUR:0:7} -> ${NEXT:0:7}"

# APKs are built by .github/workflows/android.yml and published to the public android-latest release.
fetch_apks() {
  local app
  for app in oss-customer oss-business-owner oss-delivery-partner; do
    if curl -fsSL -m 300 -o "$DOWNLOADS/$app.apk.part" "https://github.com/Abhit-dm/oss/releases/download/android-latest/$app.apk"; then
      mv "$DOWNLOADS/$app.apk.part" "$DOWNLOADS/$app.apk"
      echo "apk $app updated"
    else
      rm -f "$DOWNLOADS/$app.apk.part"
      echo "apk $app is not published yet, keeping the current file"
    fi
  done
}

if [ "$CUR" = "$NEXT" ]; then
  fetch_apks
  echo "$(date -Is) already up to date at ${NEXT:0:7}"
  exit 0
fi

TS=$(date +%Y%m%d-%H%M%S)
DUMP=$SITE/backups/pre-deploy-$TS-${NEXT:0:7}.dump

# A failure before the switch leaves the live site as it is.
trap 'echo "$(date -Is) BUILD FAILED, live site unchanged (build logs in /tmp/oss-*.log)"; rm -rf "$NEW"' ERR

echo "== 1. database backup"
( umask 077; runuser -u postgres -- pg_dump -Fc oss_live > "$DUMP" )
find "$SITE/backups" -name 'pre-deploy-*.dump' -mtime +14 -delete
echo "saved $DUMP"

echo "== 2. unpack ${NEXT:0:7}"
rm -rf "$NEW" && mkdir -p "$NEW"
git -C "$REPO" archive "$NEXT" | tar -x -C "$NEW"
ln -sfn ../.env "$NEW/.env"

echo "== 3. build"
cd "$NEW"
npm ci --no-audit --no-fund > /tmp/oss-npm.log 2>&1
npx tsc -p server/tsconfig.json > /tmp/oss-build-api.log 2>&1
npx vite build > /tmp/oss-build-web.log 2>&1
test -f dist/index.html
test -f dist-server/server/index.js

echo "== 4. database migrations"
( set -a; . "$SITE/.env"; set +a; npx tsx server/migrate.ts )

echo "== 5. Android downloads"
fetch_apks

trap - ERR

echo "== 6. switch to the new release"
echo "$NEXT" > "$NEW/.deployed-commit"
rm -rf "$PREV"
[ -d "$LIVE" ] && mv "$LIVE" "$PREV"
mv "$NEW" "$LIVE"
chown -R root:root "$LIVE"
# The API writes business documents to .private-business-documents in its working directory. Keep those in data/.
ln -sfn "$SITE/data/private-business-documents" "$LIVE/.private-business-documents"
chown root:oss "$SITE/.env" && chmod 640 "$SITE/.env"
# Rename into place so a running copy of this script (deploy.sh itself) is never overwritten in place.
for file in nginx.conf locations.inc pm2.config.cjs deploy.sh backup.sh; do
  mode=644
  case "$file" in deploy.sh|backup.sh) mode=755 ;; esac
  install -m "$mode" "$LIVE/deploy/$file" "$SITE/server/$file.new"
  mv -f "$SITE/server/$file.new" "$SITE/server/$file"
done
# Reload nginx only if the new configuration passes its test; the other sites on this server share nginx.
if nginx -t > /tmp/oss-nginx-test.log 2>&1; then
  systemctl reload nginx
else
  echo "nginx configuration test failed, nginx not reloaded:"
  cat /tmp/oss-nginx-test.log
fi
if pm2 describe "$PM2_NAME" > /dev/null 2>&1; then
  pm2 restart "$PM2_NAME" --update-env > /dev/null
else
  pm2 start "$SITE/server/pm2.config.cjs" > /dev/null
fi
pm2 save > /dev/null

echo "== 7. health check"
ok=0
for _ in $(seq 1 40); do
  if curl -fs -m 5 http://127.0.0.1:3010/api/v1/health > /dev/null 2>&1 \
    && curl -fs -m 5 -H "Host: oss.abhitcare.cloud" http://127.0.0.1/ > /dev/null 2>&1; then
    ok=1
    break
  fi
  sleep 1
done
if [ "$ok" = 1 ]; then
  echo "$(date -Is) deployed ${NEXT:0:7}; previous release kept at $PREV"
else
  echo "$(date -Is) HEALTH CHECK FAILED, returning to the previous release (database backup: $DUMP)"
  mv "$LIVE" "$SITE/app.failed-$TS"
  [ -d "$PREV" ] && mv "$PREV" "$LIVE"
  pm2 restart "$PM2_NAME" --update-env > /dev/null || true
  exit 1
fi
