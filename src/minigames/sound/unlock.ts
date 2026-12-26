/**
 * A phone's rules for sound, in one place.
 *  - Safari starts a context only inside a tap: the first touch, click or key wakes it, and so does any later one if a call, Siri or the lock screen stopped it (state `interrupted`).
 *  - The iPhone's silent switch is respected: the page asks for the `ambient` audio session, so a phone on silent stays silent and the player's own music goes on. (Safari 16.4 and later;
 *    before that web audio already follows the switch.)
 *  - A page that is hidden is silent: the context sleeps, and wakes when it is seen again.
 */
export function keepAwake(ac: AudioContext): () => void {
  const nav = navigator as Navigator & { audioSession?: { type: string } }; try { if (nav.audioSession) nav.audioSession.type = 'ambient'; } catch { /* not there */ }
  const wake = () => { if (!document.hidden && ac.state !== 'running' && ac.state !== 'closed') void ac.resume().catch(() => undefined); };
  const seen = () => { if (document.hidden) { if (ac.state === 'running') void ac.suspend(); } else wake(); };
  const on = ['touchend', 'pointerup', 'click', 'keydown'] as const; for (const e of on) addEventListener(e, wake, { capture: true, passive: true });
  document.addEventListener('visibilitychange', seen); addEventListener('pageshow', wake);
  return () => { for (const e of on) removeEventListener(e, wake, { capture: true }); document.removeEventListener('visibilitychange', seen); removeEventListener('pageshow', wake); };
}
/**
 * The way out, for a game that has none: everything goes in here and leaves under one ceiling. No other compressor before or after it: the usual ones (ratio 5 from -16 dB) press a crash
 * down to the level of the motor, and then nothing hits.
 */
export function output(ac: AudioContext, level = 0.5): GainNode {
  const m = ac.createGain(), l = ac.createDynamicsCompressor(); m.gain.value = level; l.threshold.value = -4; l.knee.value = 3; l.ratio.value = 20; l.attack.value = 0.002; l.release.value = 0.09;
  // what is quicker than the limiter is bent, not cut: straight up to 0.75, then ever flatter, never over 1
  const half = ac.createGain(), soft = ac.createWaveShaper(), n = 2049, w = new Float32Array(n), K = 0.75; half.gain.value = 0.4; for (let i = 0; i < n; i++) { const x = ((i / (n - 1)) * 2 - 1) / 0.4, a = Math.abs(x); w[i] = a < K ? x : Math.sign(x) * (K + (1 - K) * Math.tanh((a - K) / (1 - K))) * 0.999; } soft.curve = w;
  m.connect(l).connect(half).connect(soft).connect(ac.destination); return m;
}
