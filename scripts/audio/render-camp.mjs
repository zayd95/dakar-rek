// Grand Camp's sound, authored offline (no recordings, nothing downloaded): the neighbourhood match's beds, crowd, ball, steps, whistle, drums and calls
// for src/game/campSound.ts. Writes public/assets/audio/camp/*.mp3 and manifest.json.
//
//   bed-<hub>.mp3     one neighbourhood per pitch (Pikine's sandy street, the Plateau's concrete, the Corniche's wind and sea, Mermoz's birds, the
//                     Almadies' surf): ~40 s of distant traffic, motos, voices, animals, wind, waves, each element placed at random, never a short
//                     repeated cell. The game plays it from random offsets with long cross-fades and sprinkles the one-shots of extras.mp3 over it.
//   crowd-*.mp3       the people around the touchline (men, boys, a few women, open air: no stands, no stadium hall): a calm murmur and an excited one.
//   react-*.mp3       the touchline's reactions: a goal's eruption, « ooh », laughter at a petit pont, applause, a cheer, a groan, the end-of-match cheer…
//   ball.mp3          a sprite: the foot on the ball (taps, passes, shots), the surface's scuff, bounces, tackles, the metal post, the net.
//   steps.mp3         a sprite: footsteps on sand, concrete and turf.
//   whistle.mp3       a sprite: the referee's pea whistle, short and long.
//   sabar-*.mp3       a sabar flourish (after a goal) and a neighbour's groove heard down the street now and then (drums of scripts/audio/render-arena.mjs).
//   extras.mp3        a sprite: the neighbourhood's one-shots (taxi horn, car rapide, a moto passing, a kid calling, a sheep, a rooster, gulls, a dove, a dog…).
//   calls.mp3         a sprite: the players' shouts in French and Wolof, three voices, by espeak-ng (formant speech synthesis, GPL-3 program: its output is
//                     not restricted) shaped into outdoor shouts. Wolof lines are spoken with espeak-ng's Spanish phonology (closest vowels, a /x/ for « x »).
//
// Voices, cheers and laughs use the formant voice of render-arena.mjs (imported). Sprites keep 0.25 s of silence between clips, so a decoder's
// few milliseconds of MP3 padding never cut a clip.
//
// Usage: node scripts/audio/render-camp.mjs [outDir=public/assets/audio/camp] [--only a,b] [--no-calls]   (needs ffmpeg with libmp3lame; espeak-ng for calls)
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { voice, chatter, cheerPlan, shoutPlan, place, clap, whistle, ululation, reverb, master, rng, Biquad, rms, peak, renderDrums } from './render-arena.mjs';

const args = process.argv.slice(2);
const OUT = args[0] && !args[0].startsWith('--') ? args[0] : 'public/assets/audio/camp';
const ONLY = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : null;
const NO_CALLS = args.includes('--no-calls');
const SR = 22050, HI = 32000, TAU = Math.PI * 2;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'camp-audio-'));

const gauss = r => { let u = 0; while (!u) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * r()); };
const pick = (r, a) => a[Math.floor(r() * a.length) % a.length];
const st = s => 2 ** (s / 12);
const dB = x => 20 * Math.log10(Math.max(1e-9, x));
function add(dst, src, at, gain = 1) { const i0 = Math.round(at); for (let i = 0; i < src.length; i++) { const j = i0 + i; if (j >= 0 && j < dst.length) dst[j] += src[i] * gain; } }
const env = (t, a, d) => (t < 0 ? 0 : t < a ? t / a : Math.exp(-(t - a) / d));
function fade(x, sr, fin = 0.005, fout = 0.04) { const a = Math.round(fin * sr), b = Math.round(fout * sr); for (let i = 0; i < a && i < x.length; i++) x[i] *= i / a; for (let i = 0; i < b && i < x.length; i++) x[x.length - 1 - i] *= i / b; return x; }
/** Open air: a short, sparse reverberation (walls of houses, no hall). */
const OPEN = { rt60: 0.38, size: 0.7, damp: 4500, pre: 0.01, er: 0.55 };
const CITY = { rt60: 0.75, size: 1.1, damp: 4000, pre: 0.015, er: 0.6 };
function room(x, sr, R = OPEN, mix = 0.25) { const w = reverb(x, sr, R); for (let i = 0; i < x.length; i++) x[i] += w[i] * mix; return x; }

// ------------------------------------------------------------------------------------------------ people
/** The touchline: mostly young men and boys, some older men, a few women. */
function person(r) {
  const u = r();
  if (u < 0.3) return { f0: 255 + r() * 80, fmt: 1.22 + r() * 0.08, kid: true };
  if (u < 0.45) return { f0: 195 + r() * 50, fmt: 1.14 + r() * 0.06, female: true };
  return { f0: 105 + r() * 45, fmt: 1 + r() * 0.07 };
}
/** A laugh: « ha-ha-ha » falling, a breath between bursts. */
function laughPlan(r) {
  const plan = [{ d: 0.03 + r() * 0.2, v: '@', s: 0, a: 0, c: null }], n = 3 + Math.floor(r() * 5), v = pick(r, ['a', 'a', 'E', 'e', 'O']), top = 4 + r() * 4;
  for (let k = 0; k < n; k++) { plan.push({ d: 0.07 + r() * 0.03, v, s: top - k * (0.7 + r() * 0.5), a: 0.8 - k * 0.05, c: 'h' }); plan.push({ d: 0.05 + r() * 0.03, v: '@', s: top - k, a: 0.04, c: null }); }
  if (r() < 0.5) { plan.push({ d: 0.18, v: '@', s: 0, a: 0, c: null }); for (let k = 0; k < 3; k++) { plan.push({ d: 0.07, v, s: top - 2 - k, a: 0.55, c: 'h' }); plan.push({ d: 0.06, v: '@', s: 0, a: 0.03, c: null }); } }
  return plan;
}
/** A crowd's voices into `mix`: `size` people, each with `plan(r, p)`, starting around `at` s spread by `spread`. */
function voices(mix, sr, size, at, spread, plan, o = {}) {
  const r = o.r;
  for (let k = 0; k < size; k++) {
    const p = person(r), d = (o.near ?? 3) + ((o.far ?? 22) - (o.near ?? 3)) * Math.sqrt(r()), pl = plan(r, p), dur = pl.reduce((s, q) => s + q.d, 0);
    const sig = new Float32Array(Math.ceil((dur + 0.3) * sr));
    voice(sig, sr, 0, pl, { f0: p.f0 * st((o.up ?? 5) + r() * 3), fmt: p.fmt * 1.05, bright: o.bright ?? 0.8, breath: 0.08, vib: [5 + r(), 0.3], jitter: 1.2 }, r);
    add(mix, place(sig, sr, d), (at + Math.abs(gauss(r)) * spread) * sr, o.gain ?? 1);
  }
}
function applause(mix, sr, r, t0, dur, people, level = 1) {
  for (let q = 0; q < people; q++) {
    const c = 900 + r() * 1500, d = 3 + r() * 18, rate = 3.4 + r() * 2.6, g = 0.5 * level / Math.max(1, d / 5), end = t0 + dur * (0.6 + 0.4 * r());
    for (let t = t0 + r() * 0.25; t < end; t += (1 / rate) * (0.9 + 0.2 * r())) clap(mix, sr, t * sr, g * Math.min(1, (end - t) / 0.6), r, c);
  }
}
const ohPlan = (v, rise) => r => [{ d: 0.05, v, s: -2, a: 0.4, c: null }, { d: 0.35 + r() * 0.2, v, s: rise, a: 1, c: null }, { d: 0.3 + r() * 0.25, v: v === 'O' ? 'o' : v, s: rise - 2, a: 0.7, c: null }, { d: 0.2, v: 'u', s: rise - 6, a: 0.2, c: null }];
const groanPlan = r => [{ d: 0.06, v: 'a', s: 3, a: 0.5, c: 'h' }, { d: 0.35 + r() * 0.2, v: 'a', s: 2, a: 0.9, c: null }, { d: 0.5 + r() * 0.3, v: '@', s: -3, a: 0.6, c: null }, { d: 0.25, v: '@', s: -7, a: 0.2, c: null }];
const heyPlan = r => { const v = pick(r, ['E', 'e', 'a', 'O']), plan = []; for (let k = 0; k < 1 + Math.floor(r() * 2); k++) { plan.push(...shoutPlan(v, r)); plan.push({ d: 0.08 + r() * 0.1, v: '@', s: 0, a: 0, c: null }); } return plan; };

