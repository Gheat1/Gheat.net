#!/usr/bin/env bash
# Puts the new front page and contact form live on server0.   sudo ./server/install.sh
# Backs up what it replaces, deletes nothing, and puts everything back if any check fails.
set -euo pipefail
ROOT="${1:-/var/www/gheat-home}"; HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CADDY=/etc/caddy/Caddyfile; LINE='import /etc/caddy/gheat-site.caddy'
STAMP="$(date +%Y%m%d-%H%M%S)"; KEEP="/var/backups/gheat.net/$STAMP"
say() { printf '\n%s\n' "$*"; }
[[ $EUID -eq 0 ]] || { echo "run with sudo" >&2; exit 1; }
[[ -f "$ROOT/index.html" && -f "$CADDY" ]] || { echo "this does not look like the right server" >&2; exit 1; }
[[ "$(grep -c '^gheat\.net:80 {$' "$CADDY")" == 1 ]] || { echo "could not find exactly one gheat.net block in $CADDY" >&2; exit 1; }
caddy validate --config "$CADDY" --adapter caddyfile >/dev/null 2>&1 || { echo "the current Caddy config is already failing its check, stopping" >&2; exit 1; }

install -d -m 700 /var/backups/gheat.net "$KEEP"
cp -p "$CADDY" "$KEEP/Caddyfile"; cp -p "$ROOT/index.html" "$KEEP/index.html"
[[ -d "$ROOT/site" ]] && cp -a "$ROOT/site" "$KEEP/site"
say "1. Old page and config saved in $KEEP"

undo() { trap - ERR; say "Something failed. Putting everything back."; cp -p "$KEEP/Caddyfile" "$CADDY"; cp -p "$KEEP/index.html" "$ROOT/index.html"; systemctl reload caddy || true; echo "The old site is as it was."; exit 1; }
trap undo ERR

install -d -m 755 /opt/gheat-contact; install -d -m 700 /etc/gheat-contact
install -m 644 "$HERE"/server/{contact,inbox}.mjs "$HERE/tools/update-year.mjs" /opt/gheat-contact/
[[ -e /etc/gheat-contact/discord-webhook ]] || install -m 600 /dev/null /etc/gheat-contact/discord-webhook
install -m 644 "$HERE/server/gheat-contact.service" "$HERE/server/gheat-year.service" "$HERE/server/gheat-year.timer" /etc/systemd/system/
systemctl daemon-reload; systemctl enable -q gheat-contact.service gheat-year.timer; systemctl restart gheat-contact.service
UP=; for _ in 1 2 3 4 5 6; do sleep 1; if curl -fsS -o /dev/null http://127.0.0.1:8377/contact/challenge; then UP=1; break; fi; done
[[ -n "$UP" ]] || { journalctl -u gheat-contact -n 15 --no-pager; false; }
say "2. Contact form running"

install -d -m 755 -o gheat -g gheat "$ROOT/site"
install -m 644 -o gheat -g gheat "$HERE"/public/site/* "$ROOT/site/"
install -m 644 "$HERE/server/gheat-site.caddy" /etc/caddy/gheat-site.caddy
grep -qF "$LINE" "$CADDY" || sed -i "s#^gheat\.net:80 {\$#&\n    $LINE\n#" "$CADDY"
caddy validate --config "$CADDY" --adapter caddyfile >/dev/null 2>"$KEEP/validate.log" || { tail -3 "$KEEP/validate.log"; false; }
systemctl reload caddy
say "3. Caddy checked and reloaded"

install -m 644 -o gheat -g gheat "$HERE/public/index.html" "$ROOT/index.html"
sleep 1
H='Host: gheat.net'
curl -fsS -H "$H" http://127.0.0.1/ | grep -q '/site/app.js'
curl -fsS -o /dev/null -H "$H" http://127.0.0.1/site/app.js
curl -fsS -H "$H" http://127.0.0.1/contact/challenge | grep -q '"token"'
for p in /watching /anode/ /spaceships/; do curl -fsS -o /dev/null -H "$H" "http://127.0.0.1$p" || { echo "$p stopped answering"; false; }; done
systemctl start gheat-year.timer; systemctl start gheat-year.service || echo "(the graph refresh did not run, the graph still shows today's numbers)"
trap - ERR
say "Live. Old page and config: $KEEP
To go back:  sudo cp $KEEP/index.html $ROOT/ && sudo cp $KEEP/Caddyfile $CADDY && sudo systemctl reload caddy"
