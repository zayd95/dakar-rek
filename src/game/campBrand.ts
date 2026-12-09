/**
 * The game's own mark (original, drawn here): an open ring — the C of « Camp », a pitch's centre circle — holding a sand disc in its opening,
 * the ball and the sun going down over the Corniche, on one horizon line. Used on the start screen, the pause and the match graphics; the
 * divider (`MARK_RULE`) is the same idea reduced to a line: the horizon and its sun.
 */
export const EMBLEM = `<svg class="cb-emblem" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
  <path d="M47.6 17.4 A21 21 0 1 0 47.6 46.6" fill="none" stroke="currentColor" stroke-width="5.5" stroke-linecap="butt"/>
  <circle cx="44.5" cy="32" r="7.2" fill="var(--cx-sand, #d8b47f)"/>
  <path d="M4 50.5 H60" stroke="currentColor" stroke-width="1.6" opacity=".55"/>
</svg>`;

/** The wordmark: the emblem, CAMP, and its line. */
export function wordmark(big = false): string {
  return `<div class="cb-mark${big ? ' big' : ''}">${EMBLEM}<span class="cb-type"><b>Camp</b><small>Football · Dakar</small></span></div>`;
}

/** The horizon and its sun: the divider and the kicker's mark. */
export const MARK_RULE = '<span class="cb-rule" aria-hidden="true"><i></i></span>';