// ------------------------------------------------------------------------------------------------ the crowd's reactions (22 kHz)
const REACT = {
  goal: { len: 5, f(mix, sr, r) {
    voices(mix, sr, 26, 0.02, 0.05, r2 => [{ d: 0.04, v: 'e', s: 2, a: 0.5 }, { d: 0.3, v: 'E', s: 5, a: 1 }, { d: 0.12, v: 'e', s: 3, a: 0.4 }], { r, up: 6 });
    voices(mix, sr, 46, 0.25, 0.3, r2 => cheerPlan(2.4 * (0.6 + 0.5 * r2()), r2, { rise: 4 }), { r, up: 6, gain: 0.95 });
    applause(mix, sr, r, 0.7, 3.8, 18, 1.1);
    whistle(mix, sr, 1.1 * sr, 'wolf', 0.8, 0.12, r); whistle(mix, sr, 2.4 * sr, 'call', 0.9, 0.08, r);
    ululation(mix, sr, 1.5 * sr, 2.2, 0.16, r);
  } },
  ooh: { len: 2.4, f(mix, sr, r) { voices(mix, sr, 34, 0.04, 0.1, ohPlan('o', 3), { r, up: 4, bright: 0.55 }); } },
  laugh: { len: 3.2, f(mix, sr, r) {
    voices(mix, sr, 16, 0.02, 0.08, ohPlan('O', 6), { r, up: 5, bright: 0.75 });
    voices(mix, sr, 14, 0.5, 0.5, laughPlan, { r, up: 4, gain: 1.1, near: 3, far: 16 });
    whistle(mix, sr, 0.6 * sr, 'wolf', 0.7, 0.1, r);
  } },
  applause: { len: 2.8, f(mix, sr, r) { applause(mix, sr, r, 0.05, 2.5, 26, 1.1); voices(mix, sr, 6, 0.15, 0.5, heyPlan, { r, up: 4 }); } },
  cheer: { len: 2, f(mix, sr, r) { voices(mix, sr, 14, 0.03, 0.12, heyPlan, { r, up: 5 }); applause(mix, sr, r, 0.2, 1.2, 6, 0.8); } },
  groan: { len: 2.3, f(mix, sr, r) { voices(mix, sr, 30, 0.03, 0.1, groanPlan, { r, up: 3, bright: 0.6 }); } },
  tackle: { len: 1.4, f(mix, sr, r) { voices(mix, sr, 9, 0.02, 0.08, r2 => shoutPlan(pick(r2, ['O', 'o', 'E']), r2), { r, up: 4 }); applause(mix, sr, r, 0.3, 0.8, 3, 0.6); } },
  win: { len: 6.5, f(mix, sr, r) {
    voices(mix, sr, 50, 0.05, 0.4, r2 => cheerPlan(3 * (0.6 + 0.5 * r2()), r2, { rise: 3 }), { r, up: 6 });
    voices(mix, sr, 24, 2.6, 0.6, r2 => cheerPlan(2.4 * (0.6 + 0.5 * r2()), r2, { rise: 3 }), { r, up: 6, gain: 0.8 });
    applause(mix, sr, r, 0.4, 5.6, 26, 1.1);
    ululation(mix, sr, 0.9 * sr, 2.4, 0.18, r); ululation(mix, sr, 2.8 * sr, 2.2, 0.13, r);
    whistle(mix, sr, 1.4 * sr, 'wolf', 0.8, 0.1, r); whistle(mix, sr, 3.6 * sr, 'call', 1, 0.08, r);
  } },
  lose: { len: 3.4, f(mix, sr, r) {
    voices(mix, sr, 24, 0.03, 0.15, groanPlan, { r, up: 2, bright: 0.55 });
    whistle(mix, sr, 0.9 * sr, 'call', 0.9, 0.08, r); whistle(mix, sr, 1.6 * sr, 'wolf', 0.7, 0.07, r);
    voices(mix, sr, 5, 1.4, 0.6, laughPlan, { r, up: 3, near: 6, far: 18, gain: 0.8 });
  } },
};
function renderReact(name, seed) {
  const R = REACT[name], r = rng(seed), n = Math.ceil(R.len * SR), mix = new Float32Array(n);
  R.f(mix, SR, r);
  room(mix, SR, OPEN, 0.5);
  new Biquad('hp', 110, 0.7, SR).run(mix); new Biquad('hshelf', 5000, 0.7, SR, -3).run(mix);
  fade(mix, SR, 0.002, 0.25);
  return { pcm: master(mix, SR, -17, 0.85), sr: SR };
}

// ------------------------------------------------------------------------------------------------ the crowd beds
function renderCrowd(name) {
  const B = { calm: { dur: 30, x: 3, talkers: 22, excited: 0.15, urges: 2, claps: 1, whistles: 0, laughs: 3, seed: 61, rmsDb: -22 }, tense: { dur: 24, x: 3, talkers: 24, excited: 0.75, urges: 9, claps: 0, whistles: 2, laughs: 0, seed: 62, rmsDb: -20 } }[name];
  const r = rng(B.seed), len = B.dur + B.x, n = Math.ceil(len * SR), mix = new Float32Array(n);
  for (let k = 0; k < B.talkers; k++) {
    const p = person(r), d = 3 + 22 * Math.sqrt(r()), ex = Math.min(1, B.excited * (0.6 + 0.8 * r())), sig = new Float32Array(n);
    voice(sig, SR, 0, chatter(len, r, { excited: ex }), { f0: p.f0 * st(ex * 3), fmt: p.fmt * (1 + ex * 0.04), bright: 0.25 + 0.45 * ex, breath: 0.05, jitter: 1 }, r, 0.5 + 0.5 * ex);
    add(mix, place(sig, SR, d), 0, 1);
  }
  for (let k = 0; k < B.urges; k++) voices(mix, SR, 1, B.x + r() * (B.dur - 2), 0, heyPlan, { r, up: 5, near: 4, far: 16, gain: 1.2 });
  for (let k = 0; k < B.laughs; k++) voices(mix, SR, 1 + Math.floor(r() * 2), B.x + r() * (B.dur - 3), 0.3, laughPlan, { r, up: 3, near: 4, far: 14 });
  for (let k = 0; k < B.whistles; k++) whistle(mix, SR, (B.x + r() * (B.dur - 2)) * SR, pick(r, ['wolf', 'call']), 0.6 + r() * 0.6, 0.06, r);
  for (let k = 0; k < B.claps; k++) applause(mix, SR, r, B.x + r() * (B.dur - 4), 1.5, 3, 0.5);
  room(mix, SR, OPEN, 0.45);
  new Biquad('hp', 100, 0.7, SR).run(mix); new Biquad('hshelf', 4500, 0.7, SR, -5).run(mix);
  const X = Math.round(B.x * SR), P = Math.round(B.dur * SR);
  for (let i = 0; i < X; i++) { mix[i] *= Math.sin(0.5 * Math.PI * i / X); if (P + i < n) mix[P + i] *= Math.cos(0.5 * Math.PI * i / X); }
  return { pcm: master(mix, SR, B.rmsDb, 0.8), sr: SR, period: B.dur, xfade: B.x };
}

