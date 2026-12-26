/* Read your messages:  sudo node /opt/gheat-contact/inbox.mjs [how many] */
import { readdir, readFile } from 'node:fs/promises';
const dir = process.env.CONTACT_DIR ?? '/var/lib/gheat-contact/messages', max = Number(process.argv[2] ?? 20);
// The server already strips these. A terminal is worth protecting twice.
const plain = s => String(s).replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '');
const files = (await readdir(dir)).filter(f => f.endsWith('.json')).sort().slice(-max);
for (const f of files) {
  const m = JSON.parse(await readFile(`${dir}/${f}`, 'utf8'));
  console.log(`${plain(m.at)}\n${plain(m.name)}, ${plain(m.reply)}\n\n${plain(m.message)}\n${'-'.repeat(60)}`);
}
console.log(files.length ? `${files.length} shown` : 'No messages yet');
