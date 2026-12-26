# gheat.net

Static page, one tiny form server, no dependencies, no trackers, nothing loaded from anyone else.

    node tools/serve.mjs          try it at http://localhost:4400, with the production security headers
                                  /film on the same address shows animations frame by frame
    node --test test/             attack the form
    node tools/update-year.mjs    refresh the contribution graph (a timer does this daily on the server)

`public/` is the site. `server/` is the form, its locked down service, and the Caddy rules.

## Going live

On server0, from this folder: `sudo ./server/install.sh`. It backs up the old front page and Caddy config,
deletes nothing, puts everything back if a check fails, and only takes over `/`, `/site/*` and `/contact/*`.

## Messages

Each one is saved on the server first: `sudo node /opt/gheat-contact/inbox.mjs`

For a Discord ping too, make a webhook in a private channel, put its address in
`/etc/gheat-contact/discord-webhook`, then `sudo systemctl restart gheat-contact`. Anyone with that address can
post to the channel, so it stays out of this folder.