// ------------------------------------------------------------------------------------------------ the neighbourhood
/** A vehicle passing at `dist` m from the pitch: engine harmonics and tyres, Doppler, air absorption. kind 'car' | 'moto' | 'bus'. */
function passBy(out, sr, t0, kind, dist, speed, gain, r) {
  const K = { car: { f0: 34 + r() * 14, harm: 7, tyre: 0.9, eng: 0.35, buzz: 0.4 }, moto: { f0: 95 + r() * 40, harm: 16, tyre: 0.25, eng: 0.9, buzz: 1 }, bus: { f0: 26 + r() * 8, harm: 9, tyre: 1.1, eng: 0.6, buzz: 0.6 } }[kind];
  const span = 2 * Math.sqrt((dist * 12) ** 2 - dist ** 2) / speed, n = Math.ceil(span * sr), tc = span / 2;
  const y = new Float32Array(n), amps = Array.from({ length: K.harm }, (_, h) => (1 / (h + 1) ** (1.2 - 0.5 * K.buzz)) * (0.6 + 0.8 * r()));
  const tyre = new Biquad('bp', 700 + r() * 500, 0.6, sr), air = new Biquad('lp', 4000, 0.6, sr);
  let ph = 0, wob = 0, b = 0;
  for (let j = 0; j < n; j++) {
    const t = j / sr - tc, d = Math.hypot(dist, speed * t), vr = (speed * speed * t) / d, dop = 1 / (1 + vr / 343), g = dist / d;
    if ((j & 63) === 0) air.set(Math.max(500, 9000 * dist / d));
    wob += (gauss(r) * 0.002 - wob * 0.001);
    const f = K.f0 * (1 + wob) * dop; ph += f / sr; if (ph > 1e6) ph -= 1e6;
    let e = 0; for (let h = 0; h < K.harm; h++) e += amps[h] * Math.sin(TAU * (h + 1) * ph);
    b = 0.97 * b + 0.03 * (r() * 2 - 1);
    y[j] = air.p(e * K.eng * 0.2 + tyre.p(r() * 2 - 1) * K.tyre + b * 0.6 * K.tyre) * g;
  }
  add(out, fade(y, sr, 0.3, 0.3), t0 * sr, gain);
  return span;
}
/** A horn: 'taxi' (two short beeps), 'rapide' (a car rapide's long, wavering two-tone), 'truck' (a low blast). */
function horn(out, sr, t0, kind, gain, r) {
  const pat = { taxi: [[0, 0.12], [0.2, 0.22]], rapide: [[0, 0.5], [0.62, 0.18], [0.86, 0.6]], truck: [[0, 0.9]] }[kind];
  const f = { taxi: [405 + r() * 30, 505 + r() * 30], rapide: [330 + r() * 20, 415 + r() * 20], truck: [196, 247] }[kind];
  const bp = new Biquad('bp', 1800, 0.8, sr);
  for (const [a, d] of pat) {
    const n = Math.ceil((d + 0.05) * sr), y = new Float32Array(n);
    let p1 = 0, p2 = 0;
    for (let j = 0; j < n; j++) {
      const t = j / sr, e = Math.min(1, t / 0.012, Math.max(0, (d - t) / 0.03)), w = kind === 'rapide' ? 1 + 0.01 * Math.sin(TAU * 5 * t) : 1;
      p1 += f[0] * w / sr; p2 += f[1] * w / sr;
      const sq = x => Math.tanh(3 * Math.sin(TAU * x));
      y[j] = bp.p((sq(p1) + sq(p2)) * 0.5) * e;
    }
    add(out, y, (t0 + a) * sr, gain);
  }
}
/** Brown-ish rumble of a city far off, slowly breathing. */
function rumble(out, sr, level, r, lpf = 300) {
  const lp = new Biquad('lp', lpf, 0.6, sr), lp2 = new Biquad('lp', lpf * 1.5, 0.5, sr); let b = 0;
  const ph = [r() * TAU, r() * TAU];
  for (let i = 0; i < out.length; i++) { const t = i / sr; b = 0.985 * b + 0.015 * (r() * 2 - 1); out[i] += lp2.p(lp.p(b)) * level * (0.75 + 0.15 * Math.sin(TAU * t / 11 + ph[0]) + 0.1 * Math.sin(TAU * t / 4.3 + ph[1])); }
}
/** Wind: band noise whose level and colour follow slow gusts. */
function wind(out, sr, level, r) {
  const bp = new Biquad('bp', 500, 0.5, sr), hp = new Biquad('bp', 1700, 1.2, sr); let g = 0.5, tg = 0.5;
  for (let i = 0; i < out.length; i++) {
    if (i % 2205 === 0) tg = 0.25 + 0.75 * r() ** 1.5;
    g += (tg - g) * 0.00003;
    if ((i & 127) === 0) { bp.set(300 + 500 * g); hp.set(1300 + 900 * g); }
    const w = r() * 2 - 1; out[i] += (bp.p(w) * 0.9 + hp.p(w) * 0.25 * g) * g * level;
  }
}
/** One wave breaking on the beach and washing back. */
function wave(out, sr, t0, size, r) {
  const dur = 5 + 3 * size, n = Math.ceil(dur * sr), y = new Float32Array(n), lp = new Biquad('lp', 800, 0.5, sr), fizz = new Biquad('hp', 2400, 0.6, sr);
  const rise = 0.6 + 0.7 * r(), peakT = rise, crash = 0.35 + 0.5 * size;
  for (let j = 0; j < n; j++) {
    const t = j / sr, e = t < peakT ? (t / peakT) ** 2 : Math.exp(-(t - peakT) / (1.1 + size));
    if ((j & 63) === 0) lp.set(600 + 3200 * e);
    const w = r() * 2 - 1, wash = t > peakT ? Math.exp(-((t - peakT - 1.5) ** 2) / 3) * 0.35 : 0;
    y[j] = lp.p(w) * e * crash + fizz.p(w) * (e * 0.25 + wash) * size;
  }
  add(out, fade(y, sr, 0.05, 0.5), t0 * sr, 1);
}
function seaHiss(out, sr, level, r) { const lp = new Biquad('lp', 1400, 0.5, sr); for (let i = 0; i < out.length; i++) out[i] += lp.p(r() * 2 - 1) * level * (0.8 + 0.2 * Math.sin(TAU * i / sr / 7)); }
/** Birds: a sparrow's or weaver's chirps (quick falling sweeps). */
function chirps(out, sr, t0, count, gain, r) {
  const base = 3200 + r() * 1800;
  let t = t0;
  for (let k = 0; k < count; k++) {
    const d = 0.03 + r() * 0.05, n = Math.ceil(d * sr), y = new Float32Array(n), f0 = base * (0.9 + 0.25 * r()), f1 = f0 * (0.65 + 0.2 * r());
    let ph = 0;
    for (let j = 0; j < n; j++) { const u = j / n; ph += (f0 + (f1 - f0) * u) / sr; y[j] = Math.sin(TAU * ph) * Math.sin(Math.PI * u) ** 2; }
    add(out, y, t * sr, gain * (0.6 + 0.4 * r()));
    t += d + 0.05 + r() * (r() < 0.2 ? 0.35 : 0.1);
  }
}
/** A laughing dove: « coo-coo-COO-coo-coo », low and soft. */
function dove(out, sr, t0, gain, r) {
  const f = 480 + r() * 60, notes = [[0, 0, 0.12], [0.2, 0.5, 0.12], [0.38, 2.5, 0.2], [0.66, 1, 0.13], [0.86, 0, 0.13]];
  for (const [a, s, d] of notes) {
    const n = Math.ceil(d * sr), y = new Float32Array(n); let ph = 0;
    for (let j = 0; j < n; j++) { const u = j / n; ph += f * st(s - u * 1.2) / sr; y[j] = (Math.sin(TAU * ph) + 0.15 * Math.sin(2 * TAU * ph)) * Math.sin(Math.PI * u) ** 1.5; }
    add(out, y, (t0 + a) * sr, gain);
  }
}
/** A gull: a few harsh « kyow » calls falling in pitch. */
function gull(out, sr, t0, gain, r) {
  const calls = 2 + Math.floor(r() * 3), f0 = 1150 + r() * 250;
  for (let k = 0; k < calls; k++) {
    const d = 0.28 + r() * 0.18, n = Math.ceil(d * sr), y = new Float32Array(n), b1 = new Biquad('bp', 2100, 2, sr), b2 = new Biquad('bp', 3300, 3, sr); let ph = 0;
    for (let j = 0; j < n; j++) { const u = j / n, f = f0 * (u < 0.2 ? 1 + 0.3 * u / 0.2 : 1.3 - 0.6 * (u - 0.2)); ph += f / sr; const saw = 2 * (ph % 1) - 1; y[j] = (b1.p(saw) + 0.6 * b2.p(saw)) * Math.sin(Math.PI * u) ** 0.7; }
    add(out, y, (t0 + k * (d + 0.08 + r() * 0.1)) * sr, gain);
  }
}
/** Animals and people far off, as formant voices. */
const ANIMAL = {
  sheep: r => [{ d: 0.07, v: 'u', s: -2, a: 0.5 }, { d: 0.55 + r() * 0.2, v: 'E', s: 0, a: 1 }, { d: 0.2, v: 'E', s: -2, a: 0.4 }],
  rooster: () => [{ d: 0.12, v: 'a', s: 0, a: 0.8 }, { d: 0.14, v: 'O', s: 3, a: 1 }, { d: 0.2, v: 'O', s: 5, a: 1 }, { d: 0.55, v: 'u', s: 4, a: 0.9 }, { d: 0.25, v: 'u', s: -1, a: 0.4 }],
  dog: r => { const p = []; for (let k = 0; k < 2 + Math.floor(r() * 3); k++) { p.push({ d: 0.03, v: 'u', s: 3, a: 0.6 }, { d: 0.09, v: 'a', s: 2, a: 1 }, { d: 0.04, v: 'O', s: -2, a: 0.3 }, { d: 0.18 + r() * 0.15, v: '@', s: 0, a: 0 }); } return p; },
  kid: r => { const v = pick(r, ['e', 'E', 'O', 'a']); return [{ d: 0.06, v, s: -1, a: 0.6 }, { d: 0.28, v, s: 2, a: 1 }, { d: 0.08, v: '@', s: 0, a: 0 }, { d: 0.05, v: 'o', s: 0, a: 0.6, c: 'h' }, { d: 0.4 + r() * 0.3, v: 'o', s: 4, a: 1 }, { d: 0.15, v: 'o', s: 0, a: 0.3 }]; },
  vendor: r => [{ d: 0.1, v: 'a', s: 0, a: 0.6, c: 'p' }, { d: 0.45, v: 'a', s: 2, a: 1 }, { d: 0.12, v: 'E', s: 1, a: 0.7, c: 'h' }, { d: 0.7, v: 'e', s: 4, a: 1 }, { d: 0.3, v: 'e', s: 0, a: 0.4 }, { d: 0.25 + r() * 0.2, v: '@', s: 0, a: 0 }, { d: 0.12, v: 'o', s: 0, a: 0.6, c: 'p' }, { d: 0.6, v: 'u', s: 2, a: 0.9 }, { d: 0.2, v: 'u', s: -2, a: 0.3 }],
};
const ANIMAL_VOICE = { sheep: { f0: 230, fmt: 1.25, bright: 0.6, breath: 0.2, vib: [6.8, 1.3], jitter: 3 }, rooster: { f0: 520, fmt: 1.35, bright: 0.95, breath: 0.1, vib: [9, 0.6], jitter: 2 }, dog: { f0: 330, fmt: 1.3, bright: 0.9, breath: 0.15, jitter: 2 }, kid: { f0: 320, fmt: 1.25, bright: 0.8, breath: 0.06, vib: [5.5, 0.3] }, vendor: { f0: 150, fmt: 1.02, bright: 0.65, breath: 0.05, vib: [5.2, 0.35] } };
function animal(out, sr, t0, kind, dist, gain, r) {
  const pl = ANIMAL[kind](r), dur = pl.reduce((s, q) => s + q.d, 0), sig = new Float32Array(Math.ceil((dur + 0.3) * sr)), o = { ...ANIMAL_VOICE[kind] };
  o.f0 *= st(gauss(r) * 1.2);
  voice(sig, sr, 0, pl, o, r);
  add(out, place(sig, sr, dist), t0 * sr, gain);
}
function farTalk(out, sr, count, dmin, dmax, kidShare, r, level = 1) {
  const len = out.length / sr;
  for (let k = 0; k < count; k++) {
    const kid = r() < kidShare, f0 = kid ? 270 + r() * 70 : 110 + r() * 50, sig = new Float32Array(out.length);
    voice(sig, sr, 0, chatter(len, r, { excited: kid ? 0.6 : 0.1 }), { f0, fmt: kid ? 1.25 : 1.02, bright: 0.3, breath: 0.05 }, r, 0.6);
    add(out, place(sig, sr, dmin + (dmax - dmin) * r()), 0, level);
  }
}

