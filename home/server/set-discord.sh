#!/usr/bin/env bash
# Turns on Discord pings for the contact form.   sudo ./server/set-discord.sh
# The address is typed at a prompt, so it never lands in a command, a log or your shell history.
set -euo pipefail
FILE=/etc/gheat-contact/discord-webhook; HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
[[ $EUID -eq 0 ]] || { echo "run with sudo" >&2; exit 1; }
[[ -f /opt/gheat-contact/contact.mjs ]] || { echo "the contact form is not installed here" >&2; exit 1; }
umask 077; NEW="$(mktemp /etc/gheat-contact/.new.XXXXXX)"; trap 'rm -f "$NEW"' EXIT
printf '\nPaste the Discord webhook address and press Enter (it stays hidden).\nJust press Enter to turn pings off: '
IFS= read -rs URL; echo; URL="${URL//[[:space:]\"\']/}"
if [[ -z "$URL" ]]; then : > "$FILE"; systemctl restart gheat-contact; echo "Pings are off. Messages still save on the server."; exit 0; fi
printf '%s\n' "$URL" > "$NEW"; unset URL
install -m 644 "$HERE/ping-test.mjs" /opt/gheat-contact/ping-test.mjs
if ! OUT="$(node /opt/gheat-contact/ping-test.mjs "$NEW" 2>&1)"; then
  grep -E '^(Error:|Discord refused|Could not)' <<<"$OUT" || echo "The test ping failed."
  echo "Nothing was changed."; exit 1
fi
chmod 600 "$NEW"; mv "$NEW" "$FILE"; systemctl restart gheat-contact; sleep 2
curl -fsS -o /dev/null http://127.0.0.1:8377/contact/challenge && journalctl -u gheat-contact -n 5 --no-pager -o cat | grep -q 'ping on' && echo "Pings are on. Check Discord for the test message." || { echo "Saved, but the form did not come back properly: journalctl -u gheat-contact"; exit 1; }
