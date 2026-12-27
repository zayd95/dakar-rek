// Builds a voice bank for the game (src/audio/voiceBank.ts) from a script of lines (scripts/audio/voices/lines.<bank>.json), OFFLINE.
//
// Each line's audio comes from the best take there is, in this order:
//   1. scripts/audio/voices/takes/<bank>/<role>/<line id>.(wav|flac|mp3|m4a) — a real recording (a voice actor who signed a release), or a
//      file made beforehand by a speech model whose licence allows it (see docs/AUDIO_VOICES.md). Nothing here runs a model.
//   2. otherwise a PLACEHOLDER spoken by espeak-ng (formant synthesis: robotic, for timing and testing only), marked as such in the manifest.
// Every take is cleaned the same way (high-pass, silence trimmed, loudness evened out, a short fade) and packed per role into one mono MP3
// (MP3: every phone's browser decodes it), with the manifest the game reads: each line's text, meaning, cue, role, file, start, length, source.
//
// Usage: node scripts/audio/voices/build-voices.mjs [bank=grandcamp] [--placeholders-only]
// Needs ffmpeg (libmp3lame) and, for placeholders, espeak-ng.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

const bank = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'grandcamp';
const onlyPlaceholders = process.argv.includes('--placeholders-only');
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..', '..');
const SRC = path.join(ROOT, 'scripts/audio/voices', `lines.${bank}.json`);
const TAKES = path.join(ROOT, 'scripts/audio/voices/takes', bank);
const OUT = path.join(ROOT, 'public/assets/audio/voices', bank);
const RATE = 24000, KBPS = 48, GAP = 0.06;
const script = JSON.parse(fs.readFileSync(SRC, 'utf8'));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `voices-${bank}-`));
const run = (cmd, args) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
const dur = f => parseFloat(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString());

/** The placeholder voices: espeak-ng's voice, pitch, speed and a little shaping per role (a group of children: three voices at once). */
const PH = {
  reporter: { v: 'fr+m3', p: 48, s: 178, chorus: 1 },
  capitaine: { v: 'fr+m1', p: 62, s: 185, chorus: 1 },
  grand: { v: 'fr+m7', p: 32, s: 150, chorus: 1 },
  yaay: { v: 'fr+f2', p: 68, s: 165, chorus: 1 },
  vieux: { v: 'fr+m6', p: 24, s: 128, chorus: 1 },
  gosses: { v: 'fr+f4', p: 92, s: 190, chorus: 3 },
};
/** Wolof through espeak-ng's Spanish phonology (the closest vowels; « x » as /x/, « ñ », « ë » as a schwa-ish « e »): placeholders only. */
const asSpanish = t => t.replace(/ë/g, 'e').replace(/à/g, 'a').replace(/é/g, 'e').replace(/ó/g, 'o').replace(/c/g, 'ch').replace(/x/g, 'j').replace(/w/g, 'u');

function findTake(role, id) {
  if (onlyPlaceholders) return null;
  for (const ext of ['wav', 'flac', 'mp3', 'm4a']) { const f = path.join(TAKES, role, `${id}.${ext}`); if (fs.existsSync(f)) return f; }
  return null;
}
function placeholder(line, out) {
  const ph = PH[line.role] ?? PH.reporter, loud = line.intensity ?? 2;
  const voices = [];
  for (let k = 0; k < ph.chorus; k++) {
    const raw = path.join(tmp, `${line.id}-ph${k}.wav`), wolof = line.lang === 'wo';
    run('espeak-ng', ['-v', wolof ? 'es' : ph.v, '-p', String(ph.p + k * 7), '-s', String(ph.s + loud * 8 + k * 6), '-a', String(120 + loud * 25), '-w', raw, wolof ? asSpanish(line.text) : line.text]);
    voices.push(raw);
  }
  if (voices.length === 1) { fs.copyFileSync(voices[0], out); return; }
  // a group: the voices a few tens of milliseconds apart
  const inputs = voices.flatMap(v => ['-i', v]);
  const filt = voices.map((_, i) => `[${i}]adelay=${i * 45}|${i * 45}[a${i}]`).join(';') + ';' + voices.map((_, i) => `[a${i}]`).join('') + `amix=inputs=${voices.length}:normalize=0`;
  run('ffmpeg', ['-v', 'error', '-y', ...inputs, '-filter_complex', filt, out]);
}
/** The same cleaning for every take: mono, 24 kHz, high-pass, leading/trailing silence trimmed, loudness evened out, 20 ms fades. */
function clean(src, out) {
  const filt = 'highpass=f=90,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.02,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05,areverse,dynaudnorm=p=0.9:m=8,afade=t=in:d=0.02';
  run('ffmpeg', ['-v', 'error', '-y', '-i', src, '-af', filt, '-ac', '1', '-ar', String(RATE), out]);
  const d = dur(out), faded = out.replace('.wav', '-f.wav');
  run('ffmpeg', ['-v', 'error', '-y', '-i', out, '-af', `afade=t=out:st=${Math.max(0, d - 0.03).toFixed(3)}:d=0.03`, faded]);
  fs.renameSync(faded, out);
}