const HUBS = {
  pikine: { what: 'Pikine: a sandy street between breeze-block walls; distant traffic and motos, horns, children playing further up the street, a sheep, now and then a rooster.', seed: 701, f(mix, sr, r, L) {
    rumble(mix, sr, 0.5, r); wind(mix, sr, 0.08, r);
    farTalk(mix, sr, 6, 25, 45, 0.7, r);
    for (const t of [3, 14, 27]) passBy(mix, sr, t + r() * 4, 'moto', 25 + r() * 25, 9 + r() * 5, 0.45, r);
    passBy(mix, sr, 18 + r() * 6, 'car', 45, 11, 0.5, r);
    horn(mix, sr, 9 + r() * 3, 'taxi', 0.025, r); horn(mix, sr, 31 + r() * 3, 'rapide', 0.02, r);
    animal(mix, sr, 22 + r() * 5, 'sheep', 30, 0.6, r); animal(mix, sr, 6 + r() * 3, 'kid', 28, 0.7, r);
  } },
  plateau: { what: 'Plateau: a concrete court between buildings; denser city traffic, a bus, horns, passers-by, the walls answering.', seed: 702, room: CITY, f(mix, sr, r, L) {
    rumble(mix, sr, 0.9, r, 380);
    farTalk(mix, sr, 8, 18, 40, 0.15, r);
    for (const t of [1, 7, 12, 20, 26, 33]) passBy(mix, sr, t + r() * 3, pick(r, ['car', 'car', 'moto']), 20 + r() * 25, 10 + r() * 5, 0.5, r);
    passBy(mix, sr, 15 + r() * 4, 'bus', 30, 8, 0.6, r);
    horn(mix, sr, 5 + r() * 2, 'taxi', 0.03, r); horn(mix, sr, 23 + r() * 3, 'truck', 0.018, r); horn(mix, sr, 34 + r() * 2, 'taxi', 0.022, r);
  } },
  corniche: { what: 'Corniche: a pitch above the sea; wind off the ocean, waves on the rocks below, the corniche road, gulls.', seed: 703, f(mix, sr, r, L) {
    wind(mix, sr, 0.35, r); seaHiss(mix, sr, 0.06, r); rumble(mix, sr, 0.25, r);
    for (let t = 0.5; t < L - 4; t += 6 + r() * 4) wave(mix, sr, t, 0.35 + 0.4 * r(), r);
    passBy(mix, sr, 10 + r() * 5, 'car', 35, 14, 0.45, r); passBy(mix, sr, 26 + r() * 5, 'moto', 35, 12, 0.35, r);
    gull(mix, sr, 4 + r() * 4, 0.05, r); gull(mix, sr, 21 + r() * 6, 0.035, r);
    farTalk(mix, sr, 3, 25, 40, 0.3, r);
  } },
  mermoz: { what: 'Mermoz: a residential pitch; birds in the trees (sparrows, a laughing dove), light traffic far off, a dog, children further away.', seed: 704, f(mix, sr, r, L) {
    rumble(mix, sr, 0.3, r); wind(mix, sr, 0.05, r);
    for (let t = 0.3; t < L - 2; t += 0.8 + r() * 2.5) chirps(mix, sr, t, 2 + Math.floor(r() * 6), 0.025 * (0.4 + r()), r);
    dove(mix, sr, 5 + r() * 3, 0.06, r); dove(mix, sr, 24 + r() * 4, 0.045, r);
    animal(mix, sr, 15 + r() * 4, 'dog', 40, 0.5, r);
    farTalk(mix, sr, 4, 25, 45, 0.6, r);
    passBy(mix, sr, 30 + r() * 4, 'car', 40, 10, 0.4, r);
  } },
  almadies: { what: 'Almadies / Ngor: a beach pitch; the surf rolling in, sea wind, gulls, a few people, a moto on the track behind.', seed: 705, f(mix, sr, r, L) {
    seaHiss(mix, sr, 0.1, r); wind(mix, sr, 0.22, r);
    for (let t = 0.2; t < L - 5; t += 8 + r() * 4) wave(mix, sr, t, 0.7 + 0.3 * r(), r);
    gull(mix, sr, 9 + r() * 5, 0.04, r); gull(mix, sr, 29 + r() * 4, 0.03, r);
    farTalk(mix, sr, 3, 20, 35, 0.4, r);
    passBy(mix, sr, 17 + r() * 6, 'moto', 40, 9, 0.3, r);
  } },
};
function renderBed(name) {
  const H = HUBS[name], r = rng(H.seed), dur = 40, x = 4, L = dur + x, n = Math.ceil(L * SR), mix = new Float32Array(n);
  H.f(mix, SR, r, L);
  room(mix, SR, H.room ?? OPEN, H.room ? 0.4 : 0.2);
  new Biquad('hp', 45, 0.7, SR).run(mix); new Biquad('hshelf', 6000, 0.7, SR, -3).run(mix);
  const X = Math.round(x * SR), P = Math.round(dur * SR);
  for (let i = 0; i < X; i++) { mix[i] *= Math.sin(0.5 * Math.PI * i / X); if (P + i < n) mix[P + i] *= Math.cos(0.5 * Math.PI * i / X); }
  return { pcm: master(mix, SR, -24, 0.7), sr: SR, period: dur, xfade: x, what: H.what };
}

