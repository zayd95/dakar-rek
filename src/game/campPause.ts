/**
 * A match's pause (the scoreboard's pause button, Échap / Start): resume, the camera's settings, the controls, leave. A solo match stops while it
 * is open; an online one goes on (the others are playing) — only the screen is mine. The camera panel keeps the pitch in view: every change is
 * filmed at once, on the match itself.
 */
import { bindCamPanel, camPanelHtml } from './campCamPanel';
import type { CampExperience } from './campCamera';
import './campPause.css';

export interface PauseOpts {
  /** The match goes on behind (online): no « paused » word, no stopping. */
  online: boolean;
  exp: CampExperience;
  title: string; score: string;
  resume: () => void;
  quit: (() => void) | null; quitLabel: string;
  camChanged: () => void;
  /** Grand Camp solo: my side's way of playing — its name, what it is, the next one. */
  tactic?: { label: () => string; line: () => string; next: () => void } | null;
}

export class CampPause {
  private el: HTMLDivElement | null = null;
  private o: PauseOpts | null = null;
  private view: 'menu' | 'camera' | 'quit' = 'menu';
  get open() { return !!this.el && !this.el.hidden; }

  show(o: PauseOpts) {
    this.o = o; this.view = 'menu';
    if (!this.el) {
      const el = this.el = document.createElement('div'); el.className = 'cpz'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
      el.addEventListener('click', e => this.click(e));
      bindCamPanel(el, { changed: (_exp, redraw) => { this.o?.camChanged(); if (redraw) this.render(); } });
      addEventListener('keydown', e => { if (this.open && (e.code === 'Escape' || e.code === 'KeyP')) { e.preventDefault(); e.stopPropagation(); if (this.view !== 'menu') { this.view = 'menu'; this.render(); } else this.resume(); } }, true);
      document.body.appendChild(el);
    }
    this.el.hidden = false;
    this.render();
  }
  hide() { if (this.el) this.el.hidden = true; }
  private resume() { this.hide(); this.o?.resume(); }

  private render() {
    const el = this.el, o = this.o; if (!el || !o) return;
    el.dataset.view = this.view;
    if (this.view === 'camera') {
      el.innerHTML = `<div class="cpz-side"><header class="cpz-h"><button type="button" class="cpz-back" data-p="menu" aria-label="Retour">‹</button><div><small>${o.exp === 'grand' ? 'Grand Camp' : 'Petit Camp'}</small><h2>Caméra</h2></div></header>${camPanelHtml(o.exp, false)}
        <button type="button" class="cpz-main" data-p="resume">Reprendre</button></div>`;
      return;
    }
    if (this.view === 'quit') {
      el.innerHTML = `<div class="cpz-card"><small>${o.online ? 'Match en ligne' : 'Match solo'}</small><h2>Quitter le match ?</h2><p>${o.online ? 'Ton joueur sera joué par l’équipe jusqu’à ton retour.' : 'Le score ne sera pas gardé.'}</p>
        <div class="cpz-list"><button type="button" class="cpz-main" data-p="resume">Continuer à jouer</button><button type="button" class="cpz-item danger" data-p="quit-yes">${o.quitLabel}</button></div></div>`;
      return;
    }
    el.innerHTML = `<div class="cpz-card"><small>${o.online ? 'En direct' : 'Pause'}</small><h2>${o.title}</h2><p class="cpz-score">${o.score}</p>
      <div class="cpz-list">
        <button type="button" class="cpz-main" data-p="resume">Reprendre</button>
        ${o.tactic ? `<button type="button" class="cpz-item cpz-tac" data-p="tactic"><b>Style de jeu · ${o.tactic.label()}</b><small>${o.tactic.line()}</small><span>⟳</span></button>` : ''}
        <button type="button" class="cpz-item" data-p="camera">Caméra<span>›</span></button>
        ${o.quit ? `<button type="button" class="cpz-item" data-p="quit">${o.quitLabel}<span>›</span></button>` : ''}
      </div></div>`;
  }
  private click(e: MouseEvent) {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-p]'); if (!b) return;
    e.preventDefault();
    switch (b.dataset.p) {
      case 'resume': this.resume(); return;
      case 'tactic': this.o?.tactic?.next(); this.render(); return;
      case 'camera': case 'menu': case 'quit': this.view = b.dataset.p; this.render(); return;
      case 'quit-yes': this.hide(); this.o?.quit?.(); return;
    }
  }
}
