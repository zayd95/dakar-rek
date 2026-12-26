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