// ------------------------------------------------------------------------------------------------ the ball, the bodies, the goal (32 kHz)
function ballHit(power, r, sr = HI) {
  const len = 0.25 + 0.35 * power, n = Math.ceil(len * sr), y = new Float32Array(n);
  const w = 0.0035 - 0.002 * power;                                                   // contact: a soft touch is longer, a strike shorter and brighter
  const modes = [[170 + r() * 40, 1, 0.035], [310 + r() * 50, 0.6, 0.025], [620 + r() * 80, 0.3, 0.015], [1150 + r() * 250, 0.12 + 0.12 * power, 0.07]];
  for (const [f, a, d] of modes) { let ph = 0; const ex = 1 / (1 + (f * w * 2.2) ** 2); for (let j = 0; j < n; j++) { const t = j / sr; ph += f / sr; y[j] += a * ex * env(t, w, d) * Math.sin(TAU * ph); } }
  const bp = new Biquad('bp', 2600 + 1500 * power, 0.8, sr);
  for (let j = 0; j < Math.min(n, 0.02 * sr); j++) y[j] += bp.p(r() * 2 - 1) * (0.25 + 0.5 * power) * env(j / sr, 0.0005, 0.004);
  if (power > 0.5) {                                                                  // the boot and the leg behind it, then the ball's flight
    let ph = 0; for (let j = 0; j < n; j++) { const t = j / sr; ph += (95 - 30 * t) / sr; y[j] += 0.5 * power * env(t, 0.002, 0.05) * Math.sin(TAU * ph); }
    const air = new Biquad('bp', 900, 0.7, sr);
    for (let j = 0; j < n; j++) { const t = j / sr; y[j] += air.p(r() * 2 - 1) * 0.05 * power * Math.exp(-((t - 0.12) ** 2) / 0.004); }
  }
  for (let j = 0; j < n; j++) y[j] = Math.tanh(y[j] * (1 + power)) / Math.tanh(1 + power);
  return fade(y, sr, 0.0005, 0.05);
}
/** The foot through the ground at a kick: sand sprays, a shoe scrapes concrete, turf swishes. */
function scuff(kind, r, sr = HI) {
  const len = { sand: 0.28, concrete: 0.12, turf: 0.18 }[kind], n = Math.ceil(len * sr), y = new Float32Array(n);
  if (kind === 'sand') {
    const lp = new Biquad('bp', 1800 + r() * 800, 0.7, sr);
    for (let j = 0; j < n; j++) { const t = j / sr, grain = r() < 0.04 * env(t, 0.01, 0.08) ? (r() * 2 - 1) * 3 : 0; y[j] = lp.p((r() * 2 - 1) * 0.4 + grain) * env(t, 0.012, 0.07); }
  } else if (kind === 'concrete') {
    const bp = new Biquad('bp', 3200 + r() * 800, 1.2, sr), lo = new Biquad('bp', 900, 1, sr);
    for (let j = 0; j < n; j++) { const t = j / sr, w = r() * 2 - 1; y[j] = (bp.p(w) * 0.7 + lo.p(w) * 0.4) * env(t, 0.003, 0.03); }
  } else {
    const hp = new Biquad('hp', 2400, 0.7, sr);
    for (let j = 0; j < n; j++) { const t = j / sr; y[j] = hp.p(r() * 2 - 1) * 0.5 * env(t, 0.015, 0.05); }
  }
  return fade(y, sr);
}
function bounce(hard, r, sr = HI) {
  const n = Math.ceil(0.25 * sr), y = new Float32Array(n), f = hard ? 260 + r() * 40 : 140 + r() * 30;
  let ph = 0; for (let j = 0; j < n; j++) { const t = j / sr; ph += f * (1 + 0.3 * Math.exp(-t / 0.01)) / sr; y[j] = Math.sin(TAU * ph) * env(t, 0.001, hard ? 0.03 : 0.025); }
  if (hard) { let p2 = 0; for (let j = 0; j < n; j++) { p2 += 1250 / sr; y[j] += 0.12 * Math.sin(TAU * p2) * env(j / sr, 0.001, 0.06); } }
  else { const lp = new Biquad('lp', 1500, 0.7, sr); for (let j = 0; j < n; j++) y[j] += lp.p(r() * 2 - 1) * 0.3 * env(j / sr, 0.003, 0.05); }
  return fade(y, sr);
}
function tackle(r, sr = HI) {
  const n = Math.ceil(0.6 * sr), y = new Float32Array(n);
  let ph = 0; for (let j = 0; j < n; j++) { const t = j / sr; ph += (85 + 20 * r() * 0) / sr; y[j] += 0.9 * Math.sin(TAU * ph) * env(t, 0.003, 0.06); }
  const cloth = new Biquad('bp', 1400, 0.7, sr), sand = new Biquad('bp', 2200, 0.6, sr);
  for (let j = 0; j < n; j++) { const t = j / sr, w = r() * 2 - 1; y[j] += cloth.p(w) * 0.5 * env(t, 0.01, 0.06) + sand.p(w) * 0.3 * env(t - 0.05, 0.03, 0.15); }
  y.set(ballHit(0.3, r, sr).slice(0, Math.min(n, 2000)).map((v, i) => y[i] + v * 0.5), 0);
  const grunt = new Float32Array(Math.ceil(0.3 * sr));                                // a breath forced out: « hn ! »
  voice(grunt, sr, 0, [{ d: 0.02, v: 'u', s: 0, a: 0.4, c: 'h' }, { d: 0.09, v: '@', s: 1, a: 0.8 }, { d: 0.06, v: 'u', s: -2, a: 0.3 }], { f0: 120 + r() * 30, fmt: 1.03, bright: 0.6, breath: 0.25 }, r, 0.35);
  add(y, grunt, 0.015 * sr, 1);
  return fade(y, sr);
}
/** A welded steel goalpost: a free bar's inharmonic modes (1 : 2.76 : 5.40 : 8.93), the ball's thud on it. */
function post(r, sr = HI) {
  const n = Math.ceil(1.6 * sr), y = new Float32Array(n), f0 = 430 + r() * 120;
  for (const [m, a, d] of [[1, 1, 0.55], [2.756, 0.6, 0.35], [5.404, 0.35, 0.18], [8.933, 0.18, 0.09]]) { let ph = 0; const df = 1 + r() * 0.002; for (let j = 0; j < n; j++) { ph += f0 * m * df / sr; y[j] += a * Math.sin(TAU * ph) * env(j / sr, 0.0008, d); } }
  const thud = ballHit(0.8, r, sr); for (let j = 0; j < thud.length && j < n; j++) y[j] = y[j] * 0.45 + thud[j] * 0.8;
  return fade(y, sr, 0.0005, 0.2);
}
/** The ball in the net: the mesh swishes and jerks, the frame and its hooks rattle. */
function net(r, sr = HI) {
  const n = Math.ceil(1.1 * sr), y = new Float32Array(n), bp = new Biquad('bp', 2600, 0.6, sr), lo = new Biquad('bp', 600, 0.8, sr);
  for (let j = 0; j < n; j++) { const t = j / sr, w = r() * 2 - 1, rip = 0.65 + 0.35 * Math.sin(TAU * 23 * t + 3 * Math.sin(TAU * 4 * t)); y[j] = (bp.p(w) * 0.6 + lo.p(w) * 0.4) * env(t, 0.02, 0.18) * rip; }
  for (let k = 0; k < 6; k++) { const t0 = 0.03 + r() * 0.35, f = 2400 + r() * 2600; let ph = 0; for (let j = 0; j < 0.08 * sr; j++) { ph += f / sr; const i = Math.round(t0 * sr) + j; if (i < n) y[i] += 0.12 * Math.sin(TAU * ph) * env(j / sr, 0.0005, 0.015); } }
  const thud = bounce(false, r, sr); add(y, thud, 0.42 * sr, 0.5);
  return fade(y, sr, 0.002, 0.1);
}
function step(kind, r, sr = HI) {
  const n = Math.ceil(0.16 * sr), y = new Float32Array(n);
  const lowF = kind === 'concrete' ? 140 : 80; let ph = 0;
  for (let j = 0; j < n; j++) { ph += lowF / sr; y[j] = 0.5 * Math.sin(TAU * ph) * env(j / sr, 0.004, 0.018); }
  if (kind === 'sand') { const bp = new Biquad('bp', 1500 + r() * 900, 0.8, sr); for (let j = 0; j < n; j++) { const t = j / sr, g = r() < 0.06 * env(t, 0.01, 0.04) ? (r() * 2 - 1) * 2.5 : 0; y[j] += bp.p((r() * 2 - 1) * 0.35 + g) * env(t, 0.01, 0.04); } }
  else if (kind === 'concrete') { const bp = new Biquad('bp', 2300 + r() * 700, 1.4, sr), sole = new Biquad('bp', 800, 1, sr); for (let j = 0; j < n; j++) { const t = j / sr, w = r() * 2 - 1; y[j] += bp.p(w) * 0.8 * env(t, 0.001, 0.008) + sole.p(w) * 0.4 * env(t - 0.012, 0.004, 0.02); } }
  else { const hp = new Biquad('hp', 2200, 0.7, sr); for (let j = 0; j < n; j++) { const t = j / sr; y[j] += hp.p(r() * 2 - 1) * 0.4 * env(t, 0.012, 0.035); } }
  return fade(y, sr, 0.001, 0.02);
}
function refWhistle(len, r, sr = HI) { const y = new Float32Array(Math.ceil((len + 0.1) * sr)); whistle(y, sr, 0, 'ref', len, 0.8, r); return fade(y, sr, 0.004, 0.02); }

