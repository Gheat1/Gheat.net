/* Refreshes site/year.json from the public GitHub calendar. Run it daily.
 *   node update-year.mjs /path/to/public/site/year.json
 * A bad or odd looking answer leaves the old file alone. */
import { rename, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const USER = 'Gheat1', out = process.argv[2] ?? fileURLToPath(new URL('../public/site/year.json', import.meta.url));
const res = await fetch(`https://github.com/users/${USER}/contributions`, { redirect: 'error', signal: AbortSignal.timeout(20_000), headers: { 'x-requested-with': 'XMLHttpRequest', accept: 'text/html' } });
if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
const html = await res.text();
const count = new Map([...html.matchAll(/<tool-tip[^>]*\bfor="([\w-]+)"[^>]*>\s*(No|[\d,]+) contribution/g)].map(m => [m[1], m[2] === 'No' ? 0 : Number(m[2].replaceAll(',', ''))]));
const days = [...html.matchAll(/data-date="(\d{4}-\d\d-\d\d)" id="([\w-]+)"/g)].map(m => [m[1], count.get(m[2])]).sort((a, b) => a[0] < b[0] ? -1 : 1);
const gap = days.some(([d], i) => i && Date.parse(d) - Date.parse(days[i - 1][0]) !== 864e5);
if (days.length < 360 || days.length > 372 || gap || days.some(d => !Number.isSafeInteger(d[1]))) throw new Error('the calendar looks wrong, keeping the old one');
await writeFile(`${out}.new`, JSON.stringify({ from: days[0][0], n: days.map(d => d[1]) }), { mode: 0o644 });
await rename(`${out}.new`, out);
console.log(`${days.length} days, ${days.reduce((s, d) => s + d[1], 0).toLocaleString('en-US')} contributions`);
