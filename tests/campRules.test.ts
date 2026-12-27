import { describe, expect, it } from 'vitest';
import { CampLobby } from '../src/multiplayer/campRules';
import { CAMP_LOBBY_MS, CAMP_RETURN_MS, type CampTerms } from '../src/multiplayer/campProtocol';

/**
 * 1.0.1 Grand Camp: the lobby's and the match's rules on the server (src/multiplayer/campRules.ts), from docs/release/GRAND-CAMP-RULES-1.0.1.md.
 * Team balance, readiness and the fee's hold, the start, cancelling and removing, the organizer's hand-over, private matches, the return window
 * before and after kick-off, abandonment, and what the ledger is told at the end.
 */
const tag = (i: number) => i.toString(16).padStart(16, '0');
const P = (i: number) => ({ name: `Joueur ${i}`, look: i % 6 });
const T0 = 1_800_000_000_000;
const terms = (o: Partial<CampTerms> = {}): CampTerms => ({ fee: 1000, size: 6, dist: 'team', open: true, hub: 'corniche', ...o });
const reason = (r: { ok: boolean; reason?: string }) => (r.ok ? 'ok' : r.reason);
/** A « Prêt » request id (a uuid made on the device) and the ledger's answer to the hold it asked for, under the server's own op. */
const REQ = (i: number) => `00000000-0000-4000-8000-${i.toString(16).padStart(12, '0')}`;
function ready(l: CampLobby, i: number, req: string, answer?: 'held' | 'refused' | 'unsure') {
  const r = l.readyAsk(tag(i), req);
  if (answer && r.ok && r.hold) l.held(tag(i), r.op, answer);
  return r;
}
/** A lobby of `n` (organizer = 1) where everyone joined, `t` ms apart. */
function filled(n: number, o: Partial<CampTerms> = {}) {
  const l = CampLobby.open('00112233aabbccdd', tag(1), P(1), terms({ size: n as CampTerms['size'], ...o }), T0);
  for (let i = 2; i <= n; i++) expect(l.join(tag(i), P(i), undefined, T0 + i * 1000).ok).toBe(true);
  return l;
}
function allReady(l: CampLobby) {
  for (const p of l.data.players) { const r = l.readyAsk(p.tag, REQ(p.sid)); expect(r.ok).toBe(true); if (r.ok && r.hold) l.held(p.tag, r.op, 'held'); }
}