// ------------------------------------------------------------------------------------------------ sprites, encoding
function sprite(clips, sr, gap = 0.25, normalize = null) {
  let total = gap; for (const c of clips) total += c.pcm.length / sr + gap;
  const out = new Float32Array(Math.ceil(total * sr)), map = {};
  let t = gap;
  for (const c of clips) {
    let x = c.pcm;
    if (normalize) { const p = peak(x), g = (10 ** (normalize / 20)) / Math.max(1e-6, p); x = x.map(v => v * g * (c.gain ?? 1)); }
    add(out, x, t * sr); map[c.name] = [+t.toFixed(4), +(x.length / sr).toFixed(4)];
    t += x.length / sr + gap;
  }
  return { pcm: out, sr, map };
}
function encode(pcm, sr, file, kbps) {
  const raw = path.join(tmp, 'x.f32'); fs.writeFileSync(raw, Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength));
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(sr), '-ac', '1', '-i', raw, '-c:a', 'libmp3lame', '-b:a', `${kbps}k`, '-ar', String(sr), '-map_metadata', '-1', '-id3v2_version', '0', '-write_xing', '1', file]);
  return fs.statSync(file).size;
}
function readPcm(file, sr, filter = null) {
  const raw = path.join(tmp, 'r.f32');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', file, ...(filter ? ['-af', filter] : []), '-ac', '1', '-ar', String(sr), '-f', 'f32le', raw]);
  const b = fs.readFileSync(raw); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
}
function trim(x, sr, thr = 0.01) { let a = 0, b = x.length - 1; while (a < b && Math.abs(x[a]) < thr) a++; while (b > a && Math.abs(x[b]) < thr) b--; return fade(x.slice(Math.max(0, a - Math.round(0.01 * sr)), Math.min(x.length, b + Math.round(0.06 * sr))), sr, 0.004, 0.05); }

// ------------------------------------------------------------------------------------------------ the calls (espeak-ng)
/**
 * The lines: kind (what the game asks for), text shown to the owner, language, what espeak-ng is given. Wolof is written for espeak-ng's Spanish
 * reading (its vowels are Wolof's; « j » gives Wolof's « x »).
 */
export const LINES = [
  { id: 'pass-passe', kind: 'pass', text: 'Passe !', lang: 'fr', say: 'Passe !' },
  { id: 'pass-icipasse', kind: 'pass', text: 'Ici, passe !', lang: 'fr', say: 'Ici ! Passe !' },
  { id: 'pass-joxmako', kind: 'pass', text: 'Jox ma ko !', lang: 'wo', meaning: 'give it to me', say: '¡Dyoj ma ko!' },
  { id: 'here-ici', kind: 'here', text: 'Ici ! Ici !', lang: 'fr', say: 'Ici ! Ici !' },
  { id: 'here-seul', kind: 'here', text: 'Seul ! Seul !', lang: 'fr', say: 'Seul ! Seul !' },
  { id: 'here-yow', kind: 'here', text: 'Yow !', lang: 'wo', meaning: 'hey, you! (calling a team-mate)', say: '¡Yóou!' },
  { id: 'shoot-tire', kind: 'shoot', text: 'Tire !', lang: 'fr', say: 'Tire !' },
  { id: 'shoot-frappe', kind: 'shoot', text: 'Frappe !', lang: 'fr', say: 'Frappe !' },
  { id: 'shoot-vasy', kind: 'shoot', text: 'Vas-y !', lang: 'fr', say: 'Vas-y !' },
  { id: 'nice-bienjoue', kind: 'nice', text: 'Bien joué !', lang: 'fr', say: 'Bien joué !' },
  { id: 'nice-dafaneex', kind: 'nice', text: 'Dafa neex !', lang: 'wo', meaning: "it's sweet! (that was lovely)", say: '¡Dafa néej!' },
  { id: 'nice-waaw', kind: 'nice', text: 'Waaw !', lang: 'wo', meaning: 'yes! (approval)', say: '¡Uáau!' },
  { id: 'oh-ohnon', kind: 'oh', text: 'Oh non !', lang: 'fr', say: 'Oh non !' },
  { id: 'oh-aie', kind: 'oh', text: 'Aïe aïe aïe !', lang: 'fr', say: 'Aïe, aïe, aïe !' },
  { id: 'oh-maisnon', kind: 'oh', text: 'Mais non !', lang: 'fr', say: 'Mais non !' },
  { id: 'mark-bulkobayi', kind: 'mark', text: 'Bul ko bayi !', lang: 'wo', meaning: "don't let him go! (a defender's shout)", say: '¡Bul ko báyi!' },
  { id: 'mark-marquele', kind: 'mark', text: 'Marque-le !', lang: 'fr', say: 'Marque-le !' },
  { id: 'goal-but', kind: 'goal', text: 'But ! But !', lang: 'fr', say: 'But ! But !' },
  { id: 'goal-goal', kind: 'goal', text: 'Gooool !', lang: 'fr', say: 'Gôôôl !' },
  { id: 'goal-allez', kind: 'goal', text: 'Allez ! Allez !', lang: 'fr', say: 'Allez ! Allez !' },
];
/** Three young men: espeak-ng variant, pitch (0-99), speed (wpm), a resampling factor (higher and quicker), a little hoarseness. */
const VOICES = [
  { variant: 'Hugo', pitch: 62, speed: 185, k: 1.0, drive: 2.2 },
  { variant: 'Henrique', pitch: 74, speed: 195, k: 1.07, drive: 1.8 },
  { variant: 'Marco', pitch: 52, speed: 178, k: 0.96, drive: 2.6 },
];
function renderCall(line, vi) {
  const V = VOICES[vi], wav = path.join(tmp, `c${vi}.wav`);
  execFileSync('espeak-ng', ['-v', `${line.lang === 'wo' ? 'es' : 'fr'}+${V.variant}`, '-p', String(V.pitch), '-s', String(V.speed), '-a', '180', '-w', wav, line.say]);
  // a shout outdoors: higher and quicker, no telephone lows, a forward 2-3 kHz, compressed, the houses' walls answering
  const f = `asetrate=${Math.round(22050 * V.k)},aresample=${SR},highpass=f=180,lowpass=f=6500,equalizer=f=2600:t=q:w=1:g=6,equalizer=f=350:t=q:w=1:g=-3,acompressor=threshold=-22dB:ratio=5:attack=3:release=90:makeup=4`;
  let x = trim(readPcm(wav, SR, f), SR, 0.02);
  for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * V.drive) / Math.tanh(V.drive);   // a voice pushed into a shout
  const r = rng(1000 + vi * 37 + line.id.length), wet = reverb(x, SR, OPEN);
  const y = new Float32Array(x.length + Math.round(0.25 * SR)); add(y, x, 0); add(y, wet, 0, 0.25);
  new Biquad('hp', 150, 0.7, SR).run(y); void r;
  return fade(y, SR, 0.003, 0.12);
}

