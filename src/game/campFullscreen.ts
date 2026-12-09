/**
 * CAMP on the whole screen, without the browser's bars.
 *  - Android, computers, TV browsers: the page asks for full screen at a tap or click (« Appuie pour commencer », « Jouer »);
 *    a browser only allows it inside a real tap/click, so a controller's ✕ alone cannot (the browser's own full screen then: F11, or its menu).
 *  - iPhone: Safari has no full screen for a page; CAMP added to the Home Screen opens as an app with no bars (index.html: the manifest and
 *    the apple-mobile-web-app tags, put in by vite.config.ts for the CAMP build only).
 */
type FsDoc = Document & { webkitFullscreenElement?: Element | null };
type FsEl = HTMLElement & { webkitRequestFullscreen?: () => void };

/** Opened from the Home Screen as an app (already without bars). */
export function asApp(): boolean {
  try {
    return matchMedia('(display-mode: fullscreen)').matches || matchMedia('(display-mode: standalone)').matches
      || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  } catch { return false; }
}

/** Asks for the whole screen (call it inside a tap or click); on its side on a phone where the browser can lock it. Quiet where it cannot. */
export function goFullscreen() {
  if (typeof document === 'undefined' || asApp()) return;
  const d = document as FsDoc, el = document.documentElement as FsEl;
  const lock = () => {
    if (!document.body.classList.contains('touch')) return;
    try { void (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape')?.catch(() => {}); } catch { /* not here */ }
  };
  try {
    if (d.fullscreenElement || d.webkitFullscreenElement) { lock(); return; }
    if (el.requestFullscreen) void el.requestFullscreen({ navigationUI: 'hide' }).then(lock, () => {});
    else el.webkitRequestFullscreen?.();
  } catch { /* not here */ }
}