describe('Grand Camp lobby: places and teams', () => {
  it('the organizer takes the first place; joiners fill the smaller team; the teams stay equal (half the places each)', () => {
    const l = filled(6);
    expect(l.data.players.map(p => p.team)).toEqual([0, 1, 0, 1, 0, 1]);
    expect(l.data.players.map(p => p.sid)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(reason(l.join(tag(7), P(7), undefined, T0))).toBe('full');
    const m = CampLobby.open('00112233aabbccdd', tag(1), P(1), terms({ size: 10 }), T0);
    for (let i = 2; i <= 5; i++) expect(m.join(tag(i), P(i), 0, T0).ok).toBe(true);
    expect(reason(m.join(tag(6), P(6), 0, T0))).toBe('team-full');               // five a side at most
    expect(m.join(tag(6), P(6), 1, T0).ok).toBe(true);
    expect(reason(m.setTeam(tag(6), 0))).toBe('team-full');
    expect(m.setTeam(tag(2), 1).ok).toBe(true);
    expect(m.setTeam(tag(6), 0).ok).toBe(true);
  });
  it('the terms freeze once a second player has joined', () => {
    const l = CampLobby.open('00112233aabbccdd', tag(1), P(1), terms(), T0);
    expect(l.view().frozen).toBe(false);
    l.join(tag(2), P(2), undefined, T0);
    expect(l.view().frozen).toBe(true);
    l.leave(tag(2));
    expect(l.view().frozen).toBe(true);                                             // frozen for good: to change them, cancel and open a new match
  });
  it('a member joining again keeps their place (a reconnect); a removed player cannot come back; a private match takes the invited only', () => {
    const l = filled(6);
    expect(l.join(tag(3), P(3), undefined, T0)).toMatchObject({ ok: true, again: true });
    expect(l.remove(tag(1), tag(3))).toMatchObject({ ok: true, release: false });
    expect(reason(l.join(tag(3), P(3), undefined, T0))).toBe('removed');
    expect(reason(l.remove(tag(2), tag(4)))).toBe('not-org');
    const p = CampLobby.open('00112233aabbccdd', tag(1), P(1), terms({ open: false }), T0);
    expect(reason(p.join(tag(2), P(2), undefined, T0))).toBe('private');
    expect(p.invite(tag(1), [tag(2)]).ok).toBe(true);
    expect(reason(p.invite(tag(2), [tag(3)]))).toBe('not-org');
    expect(p.join(tag(2), P(2), undefined, T0).ok).toBe(true);
  });
  it('team names: a player of the team or the organizer renames it', () => {
    const l = filled(6);
    expect(l.rename(tag(2), 1, 'Les Lions').ok).toBe(true);
    expect(reason(l.rename(tag(2), 0, 'Nous'))).toBe('not-member');
    expect(l.rename(tag(1), 1, 'Jaune').ok).toBe(true);
    expect(l.view().teams).toEqual(['Rouge', 'Jaune']);
  });
});

describe('Grand Camp lobby: « Prêt », the fee, the start', () => {
  it('« Prêt » asks the ledger to hold the fee; ready only once it is held; a refusal leaves the player not ready; a free match needs no hold', () => {
    const l = filled(6);
    const a = l.readyAsk(tag(2), REQ(1));
    expect(a).toMatchObject({ ok: true, hold: true, again: false });
    expect(l.view().players[1]).toMatchObject({ ready: false, hold: 'pending' });
    expect(l.readyAsk(tag(2), REQ(2))).toMatchObject({ ok: true, hold: false, again: true });   // a double tap: the first hold, once
    l.held(tag(2), `h-00112233aabbccdd-${tag(2)}-99`, 'held');                     // another op's answer: nothing
    expect(l.view().players[1].hold).toBe('pending');
    if (a.ok && a.hold) l.held(tag(2), a.op, 'held');
    expect(l.view().players[1]).toMatchObject({ ready: true, hold: 'held' });
    expect(l.view().pool).toBe(1000);
    expect(ready(l, 3, REQ(3), 'refused').ok).toBe(true);
    expect(l.view().players[2]).toMatchObject({ ready: false, hold: 'none' });
    expect(l.unready(tag(3))).toMatchObject({ ok: true, release: false });        // nothing held: nothing to return
    expect(l.unready(tag(2))).toMatchObject({ ok: true, release: true });
    expect(l.view().pool).toBe(0);
    const f = filled(6, { fee: 0 });
    expect(f.readyAsk(tag(2), REQ(1))).toMatchObject({ ok: true, hold: false });
    expect(f.view().players[1]).toMatchObject({ ready: true, hold: 'none' });
    expect(f.unready(tag(2))).toMatchObject({ ok: true, release: false });         // a free match touches no money
  });
  it('no answer from the ledger: not ready, and the fee is returned at the next occasion to be safe', () => {
    const l = filled(6);
    ready(l, 2, REQ(1), 'unsure');
    expect(l.view().players[1]).toMatchObject({ ready: false, hold: 'none' });
    expect(l.leave(tag(2))).toMatchObject({ ok: true, release: true });
  });
  it('the hold’s op is the server’s own, h-<match>-<tag>-<n>: never the request’s id, never twice in a match (not even after leaving and coming back)', () => {
    const l = filled(6), seen = new Set<string>();
    const op = (i: number, req: string) => { const r = l.readyAsk(tag(i), req); expect(r.ok && r.hold).toBe(true); return r.ok && r.hold ? r.op : ''; };
    const first = op(2, REQ(1));
    expect(first).toBe(`h-00112233aabbccdd-${tag(2)}-1`);
    expect(l.seat(tag(2))!.op).toBe(first);
    seen.add(first);
    l.held(tag(2), first, 'unsure');
    expect(op(2, REQ(1))).toBe(first);                                               // the same request again (no answer the first time): the same op
    l.held(tag(2), first, 'held'); l.unready(tag(2));
    for (let k = 0; k < 5; k++) { const o = op(2, REQ(10 + k)); expect(seen.has(o)).toBe(false); seen.add(o); l.held(tag(2), o, 'held'); l.unready(tag(2)); }
    l.leave(tag(2)); l.join(tag(2), P(2), undefined, T0 + 99_000);
    const back = op(2, REQ(1));                                                     // back in the match, even with an old request id: a new op
    expect(seen.has(back)).toBe(false);
    expect([...seen, back].every(o => /^h-00112233aabbccdd-[0-9a-f]{16}-\d{1,9}$/.test(o))).toBe(true);
  });
  it('a hold in flight when the server restarted (« pending », no answer kept): not ready, the fee returned at the next occasion, « Prêt » offered again', () => {
    const l = filled(6);
    l.readyAsk(tag(2), REQ(1));
    expect(l.seat(tag(2))!.hold).toBe('pending');
    const woken = new CampLobby(JSON.parse(JSON.stringify(l.data)));
    woken.wake();
    expect(woken.view().players[1]).toMatchObject({ ready: false, hold: 'none' });
    expect(woken.leave(tag(2))).toMatchObject({ ok: true, release: true });
  });
  it('the start: every place filled and ready, equal teams, everyone connected — not before', () => {
    const l = filled(6);
    expect(l.startable()).toBe(false);
    allReady(l);
    expect(l.startable()).toBe(true);
    l.unready(tag(4));
    expect(l.startable()).toBe(false);
    ready(l, 4, REQ(41), 'held');
    l.disconnect(tag(5), T0);                                                      // lost the connection before kick-off: the fee goes back
    expect(l.startable()).toBe(false);
    expect(l.view().players[4]).toMatchObject({ on: false, ready: false, hold: 'none' });
    l.reconnect(tag(5));
    expect(l.startable()).toBe(false);                                              // they press « Prêt » again
    ready(l, 5, REQ(51), 'held');
    expect(l.startable()).toBe(true);
    const seats = l.start(T0 + 60_000);
    expect(l.state).toBe('play');
    expect(seats.filter(s => s.team === 0).length).toBe(3);
    expect(reason(l.unready(tag(2)))).toBe('started');                             // the fee is frozen once kicked off
    expect(reason(l.cancel(tag(1)))).toBe('started');
    expect(reason(l.join(tag(9), P(9), undefined, T0))).toBe('started');
    expect(reason(l.setTeam(tag(2), 0))).toBe('started');
  });
  it('a ready player cannot change team without « Pas prêt » first', () => {
    const l = filled(6); l.leave(tag(6));
    ready(l, 2, REQ(1), 'held');
    expect(reason(l.setTeam(tag(2), 0))).toBe('ready');
  });
});

describe('Grand Camp lobby: leaving, cancelling, time', () => {
  it('leaving before kick-off frees the place and returns the fee; the organizer leaving hands the match to the longest present; empty closes it', () => {
    const l = filled(6); allReady(l);
    expect(l.leave(tag(3))).toMatchObject({ ok: true, release: true, gone: false, empty: false });
    expect(l.leave(tag(1))).toMatchObject({ ok: true, release: true, org: tag(2) });
    expect(l.data.org).toBe(tag(2));
    for (const i of [2, 4, 5]) l.leave(tag(i));
    expect(l.leave(tag(6))).toMatchObject({ ok: true, empty: true });
    expect(l.state).toBe('over'); expect(l.data.end).toBe('empty');
  });
  it('the organizer cancels: over (every fee returned by the ledger); only the organizer may', () => {
    const l = filled(6); allReady(l);
    expect(reason(l.cancel(tag(2)))).toBe('not-org');
    expect(l.cancel(tag(1)).ok).toBe(true);
    expect(l.state).toBe('over'); expect(l.data.end).toBe('cancel');
    expect(l.outcome('cancel', null, [])).toEqual({ kind: 'refund', why: 'cancel' });
    expect(reason(l.readyAsk(tag(2), REQ(9)))).toBe('closed');
  });
  it('time: a dropped player’s place is kept the return window, then freed; the organizer’s role passes on; not started in time closes the lobby', () => {
    const l = filled(6);
    l.disconnect(tag(1), T0 + 10_000);
    expect(l.due(T0 + 10_000 + CAMP_RETURN_MS - 1)).toMatchObject({ free: [] });
    expect(l.deadline()).toBe(T0 + 10_000 + CAMP_RETURN_MS);
    expect(l.due(T0 + 10_000 + CAMP_RETURN_MS)).toMatchObject({ free: [tag(1)] });
    expect(l.data.org).toBe(tag(2));
    expect(l.deadline()).toBe(T0 + CAMP_LOBBY_MS);
    expect(l.due(T0 + CAMP_LOBBY_MS - 1).close).toBeUndefined();
    expect(l.due(T0 + CAMP_LOBBY_MS).close).toBe('timeout');
    expect(l.state).toBe('over');
    const e = filled(6);
    for (let i = 1; i <= 6; i++) e.disconnect(tag(i), T0);
    expect(e.due(T0 + CAMP_RETURN_MS)).toMatchObject({ close: 'empty' });
  });
});

describe('Grand Camp match rules: drops, abandonment, the end', () => {
  const started = () => { const l = filled(10, { size: 10 }); allReady(l); l.start(T0); return l; };
  it('after kick-off a drop keeps the fee and the place: back within the window to the same team; past it, gone but on the result', () => {
    const l = started();
    expect(l.disconnect(tag(3), T0 + 1000)).toEqual({ release: false, drop: true });
    expect(l.reconnect(tag(3))).toEqual({ back: true });
    expect(l.view().players[2]).toMatchObject({ on: true, team: 0, hold: 'held' });
    l.disconnect(tag(4), T0 + 2000);
    expect(l.due(T0 + 2000 + CAMP_RETURN_MS - 1).gone).toEqual([]);
    expect(l.due(T0 + 2000 + CAMP_RETURN_MS)).toMatchObject({ gone: [tag(4)], stop: false });
    expect(l.reconnect(tag(4))).toEqual({ back: false });                           // too late: gone
    expect(reason(l.join(tag(4), P(4), undefined, T0))).toBe('started');
    expect(l.leave(tag(5))).toMatchObject({ ok: true, gone: true, release: false });   // leaving after kick-off: abandons, nothing returned
    expect(l.view().players.filter(p => p.gone).map(p => p.tag)).toEqual([tag(4), tag(5)]);
    // the result: the whole winning team, gone players included
    expect(l.outcome('win', 1, [])).toEqual({ kind: 'team', winners: [tag(2), tag(4), tag(6), tag(8), tag(10)] });
    expect(l.outcome('win', null, [])).toEqual({ kind: 'refund', why: 'draw' });
    expect(l.outcome('stopped', 0, [])).toEqual({ kind: 'refund', why: 'stopped' });
  });
  it('nobody on the pitch for the return window: the server stops the match', () => {
    const l = started();
    for (let i = 1; i <= 10; i++) i === 7 ? l.leave(tag(i)) : l.disconnect(tag(i), T0 + 1000 * i);
    expect(l.due(T0 + 10_000 + CAMP_RETURN_MS - 1).stop).toBe(false);
    expect(l.due(T0 + 10_000 + CAMP_RETURN_MS).stop).toBe(true);
  });
  it('« Un seul gagnant »: the winning team’s top scorer by their pitch number, or its first to have joined', () => {
    const l = filled(6, { dist: 'single' }); allReady(l); l.start(T0);
    expect(l.outcome('win', 0, [{ sid: 5, team: 0, clock: 3, own: false }, { sid: 3, team: 0, clock: 9, own: false }, { sid: 5, team: 0, clock: 20, own: false }])).toEqual({ kind: 'single', winner: tag(5) });
    expect(l.outcome('win', 1, [{ sid: 1, team: 1, clock: 3, own: true }])).toEqual({ kind: 'single', winner: tag(2) });
  });
});

describe('Grand Camp 2 rules: « Lancer le match », and a friendly against the AI', () => {
  const some = (teams: (0 | 1)[], o: Partial<CampTerms> = {}) => {
    const l = CampLobby.open('00112233aabbccdd', tag(1), P(1), terms({ size: 10, ...o }), T0);
    if (teams[0] === 1) expect(l.setTeam(tag(1), 1).ok).toBe(true);
    for (let i = 2; i <= teams.length; i++) expect(l.join(tag(i), P(i), teams[i - 1], T0 + i * 1000).ok).toBe(true);
    return l;
  };
  it('`go` is the organizer’s only, and only once he is ready himself (his fee held)', () => {
    const l = some([0, 1, 0]);
    expect(reason(l.go(tag(2)))).toBe('not-org');
    expect(reason(l.go(tag(9)))).toBe('not-org');
    expect(reason(l.go(tag(1)))).toBe('not-ready');
    expect(l.data.go).toBeUndefined();
    const r = l.readyAsk(tag(1), REQ(1));                                           // asked, the ledger has not answered: not ready yet
    expect(reason(l.go(tag(1)))).toBe('not-ready');
    if (r.ok && r.hold) l.held(tag(1), r.op, 'refused');
    expect(reason(l.go(tag(1)))).toBe('not-ready');
    ready(l, 1, REQ(11), 'held');
    expect(l.go(tag(1))).toEqual({ ok: true });
    expect(l.data.go).toBe(true);
    expect(l.go(tag(1))).toEqual({ ok: true });                                     // again: the same
    // a free match: ready needs no hold
    const f = some([0], { fee: 0 });
    expect(reason(f.go(tag(1)))).toBe('not-ready');
    ready(f, 1, REQ(1));
    expect(f.go(tag(1)).ok).toBe(true);
    // not after kick-off, not once it is over
    expect(f.startable()).toBe(true); f.start(T0);
    expect(reason(f.go(tag(1)))).toBe('started');
    const c = some([0], { fee: 0 }); c.cancel(tag(1));
    expect(reason(c.go(tag(1)))).toBe('closed');
  });
  it('with `go`, the match can start once every player present is ready — not before, and never without the organizer’s word while places are free', () => {
    const l = some([0, 1, 0]);
    allReady(l);
    expect(l.startable()).toBe(false);                                              // three of ten, everyone ready: still the organizer's to say
    expect(l.unready(tag(3)).ok).toBe(true);
    expect(l.go(tag(1)).ok).toBe(true);
    expect(l.startable()).toBe(false);                                              // player 3 is here and not ready: waited for
    const r = l.readyAsk(tag(3), REQ(33));
    expect(l.startable()).toBe(false);                                              // asked of the ledger, not held yet
    if (r.ok && r.hold) l.held(tag(3), r.op, 'held');
    expect(l.startable()).toBe(true);
    // someone joins meanwhile: waited for too (their « Prêt »)
    expect(l.join(tag(4), P(4), 1, T0 + 9000).ok).toBe(true);
    expect(l.startable()).toBe(false);
    ready(l, 4, REQ(4), 'held');
    expect(l.startable()).toBe(true);
    // a player whose connection is lost before kick-off is not ready any more (the fee went back)
    l.disconnect(tag(2), T0 + 10_000);
    expect(l.startable()).toBe(false);
    l.reconnect(tag(2)); ready(l, 2, REQ(22), 'held');
    expect(l.startable()).toBe(true);
    // unequal teams are fine with `go` (the AI fills each side up): 2 against 2 here, then 2 against 1
    expect(l.leave(tag(4)).ok).toBe(true);
    expect([l.count(0), l.count(1)]).toEqual([2, 1]);
    expect(l.startable()).toBe(true);
    const seats = l.start(T0 + 20_000);
    expect(seats.map(s => [s.sid, s.team])).toEqual([[1, 0], [2, 1], [3, 0]]);
    expect(l.state).toBe('play'); expect(l.startable()).toBe(false);
  });
  it('a full lobby still starts by itself at the last « Prêt », `go` or not; one person alone can `go`', () => {
    const l = filled(6); allReady(l);
    expect(l.data.go).toBeUndefined(); expect(l.startable()).toBe(true);
    const alone = some([1]);
    ready(alone, 1, REQ(1), 'held');
    expect(alone.startable()).toBe(false);
    expect(alone.go(tag(1)).ok).toBe(true);
    expect(alone.startable()).toBe(true);
    expect(alone.friendly).toBe(true);
  });
  it('a friendly (people on one side only): every fee comes back whatever the score — won, lost, by any distribution', () => {
    for (const dist of ['team', 'single'] as const) for (const side of [0, 1] as const) for (const winner of [0, 1] as const) {
      const l = some([side, side, side], { dist });
      allReady(l); l.go(tag(1)); expect(l.startable()).toBe(true); l.start(T0);
      expect(l.friendly).toBe(true);
      const goals = [{ sid: 1, team: side, clock: 10, own: false }, { sid: 100, team: (1 - side) as 0 | 1, clock: 20, own: false }];
      expect(l.outcome('win', winner, goals), `${dist} ${side} ${winner}`).toEqual({ kind: 'refund', why: 'friendly' });
    }
    // a draw, or a match that did not end by itself, is what it was (not « friendly »)
    const l = some([0, 0]); allReady(l); l.go(tag(1)); l.start(T0);
    expect(l.outcome('draw', null, [])).toEqual({ kind: 'refund', why: 'draw' });
    expect(l.outcome('win', null, [])).toEqual({ kind: 'refund', why: 'draw' });
    expect(l.outcome('stopped', null, [])).toEqual({ kind: 'refund', why: 'stopped' });
    // a player gone during the match is still of their side: it stays a friendly, or a match for the pool
    const s = l.seat(tag(2))!; s.gone = true; s.on = false;
    expect(l.friendly).toBe(true);
  });
  it('people on both sides, the AI filling in: a normal payout — the winners are the PEOPLE of the winning team, all of them, by the order they joined', () => {
    const l = some([0, 1, 0, 1, 0]);                                               // 3 people against 2, five a side
    allReady(l); l.go(tag(1)); expect(l.startable()).toBe(true); l.start(T0);
    expect(l.friendly).toBe(false);
    expect(l.outcome('win', 0, [])).toEqual({ kind: 'team', winners: [tag(1), tag(3), tag(5)] });
    expect(l.outcome('win', 1, [])).toEqual({ kind: 'team', winners: [tag(2), tag(4)] });
    l.leave(tag(4));                                                                 // gone after kick-off: still on the team's result
    expect(l.outcome('win', 1, [])).toEqual({ kind: 'team', winners: [tag(2), tag(4)] });
    expect(l.friendly).toBe(false);
    // « Un seul gagnant »: the top scorer among the people of the winning team — the AI's goals (pitch numbers from 100) count for no one
    const one = some([0, 1, 0], { dist: 'single' });
    allReady(one); one.go(tag(1)); one.start(T0);
    const g = (sid: number, team: 0 | 1) => ({ sid, team, clock: 0, own: false });
    expect(one.outcome('win', 0, [g(100, 0), g(100, 0), g(100, 0), g(3, 0), g(2, 1)])).toEqual({ kind: 'single', winner: tag(3) });
    expect(one.outcome('win', 0, [g(100, 0), g(101, 0)])).toEqual({ kind: 'single', winner: tag(1) });     // only the AI scored: the first of its people to have joined
    expect(one.outcome('win', 1, [g(104, 1)])).toEqual({ kind: 'single', winner: tag(2) });
  });
});
