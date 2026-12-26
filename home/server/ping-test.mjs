/* Sends one test ping using the saved address. Prints what Discord said, never the address. */
import { readFile } from 'node:fs/promises';
import { discordBody, makeDiscord } from './contact.mjs';
const url = (await readFile(process.argv[2], 'utf8')).trim();
makeDiscord(url); // throws if it is not a Discord webhook address
const res = await fetch(url, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000), headers: { 'content-type': 'application/json' }, body: JSON.stringify(discordBody({ name: 'gheat.net', reply: 'no reply needed', message: 'Test ping. New messages from your site will show up here.' })) }).catch(() => null);
if (!res?.ok) { console.error(res ? `Discord refused it (${res.status}). Was the webhook deleted?` : 'Could not reach Discord.'); process.exit(1); }