// ------------------------------------------------------------------------------------------------ main
fs.mkdirSync(OUT, { recursive: true });
const manifest = {
  note: 'Grand Camp sound (src/game/campSound.ts). All files authored offline by scripts/audio/render-camp.mjs: synthesis (and espeak-ng speech synthesis for the calls), no recordings, no third-party samples. clips: name → [file, start s, length s]; names ending in -N are variants of one sound. beds: loops played from random offsets with cross-fades.',
  licence: "Project's own audio (synthesized for Dakar Rek). The calls are rendered with espeak-ng (GPL-3.0 program); the audio it outputs is not covered by its licence.",
  files: {}, clips: {}, beds: {}, lines: {}, hubs: {},
};
const t0 = Date.now(); let total = 0;
const want = k => !ONLY || ONLY.some(o => k.startsWith(o));
const doc = (file, what, size) => { manifest.files[file] = { what, source: 'synthesized by scripts/audio/render-camp.mjs', licence: "project's own", bytes: size }; total += size; console.log(`${file}: ${(size / 1024).toFixed(0)} KB`); };
const prev = (() => { try { return JSON.parse(fs.readFileSync(path.join(OUT, 'manifest.json'), 'utf8')); } catch { return null; } })();
if (ONLY && prev) Object.assign(manifest, { files: prev.files, clips: prev.clips, beds: prev.beds, lines: prev.lines, hubs: prev.hubs });

