// The recording session's scripts, one per voice: every line of the bank with its cue, emotion, intensity, meaning, and the file name the take
// must have (scripts/audio/voices/takes/<bank>/<role>/<id>.wav). Usage: node scripts/audio/voices/script-sheets.mjs [bank=grandcamp]
import fs from 'node:fs';
const bank = process.argv[2] ?? 'grandcamp';
const L = JSON.parse(fs.readFileSync(`scripts/audio/voices/lines.${bank}.json`, 'utf8'));
const out = `docs/voice-recording/${bank}`; fs.mkdirSync(out, { recursive: true });
const lines = Object.entries(L.lines ?? L).map(([id, l]) => ({ id, ...l }));
const roles = L.roles ?? {};
const esc = s => String(s ?? '').replace(/\|/g, '\\|');
for (const role of [...new Set(lines.map(l => l.role))]) {
  const mine = lines.filter(l => l.role === role), r = roles[role] ?? {};
  const md = [`# ${bank} · ${role}`, '', r.who ? `**Who:** ${r.who}` : '', r.voice ? `**Voice:** ${r.voice}` : '', '',
    `${mine.length} lines. Record each 2–3 times with different energy; say the file name before each take. Lines marked ⚠ must be checked by a native Wolof speaker before the session (spelling, register, naturalness) — change them freely, keep the cue.`, '',
    '| file | cue | emotion · intensity | line | meaning |', '|---|---|---|---|---|',
    ...mine.map(l => `| \`${l.id}.wav\` | ${l.cue} | ${esc(l.emotion)} · ${l.intensity ?? ''} | ${l.review ? '⚠ ' : ''}${esc(l.text)} | ${esc(l.meaning)} |`), ''].join('\n');
  fs.writeFileSync(`${out}/${role}.md`, md);
}
console.log(`${lines.length} lines → ${out}/ (${[...new Set(lines.map(l => l.role))].length} scripts)`);