fs.mkdirSync(OUT, { recursive: true });
const byRole = new Map();
for (const line of script.lines) { if (!byRole.has(line.role)) byRole.set(line.role, []); byRole.get(line.role).push(line); }
const manifest = {
  about: `Voice bank « ${bank} » for src/audio/voiceBank.ts, built by scripts/audio/voices/build-voices.mjs from scripts/audio/voices/lines.${bank}.json. lines: id → its cue, role, text, meaning, file, start (s), length (s), source. A source « placeholder » is espeak-ng formant synthesis, for timing and testing only — never a voice to ship. See docs/AUDIO_VOICES.md for where real voices come from and the rights they need.`,
  bank, built: new Date().toISOString().slice(0, 10), roles: script.roles, files: {}, lines: {},
};
let placeholders = 0, takes = 0;
for (const [role, lines] of byRole) {
  const parts = [];
  let at = 0;
  for (const line of lines) {
    const take = findTake(role, line.id), rawOut = path.join(tmp, `${line.id}-raw.wav`), cleanOut = path.join(tmp, `${line.id}.wav`);
    if (take) { run('ffmpeg', ['-v', 'error', '-y', '-i', take, rawOut]); takes++; } else { placeholder(line, rawOut); placeholders++; }
    clean(rawOut, cleanOut);
    const d = dur(cleanOut);
    parts.push(cleanOut);
    manifest.lines[line.id] = { cue: line.cue, role, lang: line.lang, text: line.text, meaning: line.meaning, emotion: line.emotion, intensity: line.intensity, file: `${role}.mp3`, start: +at.toFixed(3), dur: +d.toFixed(3), source: take ? `take:${path.relative(ROOT, take)}` : 'placeholder:espeak-ng', ...(line.review ? { review: true } : {}) };
    at += d + GAP;
  }
  // the role's sprite: the clips one after the other, a short silence between
  const gap = path.join(tmp, 'gap.wav');
  if (!fs.existsSync(gap)) run('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `anullsrc=r=${RATE}:cl=mono`, '-t', String(GAP), gap]);
  const list = path.join(tmp, `${role}.txt`);
  fs.writeFileSync(list, parts.flatMap(p => [`file '${p}'`, `file '${gap}'`]).join('\n'));
  const out = path.join(OUT, `${role}.mp3`);
  run('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-ac', '1', '-ar', String(RATE), '-c:a', 'libmp3lame', '-b:a', `${KBPS}k`, out]);
  manifest.files[`${role}.mp3`] = { role, lines: lines.length, seconds: +at.toFixed(1), bytes: fs.statSync(out).size };
}
fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 1));
fs.rmSync(tmp, { recursive: true, force: true });
const total = Object.values(manifest.files).reduce((n, f) => n + f.bytes, 0);
console.log(`${bank}: ${script.lines.length} lines in ${byRole.size} voices · ${takes} takes, ${placeholders} placeholders · ${(total / 1024).toFixed(0)} KB → ${path.relative(ROOT, OUT)}`);