for (const hub of Object.keys(HUBS)) {
  if (!want(`bed-${hub}`)) continue;
  const d = renderBed(hub), file = `bed-${hub}.mp3`;
  doc(file, `Neighbourhood bed. ${d.what}`, encode(d.pcm, d.sr, path.join(OUT, file), 40));
  manifest.beds[`bed-${hub}`] = { file, period: d.period, xfade: d.xfade };
}
for (const c of ['calm', 'tense']) {
  if (!want(`crowd-${c}`)) continue;
  const d = renderCrowd(c), file = `crowd-${c}.mp3`;
  doc(file, c === 'calm' ? 'The people round the touchline talking during play (men, boys, a few women; open air).' : 'The touchline roused: a dangerous moment, voices up, urging « hé ! », a whistle.', encode(d.pcm, d.sr, path.join(OUT, file), 40));
  manifest.beds[`crowd-${c}`] = { file, period: d.period, xfade: d.xfade };
}
const REACT_DOC = { goal: "a goal's eruption: shouts, a held cheer, claps, whistles, an ululation", ooh: '« ooooh »: a near miss, a save', laugh: '« ohhh ! » then laughter: a petit pont, a humiliating dribble', applause: 'applause and a few « hé ! »: a save, a good move', cheer: 'a short cheer: a dribble', groan: '« aaah » falling: a missed chance', tackle: 'a few « ho ! »: a hard tackle won', win: 'the end-of-match cheer: long, claps, ululations, whistles', lose: 'disappointment at the end: groans, a jeering whistle, a laugh' };
Object.keys(REACT).forEach((k, i) => {
  if (!want(`react-${k}`)) return;
  const d = renderReact(k, 800 + i), file = `react-${k}.mp3`;
  doc(file, `Crowd reaction: ${REACT_DOC[k]}.`, encode(d.pcm, d.sr, path.join(OUT, file), 48));
  manifest.clips[`react-${k}`] = [file, 0, +(d.pcm.length / d.sr).toFixed(3)];
});
if (want('ball')) {
  const r = rng(901), clips = [];
  for (let k = 0; k < 3; k++) clips.push({ name: `tap-${k}`, pcm: ballHit(0.12 + 0.05 * k, r), gain: 0.55 });
  for (let k = 0; k < 3; k++) clips.push({ name: `pass-${k}`, pcm: ballHit(0.4 + 0.1 * k, r), gain: 0.8 });
  for (let k = 0; k < 3; k++) clips.push({ name: `shot-${k}`, pcm: ballHit(0.85 + 0.07 * k, r), gain: 1 });
  for (const s of ['sand', 'concrete', 'turf']) for (let k = 0; k < 2; k++) clips.push({ name: `scuff-${s}-${k}`, pcm: scuff(s, r), gain: 0.6 });
  for (let k = 0; k < 2; k++) clips.push({ name: `bounce-soft-${k}`, pcm: bounce(false, r), gain: 0.6 });
  for (let k = 0; k < 2; k++) clips.push({ name: `bounce-hard-${k}`, pcm: bounce(true, r), gain: 0.6 });
  for (let k = 0; k < 3; k++) clips.push({ name: `tackle-${k}`, pcm: tackle(r), gain: 0.9 });
  for (let k = 0; k < 2; k++) clips.push({ name: `post-${k}`, pcm: post(r), gain: 0.9 });
  for (let k = 0; k < 2; k++) clips.push({ name: `net-${k}`, pcm: net(r), gain: 0.8 });
  const s = sprite(clips, HI, 0.25, -3);
  doc('ball.mp3', 'Sprite: the foot on the ball (taps, passes, shots), the surface under the kick (sand, concrete, turf), bounces, tackles (with a grunt), a steel goalpost, the net.', encode(s.pcm, HI, path.join(OUT, 'ball.mp3'), 64));
  for (const [k, v] of Object.entries(s.map)) manifest.clips[k] = ['ball.mp3', ...v];
}
if (want('steps')) {
  const r = rng(902), clips = [];
  for (const s of ['sand', 'concrete', 'turf']) for (let k = 0; k < 6; k++) clips.push({ name: `step-${s}-${k}`, pcm: step(s, r), gain: 0.7 + 0.3 * r() });
  const s = sprite(clips, HI, 0.2, -6);
  doc('steps.mp3', 'Sprite: footsteps on sand, concrete and turf, six of each.', encode(s.pcm, HI, path.join(OUT, 'steps.mp3'), 56));
  for (const [k, v] of Object.entries(s.map)) manifest.clips[k] = ['steps.mp3', ...v];
}
if (want('whistle')) {
  const r = rng(903), clips = [{ name: 'whistle-short-0', pcm: refWhistle(0.22, r) }, { name: 'whistle-short-1', pcm: refWhistle(0.26, r) }, { name: 'whistle-long-0', pcm: refWhistle(0.75, r) }];
  const s = sprite(clips, HI, 0.25, -4);
  doc('whistle.mp3', "Sprite: the referee's pea whistle, two short blasts and a long one.", encode(s.pcm, HI, path.join(OUT, 'whistle.mp3'), 56));
  for (const [k, v] of Object.entries(s.map)) manifest.clips[k] = ['whistle.mp3', ...v];
}
if (want('sabar')) {
  const flourish = (seed, nder, mbeng) => ({ bpm: 132, bars: 2, swing: 0.06, room: 'street', seed, lamb: ['B..SB.S.B..SB.SS', 'B.B.BB.BB.B.B...'], mbeng, mbeng2: ['S.S.SS.SS.S.SS.S', 'X.X.XX.XX.X.X...'], nder, tama: ['..nnu...r...u...', 'u.u.uu.uu.u.u...'], levels: { nder: 1, mbeng: 0.85, mbeng2: 0.75, lamb: 0.8, tama: 0.9 } });
  const F = [flourish(41, ['X.SsX.SsX.X.R.R.', 'X.X.XX.XX.X.X...'], ['OSSOSOS.OSSOSOS.', 'X.X.XX.XX.X.X...']), flourish(42, ['RRRRX.X.XXXXXXXX', 'X.X.X.X.XX.XX...'], ['OSSOSOSSXXXXXXXX', 'X.X.X.X.XX.XX...'])];
  F.forEach((L, i) => {
    const d = renderDrums(`flourish${i}`, L), file = `sabar-flourish-${i}.mp3`, n = Math.round((d.period + 0.9) * d.sr), x = fade(d.pcm.slice(0, n), d.sr, 0.002, 0.5);
    doc(file, 'A sabar flourish (two bars: lead drum, accompaniment, bass drum, tama) for a goal or the end of a match.', encode(x, d.sr, path.join(OUT, file), 80));
    manifest.clips[`sabar-flourish-${i}`] = [file, 0, +(x.length / d.sr).toFixed(3)];
  });
  const G = { bpm: 108, bars: 8, swing: 0.12, room: 'street', seed: 43, lamb: ['B..S..B.B...S.s.', 'B..S..B.B.S.B.s.'], mbeng: ['O.S.SOS.O.S.SOS.', 'O.S.SOS.O.S.SOSs'], nder: ['................', 'X...S.X...X.S...', '................', '..X.X...X.X.XsSs', '................', 'X.S.S.X.SsX.S...', '................', 'X.X.XX.X..X.X...'], tama: ['................', '....nnu.........', '................', '........r..u....'], claps: ['....c.......c...'], clappers: 3, levels: { nder: 0.9, mbeng: 0.8, lamb: 0.9, tama: 0.7, claps: 0.4 } };
  const d = renderDrums('groove', G), x = d.pcm.slice(0, Math.round((d.period + 1) * d.sr));
  // down the street: the highs taken by the air and the walls, quieter
  const lp = new Biquad('lp', 2600, 0.6, d.sr); lp.run(x); for (let i = 0; i < x.length; i++) x[i] *= 0.6; fade(x, d.sr, 1.5, 1.5);
  const y = new Float32Array(Math.ceil(x.length / 2)); for (let i = 0; i < y.length; i++) y[i] = 0.5 * (x[2 * i] + (x[2 * i + 1] ?? 0));   // 22 kHz is plenty once filtered
  doc('sabar-groove.mp3', 'A neighbour drumming sabar down the street (eight bars, heard through the air and the walls), played now and then under the bed.', encode(y, d.sr / 2, path.join(OUT, 'sabar-groove.mp3'), 48));
  manifest.clips['sabar-groove'] = ['sabar-groove.mp3', 0, +(y.length / (d.sr / 2)).toFixed(3)];
}
if (want('extras')) {
  const r = rng(904), clips = [], one = (name, len, f) => { const y = new Float32Array(Math.ceil(len * SR)); f(y); room(y, SR, OPEN, 0.3); clips.push({ name, pcm: fade(y, SR, 0.01, 0.2) }); };
  one('horn-taxi-0', 0.8, y => horn(y, SR, 0.02, 'taxi', 0.5, r)); one('horn-taxi-1', 0.8, y => horn(y, SR, 0.02, 'taxi', 0.5, r));
  one('horn-rapide-0', 1.8, y => horn(y, SR, 0.02, 'rapide', 0.5, r)); one('horn-truck-0', 1.3, y => horn(y, SR, 0.02, 'truck', 0.5, r));
  for (let k = 0; k < 2; k++) { const y = new Float32Array(SR * 7); const span = passBy(y, SR, 0, 'moto', 18 + r() * 10, 10 + r() * 3, 1, r); clips.push({ name: `moto-${k}`, pcm: fade(y.slice(0, Math.ceil(span * SR)), SR, 0.3, 0.3) }); }
  for (let k = 0; k < 3; k++) one(`kid-${k}`, 1.6, y => animal(y, SR, 0.02, 'kid', 14 + r() * 10, 1, r));
  one('vendor-0', 3.4, y => animal(y, SR, 0.02, 'vendor', 18, 1, r));
  one('sheep-0', 1.2, y => animal(y, SR, 0.02, 'sheep', 15, 1, r)); one('sheep-1', 1.2, y => animal(y, SR, 0.02, 'sheep', 18, 1, r));
  one('rooster-0', 1.8, y => animal(y, SR, 0.02, 'rooster', 25, 1, r));
  one('dog-0', 1.6, y => animal(y, SR, 0.02, 'dog', 25, 1, r));
  one('gull-0', 1.8, y => gull(y, SR, 0.02, 0.5, r)); one('gull-1', 1.8, y => gull(y, SR, 0.02, 0.5, r));
  one('dove-0', 1.3, y => dove(y, SR, 0.02, 0.6, r));
  one('birds-0', 2, y => chirps(y, SR, 0.02, 9, 0.4, r));
  const s = sprite(clips, SR, 0.25, -6);
  doc('extras.mp3', "Sprite: the neighbourhood's one-shots, sprinkled over the bed every 8-25 s: taxi horns, a car rapide, a truck, motos passing, children calling, a vendor's call, sheep, a rooster, a dog, gulls, a laughing dove, sparrows.", encode(s.pcm, SR, path.join(OUT, 'extras.mp3'), 40));
  for (const [k, v] of Object.entries(s.map)) manifest.clips[k] = ['extras.mp3', ...v];
  manifest.hubs = {
    pikine: ['horn-taxi', 'horn-rapide', 'moto', 'kid', 'sheep', 'rooster', 'vendor'],
    plateau: ['horn-taxi', 'horn-rapide', 'horn-truck', 'moto', 'vendor', 'dove'],
    corniche: ['gull', 'horn-taxi', 'moto', 'kid'],
    mermoz: ['dove', 'birds', 'dog', 'kid', 'horn-taxi'],
    almadies: ['gull', 'moto', 'dog', 'kid'],
  };
}
if (want('calls') && !NO_CALLS) {
  const clips = [];
  for (const line of LINES) for (let v = 0; v < VOICES.length; v++) clips.push({ name: `call-${line.id}-v${v}`, pcm: renderCall(line, v) });
  // each clip to the same loudness (rms), peaks limited
  for (const c of clips) { const g = (10 ** (-17 / 20)) / Math.max(1e-6, rms(c.pcm)); c.pcm = master(c.pcm.map(v => v * g), SR, -17, 0.9); }
  const s = sprite(clips, SR, 0.15, null);
  doc('calls.mp3', 'Sprite: the players\' shouts (French and Wolof, three voices) by espeak-ng formant speech synthesis, shaped into outdoor shouts. See « lines ».', encode(s.pcm, SR, path.join(OUT, 'calls.mp3'), 48));
  manifest.files['calls.mp3'].source = 'espeak-ng 1.51 (voices fr / es with variants Hugo, Henrique, Marco) + processing in scripts/audio/render-camp.mjs';
  manifest.files['calls.mp3'].licence = "project's own (espeak-ng is GPL-3.0 software; its synthesized output is not covered by that licence)";
  for (const [k, v] of Object.entries(s.map)) manifest.clips[k] = ['calls.mp3', ...v];
  for (const l of LINES) manifest.lines[l.id] = { kind: l.kind, text: l.text, lang: l.lang, ...(l.meaning ? { meaning: l.meaning } : {}), voices: VOICES.length };
}
fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 1) + '\n');
console.log(`total ${(total / 1024).toFixed(0)} KB in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
fs.rmSync(tmp, { recursive: true, force: true });
void dB;
